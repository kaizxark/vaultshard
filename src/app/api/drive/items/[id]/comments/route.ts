import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { hasRole, recordActivity, resolveItemAccess } from "@/lib/permissions";
import { getActiveActor, getServiceDb } from "@/lib/supabase";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const actor = await getActiveActor();
    const access = await resolveItemAccess(id, actor);
    if (!access || !hasRole(access.role, "commenter")) {
      return NextResponse.json({ error: "Comment permission required." }, { status: 403 });
    }

    const body = (await req.json()) as { body: string };
    const text = (body.body || "").trim();
    if (!text) {
      return NextResponse.json({ error: "Comment cannot be empty." }, { status: 400 });
    }

    const db = getServiceDb();
    const { data: comment, error } = await db
      .from("item_comments")
      .insert({
        item_id: id,
        author_id: actor.id,
        author_name: actor.displayName || actor.username,
        author_email: actor.email,
        body: text.slice(0, 2000),
      })
      .select("*")
      .single();

    if (error || !comment) {
      throw new Error(error?.message || "Failed to add comment.");
    }

    await recordActivity({
      itemId: id,
      actor,
      action: "commented",
      details: { snippet: text.slice(0, 80) },
    });

    return NextResponse.json({ comment }, { status: 201 });
  } catch (err) {
    return apiError(err, "Failed to post comment.");
  }
}
