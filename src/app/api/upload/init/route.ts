import { NextResponse } from "next/server";
import { initChunkedUpload } from "@/lib/orchestrator";
import { getActiveActor } from "@/lib/supabase";

export async function POST(req: Request) {
  try {
    const actor = await getActiveActor();
    const body = (await req.json()) as {
      filename: string;
      mimeType?: string;
      fileSize: number;
      fileChecksum: string;
      chunkSizeBytes?: number;
      replicationFactor?: number;
      existingFileId?: string | null;
      versionNotes?: string | null;
      isPublicDemo?: boolean;
    };

    if (!body.filename || !body.fileSize || !body.fileChecksum) {
      return NextResponse.json(
        { error: "Missing required filename, fileSize, or fileChecksum." },
        { status: 400 }
      );
    }

    const res = await initChunkedUpload({
      actor,
      filename: body.filename,
      mimeType: body.mimeType || "application/octet-stream",
      fileSize: Number(body.fileSize),
      fileChecksum: body.fileChecksum,
      chunkSizeBytes: Number(body.chunkSizeBytes || 262144),
      replicationFactor: Number(body.replicationFactor || 2),
      existingFileId: body.existingFileId ?? null,
      versionNotes: body.versionNotes ?? null,
      isPublicDemo: body.isPublicDemo ?? actor.isDemo,
    });

    return NextResponse.json(res);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to initialize upload.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
