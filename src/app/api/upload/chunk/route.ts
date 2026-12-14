import { NextResponse } from "next/server";
import { uploadChunkPart } from "@/lib/orchestrator";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const fileId = String(form.get("fileId") ?? "");
    const versionId = String(form.get("versionId") ?? "");
    const chunkIndex = Number(form.get("chunkIndex"));
    const expectedChecksum = String(form.get("expectedChecksum") ?? "");
    const chunkFile = form.get("chunk");

    if (
      !fileId ||
      !versionId ||
      Number.isNaN(chunkIndex) ||
      !expectedChecksum ||
      !(chunkFile instanceof Blob)
    ) {
      return NextResponse.json(
        { error: "Invalid multipart chunk payload." },
        { status: 400 }
      );
    }

    const bytes = new Uint8Array(await chunkFile.arrayBuffer());
    const result = await uploadChunkPart({
      fileId,
      versionId,
      chunkIndex,
      chunkBytes: bytes,
      expectedChecksum,
    });

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to store chunk.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
