import { NextResponse } from "next/server";
import { getClusterSnapshot } from "@/lib/orchestrator";
import { getActiveActor } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await getActiveActor();
    const snap = await getClusterSnapshot(actor);

    const lines: string[] = [
      "# HELP vaultshard_node_up Whether a storage node is healthy (1) or offline/degraded (0).",
      "# TYPE vaultshard_node_up gauge",
      ...snap.nodes.map(
        (n) =>
          `vaultshard_node_up{node_id="${n.node_id}",region="${n.region}",driver="${n.storage_driver}"} ${n.status === "healthy" ? 1 : 0}`
      ),
      "# HELP vaultshard_node_used_bytes Physical storage bytes stored on node.",
      "# TYPE vaultshard_node_used_bytes gauge",
      ...snap.nodes.map(
        (n) => `vaultshard_node_used_bytes{node_id="${n.node_id}"} ${n.used_storage}`
      ),
      "# HELP vaultshard_node_latency_ms Measured heartbeat latency in milliseconds.",
      "# TYPE vaultshard_node_latency_ms gauge",
      ...snap.nodes.map(
        (n) => `vaultshard_node_latency_ms{node_id="${n.node_id}"} ${n.latency_ms}`
      ),
      "# HELP vaultshard_node_weight_score Intelligent weighted allocation score.",
      "# TYPE vaultshard_node_weight_score gauge",
      ...snap.nodes.map(
        (n) => `vaultshard_node_weight_score{node_id="${n.node_id}"} ${n.weight_score}`
      ),
      "# HELP vaultshard_files_total Total tracked files in cluster.",
      "# TYPE vaultshard_files_total gauge",
      `vaultshard_files_total ${snap.summary.totalFiles}`,
      "# HELP vaultshard_chunks_total Total distributed chunks.",
      "# TYPE vaultshard_chunks_total gauge",
      `vaultshard_chunks_total ${snap.summary.totalChunks}`,
      "# HELP vaultshard_replicas_active Active healthy replicas.",
      "# TYPE vaultshard_replicas_active gauge",
      `vaultshard_replicas_active ${snap.summary.totalActiveReplicas}`,
      "# HELP vaultshard_replicas_corrupted Detected corrupted replicas.",
      "# TYPE vaultshard_replicas_corrupted gauge",
      `vaultshard_replicas_corrupted ${snap.summary.totalCorruptedReplicas}`,
      "# HELP vaultshard_avg_retrieval_ms Average file reconstruction latency (ms).",
      "# TYPE vaultshard_avg_retrieval_ms gauge",
      `vaultshard_avg_retrieval_ms ${snap.summary.avgRetrievalMs}`,
    ];

    return new NextResponse(lines.join("\n") + "\n", {
      headers: {
        "Content-Type": "text/plain; version=0.0.4; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Metrics error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
