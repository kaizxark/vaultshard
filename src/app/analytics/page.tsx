"use client";

import React, { useEffect, useState } from "react";
import { Activity, ExternalLink } from "lucide-react";
import { ShellLayout } from "@/components/ShellLayout";
import { StatusBadge } from "@/components/StatusBadge";
import { formatBytes, formatRelativeTime } from "@/lib/format";
import { useCluster } from "@/lib/use-cluster";

export default function AnalyticsPage() {
  const { snapshot, auditing, refresh, runHealthAudit } = useCluster();
  const [metricsText, setMetricsText] = useState<string>("");

  useEffect(() => {
    fetch("/api/metrics", { cache: "no-store" })
      .then((r) => r.text())
      .then(setMetricsText)
      .catch(() => {});
  }, [snapshot]);

  const nodes = snapshot?.nodes ?? [];
  const maxUsed = Math.max(
    1,
    ...nodes.map((n) => Number(n.used_storage))
  );
  const samples = snapshot?.samples ?? [];
  const maxMs = Math.max(100, ...samples.map((s) => Number(s.duration_ms)));

  return (
    <ShellLayout
      title="Storage Analytics & Weighted Scoring"
      snapshot={snapshot}
      onRefresh={refresh}
      onAudit={async () => {
        await runHealthAudit();
      }}
      auditing={auditing}
    >
      {/* Top Ratio Summary */}
      <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-hairline)]">
        <div className="p-4 space-y-1">
          <div className="text-xs font-medium text-[var(--ink-secondary)]">
            Logical vs Physical Footprint
          </div>
          <div className="text-lg font-semibold font-mono tabular-nums text-[var(--ink-primary)]">
            {formatBytes(snapshot?.summary.logicalBytes ?? 0)} →{" "}
            {formatBytes(snapshot?.summary.physicalBytes ?? 0)}
          </div>
          <div className="text-xs text-[var(--ink-muted)] font-mono">
            Effective redundancy factor {snapshot?.summary.replicationOverheadRatio ?? 0}x
          </div>
        </div>

        <div className="p-4 space-y-1">
          <div className="text-xs font-medium text-[var(--ink-secondary)]">
            Cluster Replication Health
          </div>
          <div className="text-lg font-semibold font-mono tabular-nums text-[var(--ink-primary)] whitespace-nowrap">
            {snapshot?.summary.totalActiveReplicas ?? 0} Active ·{" "}
            {snapshot?.summary.totalOrphanedReplicas ?? 0} Orphaned ·{" "}
            {snapshot?.summary.totalCorruptedReplicas ?? 0} Bad
          </div>
          <div className="text-xs text-[var(--ink-muted)] font-mono">
            SHA-256 verification rate {snapshot?.summary.integrityRatePct ?? 100}%
          </div>
        </div>

        <div className="p-4 space-y-1">
          <div className="text-xs font-medium text-[var(--ink-secondary)]">
            Measured I/O Performance
          </div>
          <div className="text-lg font-semibold font-mono tabular-nums text-[var(--ink-primary)]">
            {snapshot?.summary.avgRetrievalMs ?? 0} ms avg ·{" "}
            {snapshot?.summary.avgThroughputKbps ?? 0} KB/s
          </div>
          <div className="text-xs text-[var(--ink-muted)] font-mono">
            Across {samples.length} recorded cluster transfer(s)
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Per-Node Storage Distribution */}
        <section className="lg:col-span-6 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
              Storage Distribution Across Nodes
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
              Relative physical chunk allocation across all four regional pools.
            </p>
          </div>

          <div className="space-y-3">
            {nodes.map((node) => {
              const relPct = Math.min(
                100,
                (Number(node.used_storage) / maxUsed) * 100
              );
              const capPct =
                node.capacity_bytes > 0
                  ? ((node.used_storage / node.capacity_bytes) * 100).toFixed(3)
                  : "0.000";

              return (
                <div key={node.node_id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-[var(--ink-primary)]">
                        {node.node_id}
                      </span>
                      <StatusBadge status={node.status} />
                    </div>
                    <span className="font-mono text-[11.5px] text-[var(--ink-secondary)] tabular-nums">
                      {formatBytes(node.used_storage)} ({capPct}% of{" "}
                      {formatBytes(node.capacity_bytes)})
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded bg-[var(--bg-rail)] overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        node.status === "healthy"
                          ? "bg-[var(--accent)]"
                          : "bg-[var(--crit)]"
                      }`}
                      style={{
                        width: `${Math.max(node.used_storage > 0 ? 4 : 0, relPct)}%`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Measured Transfer Latency & Throughput Chart */}
        <section className="lg:col-span-6 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
              Transfer Latency &amp; Throughput Telemetry
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
              Actual observed upload, reconstruction download, and recovery execution times.
            </p>
          </div>

          {samples.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--ink-muted)]">
              Upload or download files to collect real latency telemetry samples.
            </div>
          ) : (
            <div className="space-y-3">
              {/* Hairline SVG Bar Plot */}
              <svg
                viewBox="0 0 560 150"
                className="w-full h-36 border border-[var(--border-hairline)] rounded bg-[var(--bg-subtle)]"
                role="img"
                aria-label="Observed operation latency bar chart"
              >
                <line x1="16" y1="126" x2="544" y2="126" stroke="#CBD5E1" strokeWidth="1" />
                {samples
                  .slice(0, 14)
                  .reverse()
                  .map((s, idx, arr) => {
                    const slotW = 528 / Math.max(1, arr.length);
                    const barW = Math.min(24, slotW * 0.62);
                    const h = Math.max(6, (Number(s.duration_ms) / maxMs) * 96);
                    const x = 16 + idx * slotW + (slotW - barW) / 2;
                    const y = 126 - h;
                    const fill =
                      s.operation === "upload"
                        ? "#1D4ED8"
                        : s.operation === "download"
                          ? "#0F766E"
                          : "#B45309";
                    return (
                      <g key={s.sample_id}>
                        <rect x={x} y={y} width={barW} height={h} rx="2" fill={fill} />
                        <text
                          x={x + barW / 2}
                          y={y - 4}
                          textAnchor="middle"
                          fontSize="9"
                          fill="#475569"
                          fontFamily="monospace"
                        >
                          {s.duration_ms}ms
                        </text>
                      </g>
                    );
                  })}
              </svg>

              <div className="flex items-center gap-4 text-[11px] font-mono text-[var(--ink-secondary)]">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-xs bg-[#1D4ED8]" /> Upload
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-xs bg-[#0F766E]" /> Download
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-xs bg-[#B45309]" /> Recovery
                </span>
              </div>

              <div className="max-h-36 overflow-y-auto divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded text-xs">
                {samples.slice(0, 6).map((s) => (
                  <div
                    key={s.sample_id}
                    className="px-3 py-1.5 flex items-center justify-between font-mono tabular-nums"
                  >
                    <span className="uppercase text-[11px] font-semibold text-[var(--ink-primary)]">
                      {s.operation} ({formatBytes(s.bytes_transferred)})
                    </span>
                    <span className="text-[11px] text-[var(--ink-secondary)]">
                      {s.duration_ms} ms · {s.throughput_kbps} KB/s ·{" "}
                      {formatRelativeTime(s.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Weighted Scoring Matrix Table */}
      <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="px-4 py-3 border-b border-[var(--border-hairline)]">
          <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
            Intelligent Weighted Allocation Matrix
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
            Live scoring components used by the Storage Orchestrator to rank nodes for incoming chunks.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--bg-rail)]/65 text-[var(--ink-secondary)] border-b border-[var(--border-hairline)]">
                <th className="py-2 px-4 font-medium">Node</th>
                <th className="py-2 px-3 font-medium">Status</th>
                <th className="py-2 px-3 font-medium">Free Ratio (0.35)</th>
                <th className="py-2 px-3 font-medium">Headroom (0.25)</th>
                <th className="py-2 px-3 font-medium">Health/Latency (0.20)</th>
                <th className="py-2 px-3 font-medium">Anti-Affinity (0.20)</th>
                <th className="py-2 px-4 font-medium text-right">Composite Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)] font-mono tabular-nums">
              {(snapshot?.scoreBoard ?? []).map((row) => (
                <tr key={row.node_id} className="hover:bg-[var(--bg-subtle)]">
                  <td className="py-2.5 px-4 font-semibold text-[var(--ink-primary)]">
                    {row.node_id}
                  </td>
                  <td className="py-2.5 px-3 font-sans">
                    <StatusBadge status={row.status} />
                  </td>
                  <td className="py-2.5 px-3 text-[var(--ink-secondary)]">
                    {row.free_ratio_score.toFixed(4)}
                  </td>
                  <td className="py-2.5 px-3 text-[var(--ink-secondary)]">
                    {row.headroom_score.toFixed(4)}
                  </td>
                  <td className="py-2.5 px-3 text-[var(--ink-secondary)]">
                    {row.health_latency_score.toFixed(4)}
                  </td>
                  <td className="py-2.5 px-3 text-[var(--ink-secondary)]">
                    {row.anti_affinity_score.toFixed(4)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-semibold text-[var(--accent)]">
                    {row.total_score.toFixed(4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Prometheus Exposition Preview */}
      <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.75} />
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
              Prometheus Exposition Feed (/api/metrics)
            </h2>
          </div>
          <a
            href="/api/metrics"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
          >
            <span>Open Raw Endpoint</span>
            <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
          </a>
        </div>
        <pre className="p-4 text-[11px] font-mono text-[var(--ink-secondary)] bg-[var(--bg-subtle)] overflow-x-auto max-h-60 leading-relaxed">
          {metricsText || "Loading Prometheus exposition output…"}
        </pre>
      </section>
    </ShellLayout>
  );
}
