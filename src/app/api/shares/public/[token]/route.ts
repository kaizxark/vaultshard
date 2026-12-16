import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { sanitizeFilename, sha256Hex, verifyPassword } from "@/lib/crypto";
import {
  buildStorageObjectPath,
  copyStorageObject,
  createSignedDownloadUrl,
  createSignedPreviewUrl,
  downloadServerBuffer,
  DRIVE_BUCKET,
  uploadServerBuffer,
} from "@/lib/storage";
import { getActiveActor, getServiceDb } from "@/lib/supabase";

export const dynamic = "force-dynamic";

async function loadValidatedShare(token: string) {
  const db = getServiceDb();
  const { data: share } = await db
    .from("share_links")
    .select("*")
    .eq("token", token)
    .maybeSingle();

  if (!share) throw new Error("Share link not found.");
  if (share.revoked) throw new Error("This share link has been revoked.");
  if (share.expires_at && new Date(share.expires_at).getTime() < Date.now()) {
    throw new Error("This share link has expired.");
  }

  const { data: item } = await db
    .from("drive_items")
    .select("*")
    .eq("id", share.item_id)
    .maybeSingle();

  if (!item || item.trashed_at) {
    throw new Error("The shared file or folder is no longer available.");
  }

  const { data: owner } = await db
    .from("users")
    .select("username, display_name, email")
    .eq("user_id", item.owner_id)
    .maybeSingle();

  return { share, item, owner };
}

async function isDescendantInShare(rootFolderId: string, targetId: string): Promise<boolean> {
  if (rootFolderId === targetId) return true;
  const db = getServiceDb();
  let cursor: string | null = targetId;
  let depth = 0;
  const visited = new Set<string>();
  while (cursor && depth < 20 && !visited.has(cursor)) {
    if (cursor === rootFolderId) return true;
    visited.add(cursor);
    const res = await db
      .from("drive_items")
      .select("parent_id, trashed_at")
      .eq("id", cursor)
      .maybeSingle();
    const row = res.data as { parent_id: string | null; trashed_at: string | null } | null;
    if (!row || row.trashed_at) return false;
    cursor = row.parent_id;
    depth++;
  }
  return false;
}

async function buildSharePayload(
  share: Record<string, unknown>,
  rootItem: Record<string, unknown>,
  owner: Record<string, unknown> | null,
  targetItemId?: string | null
) {
  const db = getServiceDb();
  let activeItem = rootItem;

  if (targetItemId && targetItemId !== rootItem.id) {
    const allowed = await isDescendantInShare(String(rootItem.id), targetItemId);
    if (!allowed) throw new Error("Item is outside this shared folder.");
    const { data: child } = await db
      .from("drive_items")
      .select("*")
      .eq("id", targetItemId)
      .is("trashed_at", null)
      .single();
    if (!child) throw new Error("Shared item not found.");
    activeItem = child;
  }

  let children: Record<string, unknown>[] = [];
  if (activeItem.item_type === "folder") {
    const { data: folderChildren } = await db
      .from("drive_items")
      .select("id, name, item_type, mime_type, extension, size_bytes, updated_at, folder_color")
      .eq("parent_id", activeItem.id)
      .is("trashed_at", null)
      .eq("upload_status", "ready")
      .order("item_type", { ascending: false })
      .order("name", { ascending: true });
    children = folderChildren ?? [];
  }

  let previewUrl: string | null = null;
  let inlineContent: string | null = null;
  if (activeItem.storage_bucket && activeItem.storage_path) {
    previewUrl = await createSignedPreviewUrl(
      String(activeItem.storage_bucket),
      String(activeItem.storage_path),
      3600
    );
    const size = Number(activeItem.size_bytes ?? 0);
    const mime = String(activeItem.mime_type || "");
    const itemType = String(activeItem.item_type || "");
    if (
      size <= 2 * 1024 * 1024 &&
      (itemType === "doc" ||
        itemType === "sheet" ||
        itemType === "code" ||
        mime.startsWith("text/") ||
        mime === "application/json" ||
        mime === "image/svg+xml")
    ) {
      try {
        const bytes = await downloadServerBuffer(
          String(activeItem.storage_bucket),
          String(activeItem.storage_path)
        );
        inlineContent = Buffer.from(bytes).toString("utf8");
      } catch {
        inlineContent = null;
      }
    }
  }

  const { data: comments } = await db
    .from("item_comments")
    .select("*")
    .eq("item_id", activeItem.id)
    .order("created_at", { ascending: true });

  return {
    requiresPassword: false,
    share: {
      id: share.id,
      token: share.token,
      accessRole: share.access_role,
      allowDownload: share.allow_download,
      expiresAt: share.expires_at,
      maxDownloads: share.max_downloads,
      downloadCount: share.download_count,
    },
    ownerName: owner?.display_name || owner?.username || "VaultShard User",
    rootItem: {
      id: rootItem.id,
      name: rootItem.name,
      item_type: rootItem.item_type,
    },
    item: activeItem,
    children,
    previewUrl,
    inlineContent,
    comments: comments ?? [],
  };
}

export async function GET(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const { share, item, owner } = await loadValidatedShare(token);
    const url = new URL(req.url);
    const childId = url.searchParams.get("itemId");

    if (share.password_hash) {
      return NextResponse.json({
        requiresPassword: true,
        share: {
          token: share.token,
          accessRole: share.access_role,
          allowDownload: share.allow_download,
          expiresAt: share.expires_at,
          maxDownloads: share.max_downloads,
          downloadCount: share.download_count,
        },
        ownerName: owner?.display_name || owner?.username || "VaultShard User",
        item: {
          id: item.id,
          name: item.name,
          item_type: item.item_type,
          size_bytes: item.size_bytes,
          mime_type: item.mime_type,
        },
      });
    }

    const payload = await buildSharePayload(share, item, owner, childId);
    return NextResponse.json(payload);
  } catch (err) {
    return apiError(err, "Unable to open share link.");
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const { share, item, owner } = await loadValidatedShare(token);
    const body = (await req.json()) as {
      action: "unlock" | "download" | "save-copy" | "comment" | "edit";
      password?: string;
      itemId?: string;
      commentBody?: string;
      content?: string;
      plainText?: string;
    };

    if (share.password_hash) {
      if (!body.password || !verifyPassword(body.password, share.password_hash)) {
        return NextResponse.json({ error: "Incorrect share password." }, { status: 401 });
      }
    }

    if (body.action === "unlock") {
      const payload = await buildSharePayload(share, item, owner, body.itemId);
      return NextResponse.json(payload);
    }

    const db = getServiceDb();
    let targetItem = item;
    if (body.itemId && body.itemId !== item.id) {
      const allowed = await isDescendantInShare(item.id, body.itemId);
      if (!allowed) throw new Error("Item is outside this shared folder.");
      const { data: child } = await db
        .from("drive_items")
        .select("*")
        .eq("id", body.itemId)
        .is("trashed_at", null)
        .single();
      if (!child) throw new Error("Item not found.");
      targetItem = child;
    }

    if (body.action === "download") {
      if (!share.allow_download) {
        return NextResponse.json(
          { error: "Downloads are disabled for this shared link." },
          { status: 403 }
        );
      }
      if (share.max_downloads && share.download_count >= share.max_downloads) {
        return NextResponse.json(
          { error: "Download limit reached for this link." },
          { status: 403 }
        );
      }
      if (!targetItem.storage_bucket || !targetItem.storage_path) {
        return NextResponse.json({ error: "Folders cannot be downloaded directly here." }, { status: 400 });
      }
      const downloadUrl = await createSignedDownloadUrl(
        targetItem.storage_bucket,
        targetItem.storage_path,
        targetItem.name,
        900
      );
      await db
        .from("share_links")
        .update({ download_count: Number(share.download_count ?? 0) + 1 })
        .eq("id", share.id);
      return NextResponse.json({
        downloadUrl,
        downloadCount: Number(share.download_count ?? 0) + 1,
      });
    }

    if (body.action === "save-copy") {
      if (targetItem.item_type === "folder" || !targetItem.storage_bucket || !targetItem.storage_path) {
        return NextResponse.json({ error: "Only files can be copied to My Drive." }, { status: 400 });
      }
      const actor = await getActiveActor();
      const copyName = sanitizeFilename(targetItem.name);
      const { data: created, error } = await db
        .from("drive_items")
        .insert({
          owner_id: actor.id,
          parent_id: null,
          name: copyName,
          item_type: targetItem.item_type,
          mime_type: targetItem.mime_type,
          extension: targetItem.extension,
          size_bytes: targetItem.size_bytes,
          storage_bucket: DRIVE_BUCKET,
          checksum_sha256: targetItem.checksum_sha256,
          current_version: 1,
          content_text: targetItem.content_text,
          is_demo: actor.isDemo,
          upload_status: "ready",
        })
        .select("*")
        .single();
      if (error || !created) throw new Error(error?.message || "Failed to save copy.");

      const newPath = buildStorageObjectPath(actor.id, created.id, 1, copyName);
      await copyStorageObject(targetItem.storage_bucket, targetItem.storage_path, newPath);
      await Promise.all([
        db.from("drive_items").update({ storage_path: newPath }).eq("id", created.id),
        db.from("item_versions").insert({
          item_id: created.id,
          version_number: 1,
          size_bytes: targetItem.size_bytes,
          storage_bucket: DRIVE_BUCKET,
          storage_path: newPath,
          checksum_sha256: targetItem.checksum_sha256 || sha256Hex(created.id),
          created_by: actor.id,
          note: "Saved from shared link",
        }),
      ]);
      return NextResponse.json({ ok: true, itemId: created.id });
    }

    if (body.action === "comment") {
      if (share.access_role !== "commenter" && share.access_role !== "editor") {
        return NextResponse.json({ error: "Commenting is disabled on this link." }, { status: 403 });
      }
      const text = (body.commentBody || "").trim();
      if (!text) return NextResponse.json({ error: "Comment cannot be empty." }, { status: 400 });
      const actor = await getActiveActor();
      const { data: comment, error } = await db
        .from("item_comments")
        .insert({
          item_id: targetItem.id,
          author_id: actor.id,
          author_name: actor.isDemo ? "Guest Collaborator" : actor.displayName,
          author_email: actor.isDemo ? "guest@vaultshard.link" : actor.email,
          body: text.slice(0, 2000),
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return NextResponse.json({ comment }, { status: 201 });
    }

    if (body.action === "edit") {
      if (share.access_role !== "editor") {
        return NextResponse.json({ error: "Editor permission required." }, { status: 403 });
      }
      if (body.content === undefined || !targetItem.storage_path) {
        return NextResponse.json({ error: "Content required." }, { status: 400 });
      }
      const bytes = Buffer.from(body.content, "utf8");
      const checksum = sha256Hex(bytes);
      await uploadServerBuffer(
        targetItem.storage_path,
        bytes,
        targetItem.mime_type,
        targetItem.storage_bucket || DRIVE_BUCKET
      );
      await db
        .from("drive_items")
        .update({
          size_bytes: bytes.byteLength,
          checksum_sha256: checksum,
          content_text: (body.plainText ?? body.content).slice(0, 12000),
        })
        .eq("id", targetItem.id);
      return NextResponse.json({ ok: true, sizeBytes: bytes.byteLength });
    }

    return NextResponse.json({ error: "Unsupported share action." }, { status: 400 });
  } catch (err) {
    return apiError(err, "Share action failed.");
  }
}
