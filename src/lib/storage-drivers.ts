import { del, get, put } from "@vercel/blob";
import { getServiceStorage } from "./supabase";
import type { StorageNode } from "./types";

export async function putChunkOnNode(
  node: StorageNode,
  objectPath: string,
  data: Uint8Array
): Promise<string> {
  if (node.storage_driver === "vercel_blob") {
    const result = await put(objectPath, Buffer.from(data), {
      access: "public",
      addRandomSuffix: true,
      contentType: "application/octet-stream",
    });
    return result.url;
  }

  const storage = getServiceStorage();
  const { data: uploaded, error } = await storage.storage
    .from(node.bucket_or_store)
    .upload(objectPath, data, {
      contentType: "application/octet-stream",
      upsert: true,
    });

  if (error) {
    throw new Error(
      `Node ${node.node_id} (${node.bucket_or_store}) upload failed: ${error.message}`
    );
  }
  return uploaded.path;
}

export async function getChunkFromNode(
  node: StorageNode,
  storageKey: string
): Promise<Uint8Array> {
  if (node.storage_driver === "vercel_blob") {
    const blobResult = await get(storageKey, { access: "public" });
    if (!blobResult) {
      throw new Error(`Blob missing on ${node.node_id}: ${storageKey}`);
    }
    const ab = await new Response(blobResult.stream).arrayBuffer();
    return new Uint8Array(ab);
  }

  const storage = getServiceStorage();
  const { data, error } = await storage.storage
    .from(node.bucket_or_store)
    .download(storageKey);
  if (error || !data) {
    throw new Error(
      `Node ${node.node_id} download failed: ${error?.message || "missing object"}`
    );
  }
  const ab = await data.arrayBuffer();
  return new Uint8Array(ab);
}

export async function deleteChunkFromNode(
  node: StorageNode,
  storageKey: string
): Promise<void> {
  try {
    if (node.storage_driver === "vercel_blob") {
      await del(storageKey);
      return;
    }
    const storage = getServiceStorage();
    await storage.storage.from(node.bucket_or_store).remove([storageKey]);
  } catch {
    // Best-effort cleanup if physical object was already removed
  }
}

export async function corruptChunkOnNode(
  node: StorageNode,
  storageKey: string,
  replacementObjectPath: string
): Promise<string> {
  const bytes = await getChunkFromNode(node, storageKey);
  const mutated = new Uint8Array(bytes);
  if (mutated.length > 0) {
    mutated[0] = mutated[0] ^ 0xff;
    if (mutated.length > 7) mutated[7] = mutated[7] ^ 0xaa;
  }
  const newKey = await putChunkOnNode(node, replacementObjectPath, mutated);
  if (node.storage_driver === "vercel_blob" && newKey !== storageKey) {
    await deleteChunkFromNode(node, storageKey);
  }
  return newKey;
}

export async function pingStorageNode(node: StorageNode): Promise<number> {
  const start = Date.now();
  if (node.storage_driver === "vercel_blob") {
    // Quick SDK check via lightweight store head / list prefix
    const { list } = await import("@vercel/blob");
    await list({ limit: 1 });
    return Math.max(5, Date.now() - start);
  }
  const storage = getServiceStorage();
  const { error } = await storage.storage
    .from(node.bucket_or_store)
    .list("", { limit: 1 });
  if (error) throw new Error(error.message);
  return Math.max(8, Date.now() - start);
}
