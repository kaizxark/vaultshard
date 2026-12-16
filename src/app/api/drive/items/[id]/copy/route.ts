import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { copyDriveItem } from "@/lib/drive-service";
import { getActiveActor } from "@/lib/supabase";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const actor = await getActiveActor();
    const body = (await req.json().catch(() => ({}))) as { parentId?: string | null };
    const copied = await copyDriveItem(id, actor, body.parentId);
    return NextResponse.json({ item: copied }, { status: 201 });
  } catch (err) {
    return apiError(err, "Failed to copy item.");
  }
}
