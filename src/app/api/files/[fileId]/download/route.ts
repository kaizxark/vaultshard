import { NextResponse } from "next/server";
import { reconstructFileVersion } from "@/lib/orchestrator";
import { getActiveActor, getServiceDb } from "@/lib/supabase";

export async function GET(
  req: Request,
  context: { params: Promise<{ fileId: string }> }
) {
  try {
    const { fileId } = await context.params;
    const actor = await getActiveActor();
    const db = getServiceDb();

    const { data: fileRow } = await db
      .from("files")
      .select("owner_id, is_public_demo")
      .eq("file_id", fileId)
      .single();

    if (!fileRow) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }
    if (!fileRow.is_public_demo && fileRow.owner_id !== actor.id) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 403 });
    }

    const url = new URL(req.url);
    const verParam = url.searchParams.get("version");
    const versionNumber = verParam ? Number(verParam) : undefined;

    const result = await reconstructFileVersion({
      fileId,
      versionNumber,
      recordTelemetry: true,
    });

    return new NextResponse(new Uint8Array(result.bytes), {
      headers: {
        "Content-Type": result.file.mime_type || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(result.file.filename)}"`,
        "X-VaultShard-SHA256": result.version.file_checksum,
        "X-VaultShard-Version": String(result.version.version_number),
        "X-VaultShard-Retrieval-Ms": String(result.durationMs),
        "X-VaultShard-Healed-Count": String(result.healedCount),
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Download failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
