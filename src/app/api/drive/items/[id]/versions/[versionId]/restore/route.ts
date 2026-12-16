import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { restoreItemVersion } from "@/lib/drive-service";
import { getActiveActor } from "@/lib/supabase";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string; versionId: string }> }
) {
  try {
    const { id, versionId } = await context.params;
    const actor = await getActiveActor();
    const updated = await restoreItemVersion(id, versionId, actor);
    return NextResponse.json({ item: updated });
  } catch (err) {
    return apiError(err, "Failed to restore version.");
  }
}
