import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { initDirectUpload } from "@/lib/drive-service";
import { getActiveActor } from "@/lib/supabase";

export async function POST(req: Request) {
  try {
    const actor = await getActiveActor();
    const body = (await req.json()) as {
      filename: string;
      mimeType?: string;
      sizeBytes: number;
      parentId?: string | null;
      existingItemId?: string | null;
      checksumSha256?: string | null;
    };

    if (!body.filename?.trim()) {
      return NextResponse.json({ error: "Filename is required." }, { status: 400 });
    }

    const target = await initDirectUpload({
      actor,
      filename: body.filename,
      mimeType: body.mimeType || "application/octet-stream",
      sizeBytes: Number(body.sizeBytes ?? 0),
      parentId: body.parentId ?? null,
      existingItemId: body.existingItemId ?? null,
      checksumSha256: body.checksumSha256 ?? null,
    });

    return NextResponse.json(target);
  } catch (err) {
    return apiError(err, "Failed to initialize upload.");
  }
}
