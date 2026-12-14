import { NextResponse } from "next/server";
import { rebalanceCluster } from "@/lib/orchestrator";

export const maxDuration = 60;

export async function POST() {
  try {
    const result = await rebalanceCluster();
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Rebalance failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
