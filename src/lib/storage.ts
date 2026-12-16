import { del, get, put } from "@vercel/blob";
import { sanitizeFilename, sha256Hex } from "./crypto";
import { getServiceStorage } from "./supabase";

export const DRIVE_BUCKET = "vaultshard-drive";
export const SECONDARY_MIRROR_BUCKET = "vaultshard-node-3";
export const MAX_DIRECT_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB per object on Supabase bucket

export function buildStorageObjectPath(
  ownerId: string,
  itemId: string,
  version: number,
  filename: string
): string {
  const safeName = sanitizeFilename(filename);
  const stamp = Date.now();
  return `${ownerId}/${itemId}/v${version}_${stamp}_${safeName}`;
}

export async function createDirectUploadTarget(storagePath: string): Promise<{
  signedUrl: string;
  token: string;
  path: string;
}> {
  const storage = getServiceStorage();
  const { data, error } = await storage.storage
    .from(DRIVE_BUCKET)
    .createSignedUploadUrl(storagePath);

  if (error || !data) {
    throw new Error(`Failed to initialize upload target: ${error?.message || "unknown error"}`);
  }
  return {
    signedUrl: data.signedUrl,
    token: data.token,
    path: data.path,
  };
}

export async function uploadServerBuffer(
  storagePath: string,
  bytes: Buffer | Uint8Array,
  contentType = "application/octet-stream",
  bucket = DRIVE_BUCKET
): Promise<string> {
  const storage = getServiceStorage();
  const { data, error } = await storage.storage
    .from(bucket)
    .upload(storagePath, bytes, {
      contentType,
      upsert: true,
    });

  if (error || !data) {
    throw new Error(`Storage upload failed (${bucket}): ${error?.message || "unknown error"}`);
  }
  return data.path;
}

export async function downloadServerBuffer(
  bucket: string,
  storagePath: string
): Promise<Uint8Array> {
  const storage = getServiceStorage();
  const { data, error } = await storage.storage.from(bucket).download(storagePath);
  if (error || !data) {
    throw new Error(`Storage download failed (${bucket}): ${error?.message || "missing object"}`);
  }
  return new Uint8Array(await data.arrayBuffer());
}

export async function copyStorageObject(
  bucket: string,
  fromPath: string,
  toPath: string
): Promise<void> {
  const storage = getServiceStorage();
  const { error } = await storage.storage.from(bucket).copy(fromPath, toPath);
  if (error) {
    // Fallback to download + upload if copy fails across prefixes
    const bytes = await downloadServerBuffer(bucket, fromPath);
    await uploadServerBuffer(toPath, bytes, "application/octet-stream", bucket);
  }
}

const SIGNED_PREVIEW_CACHE = new Map<string, { url: string; exp: number }>();

export async function createSignedPreviewUrl(
  bucket: string,
  storagePath: string,
  expiresInSec = 3600
): Promise<string | null> {
  if (!bucket || !storagePath) return null;
  const cacheKey = `${bucket}:${storagePath}`;
  const now = Date.now();
  const cached = SIGNED_PREVIEW_CACHE.get(cacheKey);
  if (cached && cached.exp > now) return cached.url;

  const storage = getServiceStorage();
  const { data, error } = await storage.storage
    .from(bucket)
    .createSignedUrl(storagePath, expiresInSec);
  if (error || !data) return null;
  if (SIGNED_PREVIEW_CACHE.size > 1000) SIGNED_PREVIEW_CACHE.clear();
  SIGNED_PREVIEW_CACHE.set(cacheKey, {
    url: data.signedUrl,
    exp: now + Math.min(expiresInSec * 1000 * 0.4, 15 * 60 * 1000),
  });
  return data.signedUrl;
}

export async function createSignedPreviewUrlsBatch(
  bucket: string,
  paths: string[],
  expiresInSec = 3600
): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>();
  if (!bucket || paths.length === 0) return result;

  const now = Date.now();
  const missing: string[] = [];
  for (const p of paths) {
    if (!p) continue;
    const cached = SIGNED_PREVIEW_CACHE.get(`${bucket}:${p}`);
    if (cached && cached.exp > now) {
      result.set(p, cached.url);
    } else {
      missing.push(p);
    }
  }

  if (missing.length === 0) return result;

  const storage = getServiceStorage();
  const { data, error } = await storage.storage
    .from(bucket)
    .createSignedUrls(missing, expiresInSec);

  const ttlMs = Math.min(expiresInSec * 1000 * 0.4, 15 * 60 * 1000);
  if (!error && Array.isArray(data)) {
    if (SIGNED_PREVIEW_CACHE.size > 1000) SIGNED_PREVIEW_CACHE.clear();
    for (const entry of data) {
      if (entry.path && entry.signedUrl) {
        result.set(entry.path, entry.signedUrl);
        SIGNED_PREVIEW_CACHE.set(`${bucket}:${entry.path}`, {
          url: entry.signedUrl,
          exp: now + ttlMs,
        });
      }
    }
    return result;
  }

  // Fallback for unexpected batch error
  await Promise.all(
    missing.map(async (p) => {
      result.set(p, await createSignedPreviewUrl(bucket, p, expiresInSec));
    })
  );
  return result;
}

export async function createSignedDownloadUrl(
  bucket: string,
  storagePath: string,
  filename: string,
  expiresInSec = 3600
): Promise<string | null> {
  if (!bucket || !storagePath) return null;
  const storage = getServiceStorage();
  const { data, error } = await storage.storage
    .from(bucket)
    .createSignedUrl(storagePath, expiresInSec, {
      download: sanitizeFilename(filename),
    });
  if (error || !data) return null;
  return data.signedUrl;
}

export async function deleteStorageObjects(params: {
  supabaseObjects?: Array<{ bucket: string; path: string }>;
  blobUrls?: string[];
}): Promise<void> {
  const storage = getServiceStorage();
  const byBucket = new Map<string, string[]>();

  for (const obj of params.supabaseObjects ?? []) {
    if (!obj.bucket || !obj.path) continue;
    const list = byBucket.get(obj.bucket) ?? [];
    list.push(obj.path);
    byBucket.set(obj.bucket, list);
  }

  for (const [bucket, paths] of byBucket.entries()) {
    try {
      await storage.storage.from(bucket).remove(paths);
    } catch {
      // Best-effort cleanup
    }
  }

  for (const url of params.blobUrls ?? []) {
    if (!url) continue;
    try {
      await del(url);
    } catch {
      // Best-effort cleanup
    }
  }
}

export async function mirrorBufferToMultiCloud(params: {
  ownerId: string;
  itemId: string;
  version: number;
  filename: string;
  bytes: Uint8Array;
  contentType: string;
}): Promise<{
  mirrorUrl: string | null;
  mirrorBucket: string;
  mirrorPath: string;
  checksum: string;
}> {
  const checksum = sha256Hex(params.bytes);
  const mirrorPath = `mirrors/${params.ownerId}/${params.itemId}/v${params.version}_${sanitizeFilename(params.filename)}`;

  // 1. Secondary Supabase private bucket replica
  await uploadServerBuffer(
    mirrorPath,
    params.bytes,
    params.contentType || "application/octet-stream",
    SECONDARY_MIRROR_BUCKET
  );

  // 2. Vercel Blob edge replica (when token configured)
  let mirrorUrl: string | null = null;
  if (process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    const blob = await put(mirrorPath, Buffer.from(params.bytes), {
      access: "public",
      addRandomSuffix: true,
      contentType: params.contentType || "application/octet-stream",
    });
    mirrorUrl = blob.url;
  }

  return {
    mirrorUrl,
    mirrorBucket: SECONDARY_MIRROR_BUCKET,
    mirrorPath,
    checksum,
  };
}

export async function readVercelBlobBytes(blobUrl: string): Promise<Uint8Array> {
  const res = await get(blobUrl, { access: "public" });
  if (!res) throw new Error("Vercel Blob mirror object missing");
  return new Uint8Array(await new Response(res.stream).arrayBuffer());
}
