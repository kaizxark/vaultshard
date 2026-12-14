"use client";

import React, { useState } from "react";
import { HardDrive, Power, PowerOff, Server } from "lucide-react";
import type { NodeScoreBreakdown, StorageNode } from "@/lib/types";
import { formatBytes, formatRelativeTime } from "@/lib/format";
import { StatusBadge } from "./StatusBadge";

interface TopologyMapProps {
  nodes: StorageNode[];
  scoreBoard: NodeScoreBreakdown[];
  onToggleNode: (nodeId: string, nextStatus: "offline" | "healthy") => Promise<void>;
}

export function TopologyMap({
  nodes,
  scoreBoard,
  onToggleNode,
}: TopologyMapProps) {
  const [selectedId, setSelectedId] = useState<string>(nodes[0]?.node_id ?? "node-iad1");
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const selectedNode = nodes.find((n) => n.node_id === selectedId) ?? nodes[0];
  const scoreMap = new Map(scoreBoard.map((s) => [s.node_id, s]));

  async function handleToggle(node: StorageNode) {
    const next = node.status === "healthy" ? "offline" : "healthy";
    setTogglingId(node.node_id);
    try {
      await onToggleNode(node.node_id, next);
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
      <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
            Distributed Storage Topology
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
            Orchestrator routes SHA-256 chunks across four independent regional storage pools.
          </p>
        </div>
        <span className="text-xs text-[var(--ink-muted)]">
          Select a node slot to inspect weights or simulate outage
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-[var(--border-hairline)]">
        {/* Hairline Rack Bus + 4 Node Slots */}
        <div className="xl:col-span-8 flex flex-col">
          <div className="px-4 py-3 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--accent)]">
                <Server className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <div>
                <div className="text-xs font-semibold text-[var(--ink-primary)]">
                  VaultShard Storage Orchestrator
                </div>
                <div className="text-[11.5px] font-mono text-[var(--ink-secondary)]">
                  0.35 Free + 0.25 Headroom + 0.20 Latency + 0.20 Anti-Affinity
                </div>
              </div>
            </div>
            <div className="text-xs font-mono text-[var(--ink-secondary)] tabular-nums">
              {nodes.filter((n) => n.status === "healthy").length}/{nodes.length} Active Paths
            </div>
          </div>

          {/* Authored 2-Column Rack Trunk Interconnect aligned to the 2x2 grid */}
          <div className="px-4 pt-1 pb-0 bg-[var(--bg-surface)]">
            <svg
              viewBox="0 0 640 24"
              className="w-full h-6 hidden sm:block"
              aria-hidden="true"
            >
              <line x1="320" y1="0" x2="320" y2="10" stroke="#1D4ED8" strokeWidth="1.5" />
              <line x1="160" y1="10" x2="480" y2="10" stroke="#CBD5E1" strokeWidth="1.5" />
              {[
                { x: 160, healthy: (nodes[0]?.status ?? "healthy") === "healthy" && (nodes[2]?.status ?? "healthy") === "healthy" },
                { x: 480, healthy: (nodes[1]?.status ?? "healthy") === "healthy" && (nodes[3]?.status ?? "healthy") === "healthy" },
              ].map((col, idx) => (
                <g key={idx}>
                  <line
                    x1={col.x}
                    y1="10"
                    x2={col.x}
                    y2="24"
                    stroke={col.healthy ? "#0F766E" : "#B91C1C"}
                    strokeWidth="1.5"
                    strokeDasharray={col.healthy ? undefined : "3 3"}
                  />
                  <circle
                    cx={col.x}
                    cy="10"
                    r="3"
                    fill={col.healthy ? "#1D4ED8" : "#B91C1C"}
                  />
                </g>
              ))}
            </svg>
          </div>

          {/* Flat 2x2 Hairline Ledger Grid (no nested card borders) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-px bg-[var(--border-hairline)] border-t border-[var(--border-hairline)] flex-1">
            {nodes.map((node) => {
              const score = scoreMap.get(node.node_id);
              const pct =
                node.capacity_bytes > 0
                  ? Math.min(100, (node.used_storage / node.capacity_bytes) * 100)
                  : 0;
              const isSelected = selectedNode?.node_id === node.node_id;
              const isHealthy = node.status === "healthy";

              return (
                <div
                  key={node.node_id}
                  onClick={() => setSelectedId(node.node_id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedId(node.node_id);
                    }
                  }}
                  className={`p-3.5 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-[var(--accent-soft)]/55 ring-1 ring-inset ring-[var(--accent)]"
                      : "bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <HardDrive
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isHealthy ? "text-[var(--accent)]" : "text-[var(--crit)]"
                          }`}
                          strokeWidth={1.75}
                        />
                        <span className="font-mono text-xs font-semibold text-[var(--ink-primary)] truncate">
                          {node.node_id}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--ink-secondary)] truncate mt-0.5">
                        {node.node_name}
                      </div>
                    </div>
                    <StatusBadge status={node.status} />
                  </div>

                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11.5px] font-mono text-[var(--ink-secondary)] tabular-nums">
                      <span>{formatBytes(node.used_storage)} used</span>
                      <span>{formatBytes(node.capacity_bytes)} cap</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--bg-rail)] overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          isHealthy ? "bg-[var(--accent)]" : "bg-[var(--crit)]"
                        }`}
                        style={{ width: `${Math.max(pct > 0 ? 4 : 0, pct)}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between text-[11px] font-mono text-[var(--ink-muted)] tabular-nums">
                    <span>{node.region}</span>
                    <span>
                      Score {score ? score.total_score.toFixed(3) : Number(node.weight_score).toFixed(3)} · {node.latency_ms}ms
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Selected Node Inspector */}
        <div className="xl:col-span-4 p-4 flex flex-col justify-between gap-4 bg-[var(--bg-subtle)]/55">
          {selectedNode ? (
            <>
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-sm font-semibold text-[var(--ink-primary)]">
                      {selectedNode.node_id}
                    </div>
                    <div className="text-xs text-[var(--ink-secondary)]">
                      {selectedNode.node_name}
                    </div>
                  </div>
                  <StatusBadge status={selectedNode.status} />
                </div>

                <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 text-xs border-y border-[var(--border-hairline)] py-3">
                  <div>
                    <dt className="text-[var(--ink-muted)]">Driver</dt>
                    <dd className="font-mono text-[var(--ink-primary)] mt-0.5">
                      {selectedNode.storage_driver}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--ink-muted)]">Store / Bucket</dt>
                    <dd className="font-mono text-[var(--ink-primary)] mt-0.5 truncate">
                      {selectedNode.bucket_or_store}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--ink-muted)]">Latency</dt>
                    <dd className="font-mono text-[var(--ink-primary)] mt-0.5 tabular-nums">
                      {selectedNode.latency_ms} ms
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--ink-muted)]">Last Heartbeat</dt>
                    <dd className="font-mono text-[var(--ink-primary)] mt-0.5">
                      {formatRelativeTime(selectedNode.last_heartbeat)}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-[var(--ink-muted)]">Endpoint URI</dt>
                    <dd className="font-mono text-[11px] text-[var(--ink-secondary)] mt-0.5 break-all">
                      {selectedNode.node_address}
                    </dd>
                  </div>
                </dl>

                {scoreMap.get(selectedNode.node_id) && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--ink-primary)]">
                        Allocation Score Breakdown
                      </span>
                      <span className="font-mono font-semibold text-[var(--accent)] tabular-nums">
                        Total {scoreMap.get(selectedNode.node_id)!.total_score.toFixed(3)}
                      </span>
                    </div>
                    <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)] text-[11.5px] font-mono tabular-nums">
                      <div className="px-2.5 py-1.5 flex justify-between">
                        <span className="text-[var(--ink-muted)]">Free Capacity (35%)</span>
                        <span>{scoreMap.get(selectedNode.node_id)!.free_ratio_score.toFixed(3)}</span>
                      </div>
                      <div className="px-2.5 py-1.5 flex justify-between">
                        <span className="text-[var(--ink-muted)]">Headroom (25%)</span>
                        <span>{scoreMap.get(selectedNode.node_id)!.headroom_score.toFixed(3)}</span>
                      </div>
                      <div className="px-2.5 py-1.5 flex justify-between">
                        <span className="text-[var(--ink-muted)]">Health &amp; Latency (20%)</span>
                        <span>{scoreMap.get(selectedNode.node_id)!.health_latency_score.toFixed(3)}</span>
                      </div>
                      <div className="px-2.5 py-1.5 flex justify-between">
                        <span className="text-[var(--ink-muted)]">Anti-Affinity (20%)</span>
                        <span>{scoreMap.get(selectedNode.node_id)!.anti_affinity_score.toFixed(3)}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={togglingId === selectedNode.node_id}
                onClick={() => handleToggle(selectedNode)}
                className={`w-full inline-flex items-center justify-center gap-2 rounded px-3 py-2 text-xs font-medium transition-colors disabled:opacity-60 ${
                  selectedNode.status === "healthy"
                    ? "border border-[var(--crit-border)] bg-[var(--crit-bg)] text-[var(--crit)] hover:bg-red-100"
                    : "border border-[var(--ok-border)] bg-[var(--ok-bg)] text-[var(--ok)] hover:bg-teal-100"
                }`}
              >
                {selectedNode.status === "healthy" ? (
                  <>
                    <PowerOff className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>
                      {togglingId === selectedNode.node_id
                        ? "Shutting down node…"
                        : "Simulate Node Failure (Offline)"}
                    </span>
                  </>
                ) : (
                  <>
                    <Power className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>
                      {togglingId === selectedNode.node_id
                        ? "Restoring node…"
                        : "Bring Node Back Online"}
                    </span>
                  </>
                )}
              </button>
            </>
          ) : (
            <div className="text-xs text-[var(--ink-muted)]">Select a storage node.</div>
          )}
        </div>
      </div>
    </section>
  );
}
