import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { completeDirectUpload } from "@/lib/drive-service";
import { getActiveActor } from "@/lib/supabase";

export async function POST(req: Request) {
  try {
    const actor = await getActiveActor();
    const body = (await req.json()) as {
      itemId: string;
      versionNumber: number;
      storagePath: string;
      sizeBytes: number;
      checksumSha256?: string | null;
      note?: string | null;
      vaultProtected?: boolean;
      contentText?: string | null;
    };

    const item = await completeDirectUpload({
      actor,
      itemId: body.itemId,
      versionNumber: Number(body.versionNumber || 1),
      storagePath: body.storagePath,
      sizeBytes: Number(body.sizeBytes ?? 0),
      checksumSha256: body.checksumSha256 ?? null,
      note: body.note ?? null,
      vaultProtected: Boolean(body.vaultProtected),
      contentText: body.contentText ?? null,
    });

    return NextResponse.json({ item });
  } catch (err) {
    return apiError(err, "Failed to finalize upload.");
  }
}
