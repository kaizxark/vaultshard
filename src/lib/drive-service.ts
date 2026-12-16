import {
  extractExtension,
  inferMimeType,
  sanitizeFilename,
  sha256Hex,
} from "./crypto";
import { isImageKind } from "./format";
import {
  buildBreadcrumbsFromFolderMap,
  collectSubtreeIds,
  getBreadcrumbs,
  hasRole,
  isDescendantOrSelf,
  recordActivity,
  resolveItemAccess,
} from "./permissions";
import {
  buildStorageObjectPath,
  copyStorageObject,
  createDirectUploadTarget,
  createSignedDownloadUrl,
  createSignedPreviewUrl,
  createSignedPreviewUrlsBatch,
  deleteStorageObjects,
  downloadServerBuffer,
  DRIVE_BUCKET,
  MAX_DIRECT_UPLOAD_BYTES,
  mirrorBufferToMultiCloud,
  readVercelBlobBytes,
  uploadServerBuffer,
} from "./storage";
import { getServiceDb } from "./supabase";
import type {
  ActivityLog,
  DriveActor,
  DriveItem,
  DriveItemType,
  DriveView,
  DuplicateGroup,
  FolderTreeNode,
  ItemComment,
  ItemDetailsResponse,
  ItemPermission,
  ItemVersion,
  PermissionRole,
  ShareLinkInfo,
  StorageAnalyticsResponse,
  StorageCategoryStat,
  StorageSummary,
  VaultDocPayload,
  VaultSheetPayload,
} from "./types";

function actorScopeFilter(actor: DriveActor): string {
  return actor.isDemo
    ? `owner_id.eq.${actor.id},is_demo.eq.true`
    : `owner_id.eq.${actor.id}`;
}

export async function enrichDriveItems(
  rawItems: Record<string, unknown>[],
  actor: DriveActor,
  roleOverrideMap?: Map<string, PermissionRole>,
  includeThumbnails = true
): Promise<DriveItem[]> {
  if (rawItems.length === 0) return [];
  const db = getServiceDb();

  const itemIds = rawItems.map((r) => String(r.id));
  const ownerIds = Array.from(new Set(rawItems.map((r) => String(r.owner_id))));
  const folderIds = rawItems
    .filter((r) => r.item_type === "folder")
    .map((r) => String(r.id));

  const [starsRes, ownersRes, childrenRes, permsRes, sharesRes] = await Promise.all([
    db
      .from("item_stars")
      .select("item_id")
      .eq("user_id", actor.id)
      .in("item_id", itemIds),
    db
      .from("users")
      .select("user_id, username, display_name, email, avatar_color")
      .in("user_id", ownerIds),
    folderIds.length > 0
      ? db
          .from("drive_items")
          .select("parent_id")
          .in("parent_id", folderIds)
          .is("trashed_at", null)
          .eq("upload_status", "ready")
      : Promise.resolve({ data: [] as Array<{ parent_id: string }> }),
    db.from("item_permissions").select("item_id").in("item_id", itemIds),
    db
      .from("share_links")
      .select("item_id")
      .in("item_id", itemIds)
      .eq("revoked", false),
  ]);

  const starredSet = new Set((starsRes.data ?? []).map((s) => s.item_id));
  const ownerMap = new Map(
    (ownersRes.data ?? []).map((u) => [u.user_id, u])
  );

  const childCountMap = new Map<string, number>();
  for (const ch of childrenRes.data ?? []) {
    if (!ch.parent_id) continue;
    childCountMap.set(ch.parent_id, (childCountMap.get(ch.parent_id) ?? 0) + 1);
  }

  const shareCountMap = new Map<string, number>();
  for (const p of permsRes.data ?? []) {
    shareCountMap.set(p.item_id, (shareCountMap.get(p.item_id) ?? 0) + 1);
  }
  for (const s of sharesRes.data ?? []) {
    shareCountMap.set(s.item_id, (shareCountMap.get(s.item_id) ?? 0) + 1);
  }

  const enriched = rawItems.map((raw) => {
    const id = String(raw.id);
    const ownerId = String(raw.owner_id);
    const owner = ownerMap.get(ownerId);
    const isOwner = ownerId === actor.id || (Boolean(raw.is_demo) && actor.isDemo);
    const role = roleOverrideMap?.get(id) ?? (isOwner ? "owner" : "viewer");
    const shareCount = shareCountMap.get(id) ?? 0;

    return {
      ...(raw as unknown as DriveItem),
      size_bytes: Number(raw.size_bytes ?? 0),
      tags: Array.isArray(raw.tags) ? (raw.tags as string[]) : [],
      metadata: (raw.metadata as Record<string, unknown>) ?? {},
      starred: starredSet.has(id),
      role,
      owner_name: owner?.display_name || owner?.username || "VaultShard User",
      owner_email: owner?.email || "",
      owner_color: owner?.avatar_color || "#1a73e8",
      child_count: childCountMap.get(id) ?? 0,
      share_count: shareCount,
      is_shared: shareCount > 0,
      thumbnail_url: null as string | null,
    };
  });

  if (includeThumbnails) {
    const imageItems = enriched
      .filter((item) => item.storage_bucket && item.storage_path && isImageKind(item))
      .slice(0, 40);

    if (imageItems.length > 0) {
      const byBucket = new Map<string, DriveItem[]>();
      for (const item of imageItems) {
        const b = item.storage_bucket!;
        const list = byBucket.get(b) ?? [];
        list.push(item);
        byBucket.set(b, list);
      }

      await Promise.all(
        Array.from(byBucket.entries()).map(async ([bucket, bucketItems]) => {
          const paths = bucketItems.map((it) => it.storage_path!);
          const signedMap = await createSignedPreviewUrlsBatch(bucket, paths, 3600);
          for (const item of bucketItems) {
            item.thumbnail_url = signedMap.get(item.storage_path!) ?? null;
          }
        })
      );
    }
  }

  return enriched;
}

const FILTER_DOC_EXTS = new Set(["md", "txt", "docx"]);
const FILTER_SHEET_EXTS = new Set(["csv", "xlsx"]);
const FILTER_IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "svg"]);
const FILTER_VIDEO_EXTS = new Set(["mp4", "webm", "mov"]);
const FILTER_AUDIO_EXTS = new Set(["mp3", "wav", "ogg", "m4a"]);
const FILTER_CODE_EXTS = new Set([
  "ts",
  "tsx",
  "js",
  "jsx",
  "py",
  "json",
  "html",
  "css",
  "sql",
  "yaml",
  "yml",
]);
const FILTER_ARCHIVE_EXTS = new Set(["zip", "tar", "gz", "rar"]);

const STORAGE_DOCS_EXTS = new Set(["csv", "txt"]);
const STORAGE_IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "svg", "gif"]);
const STORAGE_CODE_EXTS = new Set(["md", "ts", "tsx", "js", "py", "json", "sql"]);
const STORAGE_ARCHIVE_EXTS = new Set(["pdf", "zip", "tar", "gz"]);
const INLINE_PREVIEW_EXTS = new Set([
  "md",
  "csv",
  "txt",
  "json",
  "ts",
  "tsx",
  "js",
  "py",
  "sql",
  "yaml",
  "yml",
  "html",
  "css",
]);

interface WorkspaceMetaResult {
  foldersTree: FolderTreeNode[];
  folderMap: Map<string, FolderTreeNode>;
  storageSummary: StorageSummary;
}

export async function fetchWorkspaceMeta(actor: DriveActor): Promise<WorkspaceMetaResult> {
  const db = getServiceDb();
  const { data: rows } = await db
    .from("drive_items")
    .select(
      "id, name, parent_id, folder_color, item_type, size_bytes, trashed_at, mirror_url, mirror_path"
    )
    .or(actorScopeFilter(actor))
    .eq("upload_status", "ready");

  let usedBytes = 0;
  let fileCount = 0;
  let folderCount = 0;
  let trashedCount = 0;
  let mirroredCount = 0;

  const rawFolders: Array<{ id: string; name: string; parent_id: string | null; folder_color: string | null }> = [];
  const parentIds = new Set<string>();

  for (const row of rows ?? []) {
    if (row.trashed_at) {
      trashedCount++;
      continue;
    }
    if (row.item_type === "folder") {
      folderCount++;
      rawFolders.push({
        id: row.id,
        name: row.name,
        parent_id: row.parent_id,
        folder_color: row.folder_color,
      });
      if (row.parent_id) parentIds.add(row.parent_id);
    } else {
      fileCount++;
      usedBytes += Number(row.size_bytes ?? 0);
      if (row.mirror_url || row.mirror_path) {
        mirroredCount++;
      }
    }
  }

  rawFolders.sort((a, b) => a.name.localeCompare(b.name));
  const folderMap = new Map<string, FolderTreeNode>();
  const foldersTree: FolderTreeNode[] = rawFolders.map((f) => {
    const node: FolderTreeNode = {
      ...f,
      has_children: parentIds.has(f.id),
    };
    folderMap.set(f.id, node);
    return node;
  });

  return {
    foldersTree,
    folderMap,
    storageSummary: {
      usedBytes,
      quotaBytes: actor.quotaBytes,
      fileCount,
      folderCount,
      trashedCount,
      mirroredCount,
    },
  };
}

export async function getStorageSummary(actor: DriveActor): Promise<StorageSummary> {
  const meta = await fetchWorkspaceMeta(actor);
  return meta.storageSummary;
}

export async function getFolderTree(actor: DriveActor): Promise<FolderTreeNode[]> {
  const meta = await fetchWorkspaceMeta(actor);
  return meta.foldersTree;
}

export async function listDriveItems(params: {
  actor: DriveActor;
  view: DriveView;
  parentId?: string | null;
  query?: string;
  filterType?: string;
  filterOwner?: string;
  sortBy?: "name" | "updated_at" | "size_bytes" | "last_opened_at";
  sortDir?: "asc" | "desc";
}) {
  const db = getServiceDb();
  const { actor, view } = params;
  const queryText = (params.query || "").trim().toLowerCase();
  const filterType = (params.filterType || "all").toLowerCase();
  const filterOwner = (params.filterOwner || "all").toLowerCase();

  let rawRows: Record<string, unknown>[] = [];
  const roleOverrideMap = new Map<string, PermissionRole>();
  let breadcrumbs = [{ id: null as string | null, name: "My Drive" }];

  // Fetch workspace folder tree + quota in ONE single query in parallel with the active view
  const metaPromise = fetchWorkspaceMeta(actor);
  let meta: WorkspaceMetaResult;

  if (queryText || filterType !== "all" || filterOwner === "shared") {
    const [ownedRes, sharedPermsRes, metaRes] = await Promise.all([
      db
        .from("drive_items")
        .select("*")
        .or(actorScopeFilter(actor))
        .is("trashed_at", null)
        .eq("upload_status", "ready"),
      db
        .from("item_permissions")
        .select("item_id, role")
        .or(`grantee_user_id.eq.${actor.id},grantee_email.eq.${actor.email.toLowerCase()}`),
      metaPromise,
    ]);
    meta = metaRes;

    const combined = new Map<string, Record<string, unknown>>();
    if (filterOwner !== "shared") {
      for (const r of ownedRes.data ?? []) {
        combined.set(r.id, r);
      }
    }

    const sharedIds = (sharedPermsRes.data ?? []).map((p) => p.item_id);
    if (sharedIds.length > 0 && filterOwner !== "me") {
      const { data: sharedRows } = await db
        .from("drive_items")
        .select("*")
        .in("id", sharedIds)
        .is("trashed_at", null)
        .eq("upload_status", "ready");
      for (const p of sharedPermsRes.data ?? []) {
        roleOverrideMap.set(p.item_id, p.role as PermissionRole);
      }
      for (const r of sharedRows ?? []) {
        if (!combined.has(r.id)) combined.set(r.id, r);
      }
    }

    rawRows = Array.from(combined.values()).filter((row) => {
      if (params.parentId && view === "my-drive" && row.parent_id !== params.parentId) {
        return false;
      }
      if (queryText) {
        const hay = `${row.name ?? ""} ${row.description ?? ""} ${row.content_text ?? ""} ${Array.isArray(row.tags) ? row.tags.join(" ") : ""}`.toLowerCase();
        if (!hay.includes(queryText)) return false;
      }
      if (filterType !== "all") {
        if (!matchesFilterType(row, filterType)) return false;
      }
      return true;
    });
    breadcrumbs = [{ id: null, name: queryText ? `Search: "${params.query}"` : "Filtered Results" }];
  } else if (view === "shared") {
    if (params.parentId) {
      const [access, childrenRes, metaRes] = await Promise.all([
        resolveItemAccess(params.parentId, actor, { includeMeta: false }),
        db
          .from("drive_items")
          .select("*")
          .eq("parent_id", params.parentId)
          .is("trashed_at", null)
          .eq("upload_status", "ready"),
        metaPromise,
      ]);
      meta = metaRes;
      if (!access || access.item.trashed_at) {
        throw new Error("Shared folder not found or access denied.");
      }
      rawRows = childrenRes.data ?? [];
      for (const r of rawRows) {
        roleOverrideMap.set(String(r.id), access.role);
      }
      breadcrumbs = await getBreadcrumbs(params.parentId, actor, "Shared with me");
    } else {
      const [permsRes, metaRes] = await Promise.all([
        db
          .from("item_permissions")
          .select("item_id, role")
          .or(`grantee_user_id.eq.${actor.id},grantee_email.eq.${actor.email.toLowerCase()}`),
        metaPromise,
      ]);
      meta = metaRes;

      const sharedIds = (permsRes.data ?? []).map((p) => p.item_id);
      if (sharedIds.length > 0) {
        const { data: sharedItems } = await db
          .from("drive_items")
          .select("*")
          .in("id", sharedIds)
          .is("trashed_at", null)
          .eq("upload_status", "ready");
        rawRows = (sharedItems ?? []).filter(
          (r) => r.owner_id !== actor.id && !(Boolean(r.is_demo) && actor.isDemo)
        );
        for (const p of permsRes.data ?? []) {
          roleOverrideMap.set(p.item_id, p.role as PermissionRole);
        }
      }
      breadcrumbs = [{ id: null, name: "Shared with me" }];
    }
  } else if (view === "starred") {
    const [starsRes, metaRes] = await Promise.all([
      db.from("item_stars").select("item_id").eq("user_id", actor.id),
      metaPromise,
    ]);
    meta = metaRes;
    const starIds = (starsRes.data ?? []).map((s) => s.item_id);
    if (starIds.length > 0) {
      const { data: starredRows } = await db
        .from("drive_items")
        .select("*")
        .in("id", starIds)
        .is("trashed_at", null)
        .eq("upload_status", "ready");
      rawRows = starredRows ?? [];
    }
    breadcrumbs = [{ id: null, name: "Starred" }];
  } else if (view === "recent") {
    const [recentRes, metaRes] = await Promise.all([
      db
        .from("drive_items")
        .select("*")
        .or(actorScopeFilter(actor))
        .neq("item_type", "folder")
        .is("trashed_at", null)
        .eq("upload_status", "ready")
        .order("last_opened_at", { ascending: false })
        .limit(60),
      metaPromise,
    ]);
    meta = metaRes;
    rawRows = recentRes.data ?? [];
    breadcrumbs = [{ id: null, name: "Recent" }];
  } else if (view === "trash") {
    const [trashedRes, metaRes] = await Promise.all([
      db
        .from("drive_items")
        .select("*")
        .or(actorScopeFilter(actor))
        .not("trashed_at", "is", null)
        .order("trashed_at", { ascending: false }),
      metaPromise,
    ]);
    meta = metaRes;

    const trashedIds = new Set((trashedRes.data ?? []).map((r) => r.id));
    rawRows = (trashedRes.data ?? []).filter((r) => {
      const m = (r.metadata as Record<string, unknown>) ?? {};
      if (m.trashedWithParent && r.parent_id && trashedIds.has(r.parent_id)) {
        return false;
      }
      return true;
    });
    breadcrumbs = [{ id: null, name: "Trash" }];
  } else if (view === "home") {
    const [homeRes, metaRes] = await Promise.all([
      db
        .from("drive_items")
        .select("*")
        .or(actorScopeFilter(actor))
        .is("trashed_at", null)
        .eq("upload_status", "ready")
        .order("last_opened_at", { ascending: false })
        .limit(40),
      metaPromise,
    ]);
    meta = metaRes;
    rawRows = homeRes.data ?? [];
    breadcrumbs = [{ id: null, name: "Home" }];
  } else {
    // my-drive
    if (params.parentId) {
      const [folderItemsRes, metaRes] = await Promise.all([
        db
          .from("drive_items")
          .select("*")
          .eq("parent_id", params.parentId)
          .is("trashed_at", null)
          .eq("upload_status", "ready"),
        metaPromise,
      ]);
      meta = metaRes;

      const fastCrumbs = buildBreadcrumbsFromFolderMap(
        params.parentId,
        meta.folderMap,
        "My Drive"
      );

      if (fastCrumbs) {
        // Owned/demo folder verified in memory via meta.folderMap — 0 extra DB roundtrips!
        rawRows = folderItemsRes.data ?? [];
        breadcrumbs = fastCrumbs;
      } else {
        // Fallback for nested shared folder accessed inside My Drive
        const access = await resolveItemAccess(params.parentId, actor, { includeMeta: false });
        if (!access || access.item.trashed_at) {
          throw new Error("Folder not found or inaccessible.");
        }
        rawRows = folderItemsRes.data ?? [];
        if (access.role !== "owner") {
          for (const r of rawRows) {
            roleOverrideMap.set(String(r.id), access.role);
          }
        }
        breadcrumbs = await getBreadcrumbs(params.parentId, actor, "My Drive");
      }
    } else {
      const [rootRes, metaRes] = await Promise.all([
        db
          .from("drive_items")
          .select("*")
          .or(actorScopeFilter(actor))
          .is("parent_id", null)
          .is("trashed_at", null)
          .eq("upload_status", "ready"),
        metaPromise,
      ]);
      meta = metaRes;
      rawRows = rootRes.data ?? [];
      breadcrumbs = [{ id: null, name: "My Drive" }];
    }
  }

  // Sort cleanly: folders always grouped before files when viewing my-drive/shared
  const sortBy = params.sortBy || (view === "recent" || view === "home" ? "last_opened_at" : "name");
  const sortDir = params.sortDir || (view === "recent" || view === "home" ? "desc" : "asc");
  const dirMul = sortDir === "asc" ? 1 : -1;

  rawRows.sort((a, b) => {
    if (view === "my-drive" || view === "shared") {
      const aFolder = a.item_type === "folder" ? 0 : 1;
      const bFolder = b.item_type === "folder" ? 0 : 1;
      if (aFolder !== bFolder) return aFolder - bFolder;
    }
    if (sortBy === "size_bytes") {
      return (Number(a.size_bytes ?? 0) - Number(b.size_bytes ?? 0)) * dirMul;
    }
    if (sortBy === "updated_at" || sortBy === "last_opened_at") {
      const at = Date.parse(String(a[sortBy] || a.updated_at)) || 0;
      const bt = Date.parse(String(b[sortBy] || b.updated_at)) || 0;
      return (at - bt) * dirMul;
    }
    return String(a.name ?? "").localeCompare(String(b.name ?? "")) * dirMul;
  });

  const items = await enrichDriveItems(rawRows, actor, roleOverrideMap, true);

  return {
    items,
    breadcrumbs,
    foldersTree: meta.foldersTree,
    storageSummary: meta.storageSummary,
    currentUser: actor,
  };
}

function matchesFilterType(row: Record<string, unknown>, filterType: string): boolean {
  const itemType = String(row.item_type || "");
  const ext = String(row.extension || "").toLowerCase();
  const mime = String(row.mime_type || "").toLowerCase();

  switch (filterType) {
    case "folder":
      return itemType === "folder";
    case "doc":
      return itemType === "doc" || FILTER_DOC_EXTS.has(ext);
    case "sheet":
      return itemType === "sheet" || FILTER_SHEET_EXTS.has(ext);
    case "pdf":
      return ext === "pdf" || mime === "application/pdf";
    case "image":
      return mime.startsWith("image/") || FILTER_IMAGE_EXTS.has(ext);
    case "video":
      return mime.startsWith("video/") || FILTER_VIDEO_EXTS.has(ext);
    case "audio":
      return mime.startsWith("audio/") || FILTER_AUDIO_EXTS.has(ext);
    case "code":
      return itemType === "code" || FILTER_CODE_EXTS.has(ext);
    case "archive":
      return FILTER_ARCHIVE_EXTS.has(ext) || mime.includes("zip");
    default:
      return true;
  }
}

export async function createFolder(params: {
  actor: DriveActor;
  name: string;
  parentId?: string | null;
  folderColor?: string | null;
  tags?: string[];
}): Promise<DriveItem> {
  const cleanName = sanitizeFilename(params.name);
  if (params.parentId) {
    const parentAccess = await resolveItemAccess(params.parentId, params.actor);
    if (!parentAccess || !hasRole(parentAccess.role, "editor")) {
      throw new Error("You do not have permission to create folders here.");
    }
    if (parentAccess.item.item_type !== "folder" || parentAccess.item.trashed_at) {
      throw new Error("Target parent is not an active folder.");
    }
  }

  const db = getServiceDb();
  const { data: created, error } = await db
    .from("drive_items")
    .insert({
      owner_id: params.actor.id,
      parent_id: params.parentId ?? null,
      name: cleanName,
      item_type: "folder",
      mime_type: "application/vnd.vaultshard.folder",
      extension: "",
      size_bytes: 0,
      folder_color: params.folderColor || "#5f6368",
      tags: params.tags ?? [],
      is_demo: params.actor.isDemo,
      upload_status: "ready",
    })
    .select("*")
    .single();

  if (error || !created) {
    throw new Error(error?.message || "Failed to create folder.");
  }

  await recordActivity({
    itemId: created.id,
    actor: params.actor,
    action: "created",
    details: { name: cleanName, type: "folder" },
  });

  const [enriched] = await enrichDriveItems([created], params.actor, undefined, false);
  return enriched;
}

export async function createNativeDoc(params: {
  actor: DriveActor;
  parentId?: string | null;
  itemType: "doc" | "sheet" | "code";
  name: string;
  initialContent?: string;
  language?: string;
}): Promise<DriveItem> {
  if (params.parentId) {
    const parentAccess = await resolveItemAccess(params.parentId, params.actor);
    if (!parentAccess || !hasRole(parentAccess.role, "editor")) {
      throw new Error("No write permission in target folder.");
    }
  }

  const now = new Date().toISOString();
  let finalName = sanitizeFilename(params.name);
  let payloadText = "";
  let plainText = "";
  let mimeType = "text/plain";
  let ext = "";

  if (params.itemType === "doc") {
    if (!finalName.endsWith(".vdoc")) finalName = `${finalName}.vdoc`;
    ext = "vdoc";
    mimeType = "application/vnd.vaultshard.doc+json";
    const docHtml =
      params.initialContent ||
      `<h1>${finalName.replace(/\.vdoc$/i, "")}</h1><p>Start writing your cloud document here...</p>`;
    const docPlain = docHtml
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/\s+/g, " ")
      .trim();
    const docWords = docPlain ? docPlain.split(/\s+/).length : 0;
    const docPayload: VaultDocPayload = {
      title: finalName.replace(/\.vdoc$/i, ""),
      html: docHtml,
      plainText: docPlain,
      updatedAt: now,
      wordCount: docWords,
    };
    payloadText = JSON.stringify(docPayload, null, 2);
    plainText = docPlain;
  } else if (params.itemType === "sheet") {
    if (!finalName.endsWith(".vsheet")) finalName = `${finalName}.vsheet`;
    ext = "vsheet";
    mimeType = "application/vnd.vaultshard.sheet+json";
    const sheetPayload: VaultSheetPayload = params.initialContent
      ? JSON.parse(params.initialContent)
      : {
          title: finalName.replace(/\.vsheet$/i, ""),
          activeTab: 0,
          updatedAt: now,
          tabs: [
            {
              name: "Sheet 1",
              columns: ["A", "B", "C", "D", "E"],
              rows: [
                ["Item", "Category", "Qty", "Unit Price", "Total"],
                ["Cloud Compute", "Infra", "4", "120", "=C2*D2"],
                ["Object Storage", "Storage", "2", "45", "=C3*D3"],
                ["Bandwidth CDN", "Edge", "1", "35", "=C4*D4"],
                ["Total Monthly", "", "", "", "=SUM(E2:E4)"],
              ],
            },
          ],
        };
    payloadText = JSON.stringify(sheetPayload, null, 2);
    plainText = sheetPayload.tabs.map((t) => t.rows.flat().join(" ")).join(" ");
  } else {
    ext = extractExtension(finalName) || (params.language === "markdown" ? "md" : "ts");
    if (!finalName.includes(".")) finalName = `${finalName}.${ext}`;
    mimeType = inferMimeType(finalName);
    payloadText =
      params.initialContent ??
      (ext === "md"
        ? `# ${finalName}\n\nWrite markdown notes here.\n`
        : `// ${finalName}\nexport function helloVault() {\n  return "VaultShard Cloud";\n}\n`);
    plainText = payloadText.slice(0, 10000);
  }

  const bytes = Buffer.from(payloadText, "utf8");
  const checksum = sha256Hex(bytes);
  const db = getServiceDb();

  const { data: created, error } = await db
    .from("drive_items")
    .insert({
      owner_id: params.actor.id,
      parent_id: params.parentId ?? null,
      name: finalName,
      item_type: params.itemType,
      mime_type: mimeType,
      extension: ext,
      size_bytes: bytes.byteLength,
      storage_bucket: DRIVE_BUCKET,
      checksum_sha256: checksum,
      current_version: 1,
      content_text: plainText.slice(0, 12000),
      is_demo: params.actor.isDemo,
      upload_status: "ready",
      metadata: {
        language: params.language || ext,
      },
    })
    .select("*")
    .single();

  if (error || !created) {
    throw new Error(error?.message || "Failed to create cloud document.");
  }

  const storagePath = buildStorageObjectPath(params.actor.id, created.id, 1, finalName);
  await uploadServerBuffer(storagePath, bytes, mimeType, DRIVE_BUCKET);

  await Promise.all([
    db.from("drive_items").update({ storage_path: storagePath }).eq("id", created.id),
    db.from("item_versions").insert({
      item_id: created.id,
      version_number: 1,
      size_bytes: bytes.byteLength,
      storage_bucket: DRIVE_BUCKET,
      storage_path: storagePath,
      checksum_sha256: checksum,
      created_by: params.actor.id,
      note: "Initial document created",
    }),
    recordActivity({
      itemId: created.id,
      actor: params.actor,
      action: "created",
      details: { name: finalName, type: params.itemType },
    }),
  ]);

  created.storage_path = storagePath;
  const [enriched] = await enrichDriveItems([created], params.actor, undefined, false);
  return enriched;
}

export async function saveNativeDocContent(params: {
  actor: DriveActor;
  itemId: string;
  content: string;
  plainText?: string;
  note?: string;
  createNewVersion?: boolean;
}): Promise<DriveItem> {
  const access = await resolveItemAccess(params.itemId, params.actor);
  if (!access || !hasRole(access.role, "editor")) {
    throw new Error("Editor permission required to modify this file.");
  }
  const { item } = access;
  const bytes = Buffer.from(params.content, "utf8");
  const checksum = sha256Hex(bytes);
  const db = getServiceDb();

  const shouldBumpVersion =
    Boolean(params.createNewVersion) || checksum !== item.checksum_sha256;

  let nextVersion = item.current_version;
  let storagePath = item.storage_path || buildStorageObjectPath(item.owner_id, item.id, 1, item.name);

  if (params.createNewVersion) {
    nextVersion = item.current_version + 1;
    storagePath = buildStorageObjectPath(item.owner_id, item.id, nextVersion, item.name);
  }

  await uploadServerBuffer(storagePath, bytes, item.mime_type, DRIVE_BUCKET);

  const plain = (params.plainText ?? params.content).slice(0, 12000);
  const { data: updated, error } = await db
    .from("drive_items")
    .update({
      size_bytes: bytes.byteLength,
      storage_bucket: DRIVE_BUCKET,
      storage_path: storagePath,
      checksum_sha256: checksum,
      current_version: nextVersion,
      content_text: plain,
      last_opened_at: new Date().toISOString(),
    })
    .eq("id", item.id)
    .select("*")
    .single();

  if (error || !updated) {
    throw new Error(error?.message || "Failed to save file content.");
  }

  if (params.createNewVersion) {
    await db.from("item_versions").insert({
      item_id: item.id,
      version_number: nextVersion,
      size_bytes: bytes.byteLength,
      storage_bucket: DRIVE_BUCKET,
      storage_path: storagePath,
      checksum_sha256: checksum,
      created_by: params.actor.id,
      note: params.note || `Saved v${nextVersion}`,
    });
  } else if (shouldBumpVersion) {
    await db
      .from("item_versions")
      .update({
        size_bytes: bytes.byteLength,
        storage_path: storagePath,
        checksum_sha256: checksum,
      })
      .eq("item_id", item.id)
      .eq("version_number", item.current_version);
  }

  await recordActivity({
    itemId: item.id,
    actor: params.actor,
    action: "edited",
    details: { version: nextVersion, note: params.note || "Updated content" },
  });

  const [enriched] = await enrichDriveItems([updated], params.actor, undefined, false);
  return enriched;
}

export async function initDirectUpload(params: {
  actor: DriveActor;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  parentId?: string | null;
  existingItemId?: string | null;
  checksumSha256?: string | null;
}) {
  if (params.sizeBytes < 0 || params.sizeBytes > MAX_DIRECT_UPLOAD_BYTES) {
    throw new Error(
      `File size must be between 0 bytes and ${Math.round(MAX_DIRECT_UPLOAD_BYTES / (1024 * 1024))} MB.`
    );
  }

  const summary = await getStorageSummary(params.actor);
  if (summary.usedBytes + params.sizeBytes > params.actor.quotaBytes) {
    throw new Error("Storage quota exceeded. Free up space in Trash or Storage manager.");
  }

  const db = getServiceDb();
  const cleanName = sanitizeFilename(params.filename);
  const ext = extractExtension(cleanName);
  const mime = inferMimeType(cleanName, params.mimeType);

  let itemId = params.existingItemId ?? null;
  let ownerId = params.actor.id;
  let versionNumber = 1;

  if (itemId) {
    const access = await resolveItemAccess(itemId, params.actor);
    if (!access || !hasRole(access.role, "editor")) {
      throw new Error("Editor access required to upload a new version.");
    }
    ownerId = access.item.owner_id;
    versionNumber = access.item.current_version + 1;
  } else {
    if (params.parentId) {
      const parentAccess = await resolveItemAccess(params.parentId, params.actor);
      if (!parentAccess || !hasRole(parentAccess.role, "editor")) {
        throw new Error("No write permission in target folder.");
      }
      ownerId = parentAccess.item.owner_id;
    }

    const itemType: DriveItemType =
      ext === "vdoc"
        ? "doc"
        : ext === "vsheet"
          ? "sheet"
          : ["md", "ts", "tsx", "js", "py", "json", "sql", "yaml", "yml"].includes(ext)
            ? "code"
            : "file";

    const { data: created, error } = await db
      .from("drive_items")
      .insert({
        owner_id: ownerId,
        parent_id: params.parentId ?? null,
        name: cleanName,
        item_type: itemType,
        mime_type: mime,
        extension: ext,
        size_bytes: params.sizeBytes,
        storage_bucket: DRIVE_BUCKET,
        checksum_sha256: params.checksumSha256 ?? null,
        current_version: 1,
        is_demo: params.actor.isDemo,
        upload_status: "pending",
      })
      .select("id")
      .single();

    if (error || !created) {
      throw new Error(error?.message || "Failed to initialize file record.");
    }
    itemId = created.id;
  }

  const storagePath = buildStorageObjectPath(ownerId, itemId!, versionNumber, cleanName);
  const target = await createDirectUploadTarget(storagePath);

  return {
    itemId: itemId!,
    versionNumber,
    storagePath: target.path,
    signedUrl: target.signedUrl,
    token: target.token,
  };
}

export async function completeDirectUpload(params: {
  actor: DriveActor;
  itemId: string;
  versionNumber: number;
  storagePath: string;
  sizeBytes: number;
  checksumSha256?: string | null;
  note?: string | null;
  vaultProtected?: boolean;
  contentText?: string | null;
}): Promise<DriveItem> {
  const access = await resolveItemAccess(params.itemId, params.actor);
  if (!access || !hasRole(access.role, "editor")) {
    throw new Error("Unauthorized upload completion.");
  }

  const { item } = access;
  const db = getServiceDb();
  let checksum = params.checksumSha256 || "";
  let textSnippet = params.contentText || "";

  // Compute server-side SHA-256 and text snippet for reasonable file sizes when not supplied
  let downloadedBytes: Uint8Array | null = null;
  if ((!checksum || params.vaultProtected || (!textSnippet && item.mime_type.startsWith("text/"))) && params.sizeBytes <= 8 * 1024 * 1024) {
    downloadedBytes = await downloadServerBuffer(DRIVE_BUCKET, params.storagePath);
    checksum = checksum || sha256Hex(downloadedBytes);
    if (!textSnippet && (item.mime_type.startsWith("text/") || item.item_type === "code" || item.mime_type === "application/json")) {
      textSnippet = Buffer.from(downloadedBytes).toString("utf8").slice(0, 12000);
    }
  }
  checksum = checksum || sha256Hex(`${item.id}:${params.storagePath}:${params.sizeBytes}`);

  let mirrorUrl = item.mirror_url;
  let mirrorBucket = item.mirror_bucket;
  let mirrorPath = item.mirror_path;

  if (params.vaultProtected && downloadedBytes && downloadedBytes.byteLength <= 4 * 1024 * 1024) {
    const mirrored = await mirrorBufferToMultiCloud({
      ownerId: item.owner_id,
      itemId: item.id,
      version: params.versionNumber,
      filename: item.name,
      bytes: downloadedBytes,
      contentType: item.mime_type,
    });
    mirrorUrl = mirrored.mirrorUrl;
    mirrorBucket = mirrored.mirrorBucket;
    mirrorPath = mirrored.mirrorPath;
  }

  const { data: updated, error } = await db
    .from("drive_items")
    .update({
      size_bytes: params.sizeBytes,
      storage_bucket: DRIVE_BUCKET,
      storage_path: params.storagePath,
      mirror_url: mirrorUrl,
      mirror_bucket: mirrorBucket,
      mirror_path: mirrorPath,
      checksum_sha256: checksum,
      current_version: params.versionNumber,
      content_text: textSnippet || item.content_text,
      upload_status: "ready",
      last_opened_at: new Date().toISOString(),
      metadata: {
        ...item.metadata,
        vaultProtected: Boolean(params.vaultProtected || mirrorUrl || mirrorPath),
      },
    })
    .eq("id", item.id)
    .select("*")
    .single();

  if (error || !updated) {
    throw new Error(error?.message || "Failed to finalize upload.");
  }

  await db.from("item_versions").upsert(
    {
      item_id: item.id,
      version_number: params.versionNumber,
      size_bytes: params.sizeBytes,
      storage_bucket: DRIVE_BUCKET,
      storage_path: params.storagePath,
      mirror_url: mirrorUrl,
      checksum_sha256: checksum,
      created_by: params.actor.id,
      note: params.note || (params.versionNumber === 1 ? "Initial upload" : `Uploaded v${params.versionNumber}`),
    },
    { onConflict: "item_id,version_number" }
  );

  await recordActivity({
    itemId: item.id,
    actor: params.actor,
    action: "uploaded",
    details: {
      name: item.name,
      version: params.versionNumber,
      sizeBytes: params.sizeBytes,
      vaultProtected: Boolean(mirrorUrl || mirrorPath),
    },
  });

  const [enriched] = await enrichDriveItems([updated], params.actor, undefined, true);
  return enriched;
}

export async function getItemDetails(
  itemId: string,
  actor: DriveActor
): Promise<ItemDetailsResponse> {
  const access = await resolveItemAccess(itemId, actor);
  if (!access) {
    throw new Error("File not found or access denied.");
  }

  const { item } = access;
  const db = getServiceDb();

  const wantsInlineContent =
    Boolean(item.storage_bucket && item.storage_path) &&
    item.size_bytes <= 2 * 1024 * 1024 &&
    (item.item_type === "doc" ||
      item.item_type === "sheet" ||
      item.item_type === "code" ||
      item.mime_type.startsWith("text/") ||
      item.mime_type === "application/json" ||
      item.mime_type === "image/svg+xml" ||
      INLINE_PREVIEW_EXTS.has(item.extension.toLowerCase()));

  // Run last_opened_at update, metadata fetches, signed URLs, and inline content in ONE parallel wave
  const [
    _touchRes,
    breadcrumbs,
    versionsRes,
    permsRes,
    sharesRes,
    commentsRes,
    activityRes,
    previewUrl,
    downloadUrl,
    inlineContent,
  ] = await Promise.all([
    db
      .from("drive_items")
      .update({ last_opened_at: new Date().toISOString() })
      .eq("id", item.id),
    getBreadcrumbs(item.parent_id, actor, item.role === "owner" ? "My Drive" : "Shared with me"),
    db
      .from("item_versions")
      .select("*")
      .eq("item_id", item.id)
      .order("version_number", { ascending: false }),
    db
      .from("item_permissions")
      .select("*")
      .eq("item_id", item.id)
      .order("created_at", { ascending: true }),
    db
      .from("share_links")
      .select("*")
      .eq("item_id", item.id)
      .eq("revoked", false)
      .order("created_at", { ascending: false }),
    db
      .from("item_comments")
      .select("*")
      .eq("item_id", item.id)
      .order("created_at", { ascending: true }),
    db
      .from("activity_logs")
      .select("*")
      .eq("item_id", item.id)
      .order("created_at", { ascending: false })
      .limit(30),
    item.storage_bucket && item.storage_path
      ? createSignedPreviewUrl(item.storage_bucket, item.storage_path, 3600)
      : Promise.resolve(null),
    item.storage_bucket && item.storage_path
      ? createSignedDownloadUrl(item.storage_bucket, item.storage_path, item.name, 3600)
      : Promise.resolve(null),
    wantsInlineContent && item.storage_bucket && item.storage_path
      ? downloadServerBuffer(item.storage_bucket, item.storage_path)
          .then((bytes) => Buffer.from(bytes).toString("utf8"))
          .catch(() => null)
      : Promise.resolve(null),
  ]);
  void _touchRes;

  const shareLinks: ShareLinkInfo[] = (sharesRes.data ?? []).map((s) => ({
    id: s.id,
    item_id: s.item_id,
    token: s.token,
    access_role: s.access_role,
    allow_download: s.allow_download,
    has_password: Boolean(s.password_hash),
    expires_at: s.expires_at,
    max_downloads: s.max_downloads,
    download_count: s.download_count,
    revoked: s.revoked,
    created_by: s.created_by,
    created_at: s.created_at,
  }));

  return {
    item,
    breadcrumbs,
    versions: (versionsRes.data ?? []) as ItemVersion[],
    permissions: (permsRes.data ?? []) as ItemPermission[],
    shareLinks,
    comments: (commentsRes.data ?? []) as ItemComment[],
    activity: (activityRes.data ?? []) as ActivityLog[],
    previewUrl,
    downloadUrl,
    inlineContent,
  };
}

export async function updateDriveItem(params: {
  actor: DriveActor;
  itemId: string;
  name?: string;
  parentId?: string | null;
  hasParentId?: boolean;
  folderColor?: string | null;
  description?: string;
  tags?: string[];
  starred?: boolean;
  trashed?: boolean;
}) {
  const access = await resolveItemAccess(params.itemId, params.actor);
  if (!access) throw new Error("Item not found or access denied.");

  const { item, role } = access;
  const db = getServiceDb();

  // Star toggle is allowed for any viewer/collaborator!
  if (typeof params.starred === "boolean") {
    if (params.starred) {
      await db
        .from("item_stars")
        .upsert({ user_id: params.actor.id, item_id: item.id }, { onConflict: "user_id,item_id" });
    } else {
      await db
        .from("item_stars")
        .delete()
        .eq("user_id", params.actor.id)
        .eq("item_id", item.id);
    }
    await recordActivity({
      itemId: item.id,
      actor: params.actor,
      action: params.starred ? "starred" : "unstarred",
    });
  }

  const needsEditor =
    params.name !== undefined ||
    params.hasParentId ||
    params.folderColor !== undefined ||
    params.description !== undefined ||
    params.tags !== undefined ||
    typeof params.trashed === "boolean";

  if (needsEditor && !hasRole(role, "editor")) {
    throw new Error("Editor access required to modify this item.");
  }

  const patch: Record<string, unknown> = {};

  if (params.name !== undefined) {
    const clean = sanitizeFilename(params.name);
    patch.name = clean;
    patch.extension = item.item_type === "folder" ? "" : extractExtension(clean);
  }

  if (params.hasParentId) {
    const targetParent = params.parentId ?? null;
    if (targetParent) {
      if (await isDescendantOrSelf(targetParent, item.id)) {
        throw new Error("Cannot move a folder into itself or its own subfolder.");
      }
      const pAccess = await resolveItemAccess(targetParent, params.actor);
      if (!pAccess || !hasRole(pAccess.role, "editor") || pAccess.item.item_type !== "folder") {
        throw new Error("Target folder is invalid or not writable.");
      }
    }
    patch.parent_id = targetParent;
  }

  if (params.folderColor !== undefined && item.item_type === "folder") {
    patch.folder_color = params.folderColor;
  }
  if (params.description !== undefined) {
    patch.description = params.description.slice(0, 2000);
  }
  if (params.tags !== undefined) {
    patch.tags = params.tags.map((t) => t.trim()).filter(Boolean).slice(0, 12);
  }

  if (typeof params.trashed === "boolean") {
    if (params.trashed && !item.trashed_at) {
      const now = new Date().toISOString();
      patch.trashed_at = now;
      patch.original_parent_id = item.parent_id;

      if (item.item_type === "folder") {
        const subtree = await collectSubtreeIds([item.id]);
        const childIds = subtree.filter((id) => id !== item.id);
        if (childIds.length > 0) {
          const { data: children } = await db
            .from("drive_items")
            .select("id, metadata, trashed_at")
            .in("id", childIds)
            .is("trashed_at", null);

          await Promise.all(
            (children ?? []).map((ch) =>
              db
                .from("drive_items")
                .update({
                  trashed_at: now,
                  metadata: {
                    ...((ch.metadata as Record<string, unknown>) ?? {}),
                    trashedWithParent: item.id,
                  },
                })
                .eq("id", ch.id)
            )
          );
        }
      }
      await recordActivity({
        itemId: item.id,
        actor: params.actor,
        action: "trashed",
        details: { name: item.name },
      });
    } else if (!params.trashed && item.trashed_at) {
      patch.trashed_at = null;
      // Restore to original parent if that parent still exists and is active
      let targetParent = item.original_parent_id ?? item.parent_id;
      if (targetParent) {
        const { data: pRow } = await db
          .from("drive_items")
          .select("id, trashed_at")
          .eq("id", targetParent)
          .maybeSingle();
        if (!pRow || pRow.trashed_at) {
          targetParent = null;
        }
      }
      patch.parent_id = targetParent;
      patch.original_parent_id = null;

      if (item.item_type === "folder") {
        const subtree = await collectSubtreeIds([item.id]);
        const childIds = subtree.filter((id) => id !== item.id);
        if (childIds.length > 0) {
          const { data: children } = await db
            .from("drive_items")
            .select("id, metadata")
            .in("id", childIds)
            .not("trashed_at", "is", null);

          await Promise.all(
            (children ?? [])
              .filter(
                (ch) =>
                  ((ch.metadata as Record<string, unknown>) ?? {}).trashedWithParent ===
                  item.id
              )
              .map((ch) => {
                const nextMeta = { ...((ch.metadata as Record<string, unknown>) ?? {}) };
                delete nextMeta.trashedWithParent;
                return db
                  .from("drive_items")
                  .update({ trashed_at: null, metadata: nextMeta })
                  .eq("id", ch.id);
              })
          );
        }
      }

      await recordActivity({
        itemId: item.id,
        actor: params.actor,
        action: "restored",
        details: { name: item.name },
      });
    }
  }

  if (Object.keys(patch).length > 0) {
    const { error } = await db.from("drive_items").update(patch).eq("id", item.id);
    if (error) throw new Error(error.message);

    if (params.name !== undefined && params.name !== item.name) {
      await recordActivity({
        itemId: item.id,
        actor: params.actor,
        action: "renamed",
        details: { from: item.name, to: patch.name },
      });
    }
    if (params.hasParentId) {
      await recordActivity({
        itemId: item.id,
        actor: params.actor,
        action: "moved",
        details: { parentId: patch.parent_id },
      });
    }
  }

  const refreshed = await resolveItemAccess(item.id, params.actor);
  return refreshed!.item;
}

export async function deleteItemsPermanently(
  itemIds: string[],
  actor: DriveActor
): Promise<{ deletedCount: number }> {
  const db = getServiceDb();
  const allowedRoots: string[] = [];

  for (const id of itemIds) {
    const access = await resolveItemAccess(id, actor);
    if (!access || access.role !== "owner") {
      throw new Error("Only the item owner can permanently delete items.");
    }
    allowedRoots.push(id);
  }

  if (allowedRoots.length === 0) return { deletedCount: 0 };

  const allIds = await collectSubtreeIds(allowedRoots);

  const [itemsRes, versionsRes] = await Promise.all([
    db
      .from("drive_items")
      .select("id, storage_bucket, storage_path, mirror_bucket, mirror_path, mirror_url")
      .in("id", allIds),
    db
      .from("item_versions")
      .select("storage_bucket, storage_path, mirror_url")
      .in("item_id", allIds),
  ]);

  const supabaseObjects: Array<{ bucket: string; path: string }> = [];
  const blobUrls: string[] = [];

  for (const row of itemsRes.data ?? []) {
    if (row.storage_bucket && row.storage_path) {
      supabaseObjects.push({ bucket: row.storage_bucket, path: row.storage_path });
    }
    if (row.mirror_bucket && row.mirror_path) {
      supabaseObjects.push({ bucket: row.mirror_bucket, path: row.mirror_path });
    }
    if (row.mirror_url) blobUrls.push(row.mirror_url);
  }

  for (const ver of versionsRes.data ?? []) {
    if (ver.storage_bucket && ver.storage_path) {
      supabaseObjects.push({ bucket: ver.storage_bucket, path: ver.storage_path });
    }
    if (ver.mirror_url) blobUrls.push(ver.mirror_url);
  }

  await deleteStorageObjects({ supabaseObjects, blobUrls });
  await db.from("drive_items").delete().in("id", allowedRoots);

  return { deletedCount: allIds.length };
}

export async function copyDriveItem(
  itemId: string,
  actor: DriveActor,
  targetParentId?: string | null
): Promise<DriveItem> {
  const access = await resolveItemAccess(itemId, actor);
  if (!access) throw new Error("Item not found or access denied.");
  const { item } = access;
  if (item.item_type === "folder") {
    throw new Error("Folder duplication is not supported directly; select files inside to copy.");
  }

  const destParent = targetParentId !== undefined ? targetParentId : item.parent_id;
  if (destParent) {
    const pAccess = await resolveItemAccess(destParent, actor);
    if (!pAccess || !hasRole(pAccess.role, "editor")) {
      throw new Error("No write access to destination folder.");
    }
  }

  const summary = await getStorageSummary(actor);
  if (summary.usedBytes + item.size_bytes > actor.quotaBytes) {
    throw new Error("Storage quota exceeded.");
  }

  const db = getServiceDb();
  const copyName = `Copy of ${item.name}`;

  const { data: created, error } = await db
    .from("drive_items")
    .insert({
      owner_id: actor.id,
      parent_id: destParent ?? null,
      name: copyName,
      item_type: item.item_type,
      mime_type: item.mime_type,
      extension: item.extension,
      size_bytes: item.size_bytes,
      storage_bucket: DRIVE_BUCKET,
      checksum_sha256: item.checksum_sha256,
      current_version: 1,
      tags: item.tags,
      description: item.description,
      content_text: item.content_text,
      is_demo: actor.isDemo,
      upload_status: "ready",
    })
    .select("*")
    .single();

  if (error || !created) throw new Error(error?.message || "Failed to copy item.");

  if (item.storage_bucket && item.storage_path) {
    const newPath = buildStorageObjectPath(actor.id, created.id, 1, copyName);
    await copyStorageObject(item.storage_bucket, item.storage_path, newPath);
    await Promise.all([
      db.from("drive_items").update({ storage_path: newPath }).eq("id", created.id),
      db.from("item_versions").insert({
        item_id: created.id,
        version_number: 1,
        size_bytes: item.size_bytes,
        storage_bucket: DRIVE_BUCKET,
        storage_path: newPath,
        checksum_sha256: item.checksum_sha256 || sha256Hex(created.id),
        created_by: actor.id,
        note: `Copied from ${item.name}`,
      }),
    ]);
    created.storage_path = newPath;
  }

  await recordActivity({
    itemId: created.id,
    actor,
    action: "copied",
    details: { sourceId: item.id, sourceName: item.name },
  });

  const [enriched] = await enrichDriveItems([created], actor, undefined, true);
  return enriched;
}

export async function restoreItemVersion(
  itemId: string,
  versionId: string,
  actor: DriveActor
): Promise<DriveItem> {
  const access = await resolveItemAccess(itemId, actor);
  if (!access || !hasRole(access.role, "editor")) {
    throw new Error("Editor access required to restore versions.");
  }

  const db = getServiceDb();
  const { data: ver } = await db
    .from("item_versions")
    .select("*")
    .eq("id", versionId)
    .eq("item_id", itemId)
    .single();

  if (!ver || !ver.storage_path) {
    throw new Error("Target version not found.");
  }

  const nextVersion = access.item.current_version + 1;
  const newPath = buildStorageObjectPath(
    access.item.owner_id,
    itemId,
    nextVersion,
    access.item.name
  );
  await copyStorageObject(ver.storage_bucket || DRIVE_BUCKET, ver.storage_path, newPath);

  const { data: updated, error } = await db
    .from("drive_items")
    .update({
      size_bytes: ver.size_bytes,
      storage_bucket: ver.storage_bucket || DRIVE_BUCKET,
      storage_path: newPath,
      checksum_sha256: ver.checksum_sha256,
      current_version: nextVersion,
    })
    .eq("id", itemId)
    .select("*")
    .single();

  if (error || !updated) throw new Error(error?.message || "Version restore failed.");

  await db.from("item_versions").insert({
    item_id: itemId,
    version_number: nextVersion,
    size_bytes: ver.size_bytes,
    storage_bucket: ver.storage_bucket || DRIVE_BUCKET,
    storage_path: newPath,
    checksum_sha256: ver.checksum_sha256,
    created_by: actor.id,
    note: `Restored from v${ver.version_number}`,
  });

  await recordActivity({
    itemId,
    actor,
    action: "version_restored",
    details: { restoredFrom: ver.version_number, newVersion: nextVersion },
  });

  const [enriched] = await enrichDriveItems([updated], actor, undefined, true);
  return enriched;
}

export async function runVaultAction(
  itemId: string,
  action: "mirror" | "verify",
  actor: DriveActor
) {
  const access = await resolveItemAccess(itemId, actor);
  if (!access || !hasRole(access.role, "editor")) {
    throw new Error("Editor access required for Multi-Cloud Vault operations.");
  }
  const { item } = access;
  if (item.item_type === "folder" || !item.storage_bucket || !item.storage_path) {
    throw new Error("Only files can be mirrored or integrity-verified.");
  }

  const db = getServiceDb();

  if (action === "mirror") {
    const bytes = await downloadServerBuffer(item.storage_bucket, item.storage_path);
    const mirrored = await mirrorBufferToMultiCloud({
      ownerId: item.owner_id,
      itemId: item.id,
      version: item.current_version,
      filename: item.name,
      bytes,
      contentType: item.mime_type,
    });
    await db
      .from("drive_items")
      .update({
        mirror_url: mirrored.mirrorUrl,
        mirror_bucket: mirrored.mirrorBucket,
        mirror_path: mirrored.mirrorPath,
        checksum_sha256: mirrored.checksum,
        metadata: {
          ...item.metadata,
          vaultProtected: true,
          lastVerifiedAt: new Date().toISOString(),
        },
      })
      .eq("id", item.id);

    await recordActivity({
      itemId: item.id,
      actor,
      action: "vault_mirrored",
      details: {
        vercelBlob: Boolean(mirrored.mirrorUrl),
        supabaseReplica: mirrored.mirrorBucket,
      },
    });

    return {
      ok: true,
      action: "mirror",
      checksum: mirrored.checksum,
      vercelBlob: Boolean(mirrored.mirrorUrl),
      secondaryBucket: mirrored.mirrorBucket,
    };
  }

  // Verify & Self-Heal
  let primaryHealthy = false;
  let primaryChecksum = "";
  try {
    const primaryBytes = await downloadServerBuffer(item.storage_bucket, item.storage_path);
    primaryChecksum = sha256Hex(primaryBytes);
    primaryHealthy = !item.checksum_sha256 || primaryChecksum === item.checksum_sha256;
  } catch {
    primaryHealthy = false;
  }

  let healed = false;
  if (!primaryHealthy && (item.mirror_bucket && item.mirror_path || item.mirror_url)) {
    let recoveredBytes: Uint8Array | null = null;
    if (item.mirror_bucket && item.mirror_path) {
      try {
        const candidate = await downloadServerBuffer(item.mirror_bucket, item.mirror_path);
        if (!item.checksum_sha256 || sha256Hex(candidate) === item.checksum_sha256) {
          recoveredBytes = candidate;
        }
      } catch {
        // Fallback to Vercel Blob
      }
    }
    if (!recoveredBytes && item.mirror_url) {
      const candidate = await readVercelBlobBytes(item.mirror_url);
      if (!item.checksum_sha256 || sha256Hex(candidate) === item.checksum_sha256) {
        recoveredBytes = candidate;
      }
    }
    if (recoveredBytes) {
      await uploadServerBuffer(item.storage_path, recoveredBytes, item.mime_type, item.storage_bucket);
      primaryHealthy = true;
      healed = true;
      primaryChecksum = sha256Hex(recoveredBytes);
    }
  }

  await db
    .from("drive_items")
    .update({
      metadata: {
        ...item.metadata,
        lastVerifiedAt: new Date().toISOString(),
        lastIntegrityStatus: primaryHealthy ? "verified" : "corrupted",
      },
    })
    .eq("id", item.id);

  await recordActivity({
    itemId: item.id,
    actor,
    action: "integrity_verified",
    details: { healthy: primaryHealthy, healed, checksum: primaryChecksum },
  });

  return {
    ok: primaryHealthy,
    action: "verify",
    healed,
    checksum: primaryChecksum,
  };
}

export async function getStorageAnalytics(
  actor: DriveActor
): Promise<StorageAnalyticsResponse> {
  const db = getServiceDb();
  const [{ data: rawFiles }, summary] = await Promise.all([
    db
      .from("drive_items")
      .select("*")
      .or(actorScopeFilter(actor))
      .neq("item_type", "folder")
      .is("trashed_at", null)
      .eq("upload_status", "ready")
      .order("size_bytes", { ascending: false }),
    getStorageSummary(actor),
  ]);

  const files = await enrichDriveItems(rawFiles ?? [], actor, undefined, false);

  const buckets: Record<string, StorageCategoryStat> = {
    docs: { key: "docs", label: "Docs & Sheets", bytes: 0, count: 0, color: "#1a73e8" },
    media: { key: "media", label: "Images & Media", bytes: 0, count: 0, color: "#d93025" },
    av: { key: "av", label: "Video & Audio", bytes: 0, count: 0, color: "#8e24aa" },
    code: { key: "code", label: "Code & Markdown", bytes: 0, count: 0, color: "#188038" },
    archives: { key: "archives", label: "PDFs & Archives", bytes: 0, count: 0, color: "#e37400" },
    other: { key: "other", label: "Other Binary", bytes: 0, count: 0, color: "#5f6368" },
  };

  const byChecksum = new Map<string, DriveItem[]>();

  for (const f of files) {
    const ext = f.extension.toLowerCase();
    const mime = f.mime_type.toLowerCase();
    if (f.item_type === "doc" || f.item_type === "sheet" || STORAGE_DOCS_EXTS.has(ext)) {
      buckets.docs.bytes += f.size_bytes;
      buckets.docs.count++;
    } else if (mime.startsWith("image/") || STORAGE_IMAGE_EXTS.has(ext)) {
      buckets.media.bytes += f.size_bytes;
      buckets.media.count++;
    } else if (mime.startsWith("video/") || mime.startsWith("audio/")) {
      buckets.av.bytes += f.size_bytes;
      buckets.av.count++;
    } else if (f.item_type === "code" || STORAGE_CODE_EXTS.has(ext)) {
      buckets.code.bytes += f.size_bytes;
      buckets.code.count++;
    } else if (STORAGE_ARCHIVE_EXTS.has(ext)) {
      buckets.archives.bytes += f.size_bytes;
      buckets.archives.count++;
    } else {
      buckets.other.bytes += f.size_bytes;
      buckets.other.count++;
    }

    if (f.checksum_sha256 && f.size_bytes > 0) {
      const grp = byChecksum.get(f.checksum_sha256) ?? [];
      grp.push(f);
      byChecksum.set(f.checksum_sha256, grp);
    }
  }

  const duplicateGroups: DuplicateGroup[] = [];
  for (const [checksum, grp] of byChecksum.entries()) {
    if (grp.length > 1) {
      duplicateGroups.push({
        checksum,
        fileSize: grp[0].size_bytes,
        reclaimableBytes: grp[0].size_bytes * (grp.length - 1),
        items: grp,
      });
    }
  }
  duplicateGroups.sort((a, b) => b.reclaimableBytes - a.reclaimableBytes);

  return {
    summary,
    categories: Object.values(buckets),
    largestItems: files.slice(0, 15),
    duplicateGroups,
    vaultProtectedItems: files.filter((f) => Boolean(f.mirror_url || f.mirror_path)),
  };
}

export async function collectBatchDownloadManifest(
  itemIds: string[],
  actor: DriveActor
): Promise<Array<{ id: string; relativePath: string; url: string; sizeBytes: number }>> {
  const db = getServiceDb();
  const entries: Array<{ id: string; relativePath: string; url: string; sizeBytes: number }> = [];

  async function walkItem(id: string, prefix: string) {
    const access = await resolveItemAccess(id, actor);
    if (!access) return;
    const { item } = access;
    if (item.item_type === "folder") {
      const nextPrefix = prefix ? `${prefix}/${item.name}` : item.name;
      const { data: children } = await db
        .from("drive_items")
        .select("id")
        .eq("parent_id", item.id)
        .is("trashed_at", null)
        .eq("upload_status", "ready");
      for (const ch of children ?? []) {
        await walkItem(ch.id, nextPrefix);
      }
      return;
    }

    if (item.storage_bucket && item.storage_path) {
      const url = await createSignedPreviewUrl(item.storage_bucket, item.storage_path, 1800);
      if (url) {
        entries.push({
          id: item.id,
          relativePath: prefix ? `${prefix}/${item.name}` : item.name,
          url,
          sizeBytes: item.size_bytes,
        });
      }
    }
  }

  for (const id of itemIds) {
    await walkItem(id, "");
  }
  return entries;
}
