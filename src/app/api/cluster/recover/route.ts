import { NextResponse } from "next/server";
import { runHealthCheckAndAutoRecover } from "@/lib/orchestrator";

export const maxDuration = 60;

export async function POST() {
  try {
    const result = await runHealthCheckAndAutoRecover();
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Recovery failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
