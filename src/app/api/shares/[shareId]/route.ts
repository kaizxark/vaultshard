import { NextResponse } from "next/server";
import { logSystemEvent } from "@/lib/orchestrator";
import { getActiveActor, getServiceDb } from "@/lib/supabase";

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ shareId: string }> }
) {
  try {
    const { shareId } = await context.params;
    const actor = await getActiveActor();
    const db = getServiceDb();

    const { data: share } = await db
      .from("share_links")
      .select("share_id, file_id, created_by")
      .eq("share_id", shareId)
      .single();
    if (!share) return NextResponse.json({ error: "Share link not found." }, { status: 404 });

    const { data: file } = await db
      .from("files")
      .select("filename, owner_id, is_public_demo")
      .eq("file_id", share.file_id)
      .single();

    if (file && !file.is_public_demo && file.owner_id !== actor.id) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 403 });
    }

    await db
      .from("share_links")
      .update({ revoked: true })
      .eq("share_id", shareId);

    await logSystemEvent({
      eventType: "SHARE",
      severity: "warning",
      fileId: share.file_id,
      message: `Revoked share token for ${file?.filename ?? share.file_id}.`,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to revoke share link.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
