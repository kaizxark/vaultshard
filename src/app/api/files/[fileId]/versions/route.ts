import { NextResponse } from "next/server";
import { deleteFileVersion, restoreFileVersion } from "@/lib/orchestrator";
import { getActiveActor } from "@/lib/supabase";

export async function POST(
  req: Request,
  context: { params: Promise<{ fileId: string }> }
) {
  try {
    const { fileId } = await context.params;
    const actor = await getActiveActor();
    const body = (await req.json()) as {
      action: "restore" | "delete";
      versionNumber: number;
    };

    if (body.action === "restore") {
      const res = await restoreFileVersion({
        actor,
        fileId,
        versionNumber: Number(body.versionNumber),
      });
      return NextResponse.json(res);
    }

    if (body.action === "delete") {
      await deleteFileVersion({
        actor,
        fileId,
        versionNumber: Number(body.versionNumber),
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Version operation failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
