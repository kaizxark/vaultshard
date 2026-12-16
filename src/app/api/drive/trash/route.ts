import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { deleteItemsPermanently } from "@/lib/drive-service";
import { getActiveActor, getServiceDb } from "@/lib/supabase";

export async function DELETE() {
  try {
    const actor = await getActiveActor();
    const db = getServiceDb();

    const scopeFilter = actor.isDemo
      ? `owner_id.eq.${actor.id},is_demo.eq.true`
      : `owner_id.eq.${actor.id}`;

    const { data: trashed } = await db
      .from("drive_items")
      .select("id, parent_id")
      .or(scopeFilter)
      .not("trashed_at", "is", null);

    const trashedIds = new Set((trashed ?? []).map((r) => r.id));
    // Delete top-level trashed items; children cascade cleanly
    const rootIds = (trashed ?? [])
      .filter((r) => !r.parent_id || !trashedIds.has(r.parent_id))
      .map((r) => r.id);

    if (rootIds.length === 0) {
      return NextResponse.json({ ok: true, deletedCount: 0 });
    }

    const result = await deleteItemsPermanently(rootIds, actor);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return apiError(err, "Failed to empty trash.");
  }
}
