import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { getStorageAnalytics } from "@/lib/drive-service";
import { ensureDriveSeeded } from "@/lib/seed";
import { getActiveActor } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureDriveSeeded();
    const actor = await getActiveActor();
    const analytics = await getStorageAnalytics(actor);
    return NextResponse.json(analytics);
  } catch (err) {
    return apiError(err, "Failed to compute storage analytics.");
  }
}
