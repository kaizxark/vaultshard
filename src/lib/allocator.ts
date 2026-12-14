import type { NodeScoreBreakdown, StorageNode } from "./types";

const WEIGHT_FREE_CAPACITY = 0.35;
const WEIGHT_UTILIZATION_HEADROOM = 0.25;
const WEIGHT_HEALTH_LATENCY = 0.20;
const WEIGHT_ANTI_AFFINITY = 0.20;

export function scoreStorageNodes(
  nodes: StorageNode[],
  options?: {
    excludeNodeIds?: Set<string>;
    fileChunkCountByNode?: Map<string, number>;
    totalFileChunks?: number;
    incomingChunkSize?: number;
  }
): NodeScoreBreakdown[] {
  const exclude = options?.excludeNodeIds ?? new Set<string>();
  const loadMap = options?.fileChunkCountByNode ?? new Map<string, number>();
  const totalChunks = Math.max(1, options?.totalFileChunks ?? 1);
  const incomingSize = options?.incomingChunkSize ?? 0;

  const scored = nodes.map((node): NodeScoreBreakdown => {
    const cap = Math.max(1, Number(node.capacity_bytes));
    const used = Math.max(0, Number(node.used_storage));
    const freeBytes = Math.max(0, cap - used);
    const hasSpace = freeBytes >= incomingSize;
    const isHealthy = node.status === "healthy";
    const alreadyHoldsChunk = exclude.has(node.node_id);

    const freeRatioScore = Math.min(1, freeBytes / cap);
    const headroomScore = Math.max(0, 1 - Math.min(1, used / cap));
    const healthLatencyScore = isHealthy
      ? Math.max(0.15, 1 - Math.min(Number(node.latency_ms), 1000) / 1000)
      : node.status === "degraded"
        ? 0.25
        : 0;

    const existingOnNode = loadMap.get(node.node_id) ?? 0;
    const antiAffinityScore = alreadyHoldsChunk
      ? 0
      : Math.max(0.1, 1 - existingOnNode / Math.max(2, totalChunks));

    const eligible = isHealthy && hasSpace && !alreadyHoldsChunk;

    const totalScore =
      isHealthy && hasSpace
        ? Number(
            (
              WEIGHT_FREE_CAPACITY * freeRatioScore +
              WEIGHT_UTILIZATION_HEADROOM * headroomScore +
              WEIGHT_HEALTH_LATENCY * healthLatencyScore +
              WEIGHT_ANTI_AFFINITY * antiAffinityScore
            ).toFixed(4)
          )
        : 0;

    let reason: string | undefined;
    if (!isHealthy) reason = `Node ${node.status}`;
    else if (!hasSpace) reason = "Capacity exceeded";
    else if (alreadyHoldsChunk) reason = "Already holds replica of chunk";

    return {
      node_id: node.node_id,
      node_name: node.node_name,
      status: node.status,
      free_ratio_score: Number(freeRatioScore.toFixed(4)),
      headroom_score: Number(headroomScore.toFixed(4)),
      health_latency_score: Number(healthLatencyScore.toFixed(4)),
      anti_affinity_score: Number(antiAffinityScore.toFixed(4)),
      total_score: totalScore,
      eligible,
      reason,
    };
  });

  return scored.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    if (b.total_score !== a.total_score) return b.total_score - a.total_score;
    return a.node_id.localeCompare(b.node_id);
  });
}

export function selectTargetNodes(
  nodes: StorageNode[],
  replicationFactor: number,
  options?: {
    excludeNodeIds?: Set<string>;
    fileChunkCountByNode?: Map<string, number>;
    totalFileChunks?: number;
    incomingChunkSize?: number;
  }
): { selected: StorageNode[]; breakdown: NodeScoreBreakdown[] } {
  const breakdown = scoreStorageNodes(nodes, options);
  const nodeMap = new Map(nodes.map((n) => [n.node_id, n]));
  const selected = breakdown
    .filter((b) => b.eligible)
    .slice(0, replicationFactor)
    .map((b) => nodeMap.get(b.node_id)!)
    .filter(Boolean);

  return { selected, breakdown };
}
