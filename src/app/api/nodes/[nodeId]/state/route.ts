import { NextResponse } from "next/server";
import { simulateNodeState } from "@/lib/orchestrator";

export async function POST(
  req: Request,
  context: { params: Promise<{ nodeId: string }> }
) {
  try {
    const { nodeId } = await context.params;
    const body = (await req.json()) as { status: "offline" | "healthy" };
    if (body.status !== "offline" && body.status !== "healthy") {
      return NextResponse.json({ error: "Invalid target status." }, { status: 400 });
    }

    await simulateNodeState({ nodeId, targetStatus: body.status });
    return NextResponse.json({ ok: true, nodeId, status: body.status });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Node update failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
