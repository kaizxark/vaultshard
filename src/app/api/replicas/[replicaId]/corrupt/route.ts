import { NextResponse } from "next/server";
import { injectBitRot } from "@/lib/orchestrator";

export async function POST(
  _req: Request,
  context: { params: Promise<{ replicaId: string }> }
) {
  try {
    const { replicaId } = await context.params;
    const res = await injectBitRot(replicaId);
    return NextResponse.json(res);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Bit-rot injection failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
