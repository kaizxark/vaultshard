import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { hasRole, resolveItemAccess } from "@/lib/permissions";
import { getActiveActor, getServiceDb } from "@/lib/supabase";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ commentId: string }> }
) {
  try {
    const { commentId } = await context.params;
    const actor = await getActiveActor();
    const db = getServiceDb();

    const { data: existing } = await db
      .from("item_comments")
      .select("*")
      .eq("id", commentId)
      .single();

    if (!existing) {
      return NextResponse.json({ error: "Comment not found." }, { status: 404 });
    }

    const access = await resolveItemAccess(existing.item_id, actor);
    if (!access || !hasRole(access.role, "commenter")) {
      return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    }

    const body = (await req.json()) as { resolved: boolean };
    const { data: updated, error } = await db
      .from("item_comments")
      .update({ resolved: Boolean(body.resolved) })
      .eq("id", commentId)
      .select("*")
      .single();

    if (error || !updated) throw new Error(error?.message || "Failed to update comment.");
    return NextResponse.json({ comment: updated });
  } catch (err) {
    return apiError(err, "Failed to update comment.");
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ commentId: string }> }
) {
  try {
    const { commentId } = await context.params;
    const actor = await getActiveActor();
    const db = getServiceDb();

    const { data: existing } = await db
      .from("item_comments")
      .select("*")
      .eq("id", commentId)
      .single();

    if (!existing) {
      return NextResponse.json({ error: "Comment not found." }, { status: 404 });
    }

    const access = await resolveItemAccess(existing.item_id, actor);
    const isAuthor = existing.author_id === actor.id;
    if (!isAuthor && (!access || !hasRole(access.role, "editor"))) {
      return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    }

    await db.from("item_comments").delete().eq("id", commentId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err, "Failed to delete comment.");
  }
}
