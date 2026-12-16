import { getServiceDb } from "./supabase";
import type { BreadcrumbNode, DriveActor, DriveItem, PermissionRole } from "./types";

const ROLE_WEIGHT: Record<PermissionRole | "none", number> = {
  owner: 4,
  editor: 3,
  commenter: 2,
  viewer: 1,
  none: 0,
};

export function hasRole(actual: PermissionRole | null, required: PermissionRole): boolean {
  if (!actual) return false;
  return ROLE_WEIGHT[actual] >= ROLE_WEIGHT[required];
}

export async function resolveItemAccess(
  itemId: string,
  actor: DriveActor,
  options?: { includeMeta?: boolean }
): Promise<{ item: DriveItem; role: PermissionRole } | null> {
  const db = getServiceDb();
  const includeMeta = options?.includeMeta !== false;

  const { data: rawItem } = await db
    .from("drive_items")
    .select("*")
    .eq("id", itemId)
    .maybeSingle();

  if (!rawItem) return null;

  const isOwner =
    rawItem.owner_id === actor.id || (Boolean(rawItem.is_demo) && actor.isDemo);

  let bestRole: PermissionRole | null = isOwner ? "owner" : null;

  if (!bestRole) {
    // Walk up the folder hierarchy (up to 25 levels) to resolve direct or inherited folder permissions
    const visited = new Set<string>();
    let cursorId: string | null = rawItem.id;
    let depth = 0;

    while (cursorId && depth < 25 && !visited.has(cursorId)) {
      visited.add(cursorId);
      const { data: permRows } = await db
        .from("item_permissions")
        .select("role")
        .eq("item_id", cursorId)
        .or(`grantee_user_id.eq.${actor.id},grantee_email.eq.${actor.email.toLowerCase()}`);

      for (const p of permRows ?? []) {
        const candidate = p.role as PermissionRole;
        if (!bestRole || ROLE_WEIGHT[candidate] > ROLE_WEIGHT[bestRole]) {
          bestRole = candidate;
        }
      }

      if (bestRole === "editor") break;

      if (cursorId === rawItem.id) {
        cursorId = rawItem.parent_id;
      } else {
        const { data: parentRow } = await db
          .from("drive_items")
          .select("parent_id, owner_id, is_demo")
          .eq("id", cursorId)
          .maybeSingle();
        if (!parentRow) break;
        if (parentRow.owner_id === actor.id || (Boolean(parentRow.is_demo) && actor.isDemo)) {
          bestRole = "owner";
          break;
        }
        cursorId = parentRow.parent_id;
      }
      depth++;
    }
  }

  if (!bestRole) return null;

  let starred = false;
  let ownerRow:
    | { username?: string; display_name?: string; email?: string; avatar_color?: string }
    | null = null;

  if (includeMeta) {
    const [starRes, ownerRes] = await Promise.all([
      db
        .from("item_stars")
        .select("item_id")
        .eq("user_id", actor.id)
        .eq("item_id", rawItem.id)
        .maybeSingle(),
      db
        .from("users")
        .select("username, display_name, email, avatar_color")
        .eq("user_id", rawItem.owner_id)
        .maybeSingle(),
    ]);
    starred = Boolean(starRes.data);
    ownerRow = ownerRes.data;
  }

  const enriched: DriveItem = {
    ...rawItem,
    size_bytes: Number(rawItem.size_bytes ?? 0),
    tags: Array.isArray(rawItem.tags) ? rawItem.tags : [],
    metadata: (rawItem.metadata as Record<string, unknown>) ?? {},
    starred,
    role: bestRole,
    owner_name: ownerRow?.display_name || ownerRow?.username || actor.displayName || "VaultShard User",
    owner_email: ownerRow?.email || "",
    owner_color: ownerRow?.avatar_color || "#1a73e8",
  };

  return { item: enriched, role: bestRole };
}

export function buildBreadcrumbsFromFolderMap(
  folderId: string | null,
  folderMap: Map<string, { id: string; name: string; parent_id: string | null }>,
  rootLabel = "My Drive"
): BreadcrumbNode[] | null {
  if (!folderId) return [{ id: null, name: rootLabel }];
  const trail: BreadcrumbNode[] = [];
  const visited = new Set<string>();
  let cursor: string | null = folderId;
  let depth = 0;

  while (cursor && depth < 20 && !visited.has(cursor)) {
    const node = folderMap.get(cursor);
    if (!node) return null;
    visited.add(cursor);
    trail.unshift({ id: node.id, name: node.name });
    cursor = node.parent_id;
    depth++;
  }

  trail.unshift({ id: null, name: rootLabel });
  return trail;
}

export async function getBreadcrumbs(
  folderId: string | null,
  actor: DriveActor,
  rootLabel = "My Drive"
): Promise<BreadcrumbNode[]> {
  if (!folderId) return [{ id: null, name: rootLabel }];

  const trail: BreadcrumbNode[] = [];
  const db = getServiceDb();
  const visited = new Set<string>();
  let cursor: string | null = folderId;
  let depth = 0;
  let topParentId: string | null = null;

  // Lightweight ancestor chain lookup without per-hop star/owner queries
  while (cursor && depth < 20 && !visited.has(cursor)) {
    visited.add(cursor);
    const res = await db
      .from("drive_items")
      .select("id, name, parent_id, owner_id, is_demo, trashed_at")
      .eq("id", cursor)
      .maybeSingle();
    const row = res.data as
      | { id: string; name: string; parent_id: string | null; owner_id: string; is_demo: boolean; trashed_at: string | null }
      | null;
    if (!row || row.trashed_at) break;

    const isOwner = row.owner_id === actor.id || (Boolean(row.is_demo) && actor.isDemo);
    if (!isOwner) {
      const access = await resolveItemAccess(row.id, actor, { includeMeta: false });
      if (!access) break;
    }

    trail.unshift({ id: row.id, name: row.name });
    topParentId = row.parent_id;
    cursor = row.parent_id;
    depth++;
  }

  if (trail.length === 0 || topParentId === null) {
    trail.unshift({ id: null, name: rootLabel });
  } else {
    trail.unshift({ id: null, name: "Shared" });
  }

  return trail;
}

export async function isDescendantOrSelf(
  candidateParentId: string | null,
  itemId: string
): Promise<boolean> {
  if (!candidateParentId) return false;
  if (candidateParentId === itemId) return true;
  const db = getServiceDb();
  const visited = new Set<string>();
  let cursor: string | null = candidateParentId;
  let depth = 0;

  while (cursor && depth < 30 && !visited.has(cursor)) {
    if (cursor === itemId) return true;
    visited.add(cursor);
    const res = await db
      .from("drive_items")
      .select("parent_id")
      .eq("id", cursor)
      .maybeSingle();
    const row = res.data as { parent_id: string | null } | null;
    cursor = row?.parent_id ?? null;
    depth++;
  }
  return false;
}

export async function collectSubtreeIds(rootIds: string[]): Promise<string[]> {
  const db = getServiceDb();
  const collected = new Set<string>(rootIds);
  let frontier = [...rootIds];
  let depth = 0;

  while (frontier.length > 0 && depth < 25) {
    const { data: children } = await db
      .from("drive_items")
      .select("id")
      .in("parent_id", frontier);

    const nextFrontier: string[] = [];
    for (const row of children ?? []) {
      if (!collected.has(row.id)) {
        collected.add(row.id);
        nextFrontier.push(row.id);
      }
    }
    frontier = nextFrontier;
    depth++;
  }
  return Array.from(collected);
}

export async function recordActivity(params: {
  itemId?: string | null;
  actor: DriveActor;
  action: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  const db = getServiceDb();
  await db.from("activity_logs").insert({
    item_id: params.itemId ?? null,
    actor_id: params.actor.id,
    actor_name: params.actor.displayName || params.actor.username,
    action: params.action,
    details: params.details ?? {},
  });
}
