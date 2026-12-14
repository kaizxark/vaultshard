import { NextResponse } from "next/server";
import { finalizeUpload } from "@/lib/orchestrator";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      fileId: string;
      versionId: string;
      durationMs: number;
    };

    if (!body.fileId || !body.versionId) {
      return NextResponse.json({ error: "Missing fileId or versionId." }, { status: 400 });
    }

    const result = await finalizeUpload({
      fileId: body.fileId,
      versionId: body.versionId,
      durationMs: Number(body.durationMs || 50),
    });

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to finalize upload.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
