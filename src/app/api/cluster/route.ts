import { NextResponse } from "next/server";
import { getClusterSnapshot } from "@/lib/orchestrator";
import { ensureSeededCluster } from "@/lib/seed";
import { getActiveActor } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSeededCluster();
    const actor = await getActiveActor();
    const snapshot = await getClusterSnapshot(actor);
    return NextResponse.json(snapshot);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load cluster state.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
