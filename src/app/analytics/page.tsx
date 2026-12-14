"use client";

import React, { useEffect, useState } from "react";
import { Activity, ExternalLink } from "lucide-react";
import { ShellLayout } from "@/components/ShellLayout";
import { StatusBadge } from "@/components/StatusBadge";
import { formatBytes, formatRelativeTime } from "@/lib/format";
import { useCluster } from "@/lib/use-cluster";

export default function AnalyticsPage() {
  const { snapshot, loading, error, auditing, refresh, runHealthAudit } = useCluster();
  const [metricsText, setMetricsText] = useState<string>("");

  useEffect(() => {
    fetch("/api/metrics", { cache: "no-store" })
      .then((r) => r.text())
      .then(setMetricsText)
      .catch(() => {});
  }, [snapshot]);

  const nodes = snapshot?.nodes ?? [];
  const totalClusterUsed = Math.max(
    1,
    nodes.reduce((sum, n) => sum + Number(n.used_storage), 0)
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
      {error && (
        <div className="rounded-md border border-[var(--crit-border)] bg-[var(--crit-bg)] px-4 py-3 text-xs text-[var(--crit)]">
          {error}
        </div>
      )}

      {/* Top Ratio Summary */}
      <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--border-hairline)] grid grid-cols-1 sm:grid-cols-3 gap-px overflow-hidden">
        {loading && !snapshot ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="bg-[var(--bg-surface)] p-4 h-24 animate-pulse" />
          ))
        ) : (
          <>
            <div className="bg-[var(--bg-surface)] p-4 space-y-1">
              <div className="text-xs font-medium text-[var(--ink-secondary)]">
                Logical vs Physical Footprint
              </div>
              <div className="text-lg font-semibold font-mono tabular-nums text-[var(--ink-primary)]">
                {formatBytes(snapshot?.summary.logicalBytes ?? 0)} →{" "}
                {formatBytes(snapshot?.summary.physicalBytes ?? 0)}
              </div>
              <div className="text-xs text-[var(--ink-muted)]">
                Effective redundancy factor{" "}
                <span className="font-mono">
                  {snapshot?.summary.replicationOverheadRatio ?? 0}x
                </span>
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] p-4 space-y-1">
              <div className="text-xs font-medium text-[var(--ink-secondary)]">
                Cluster Replication Health
              </div>
              <div className="text-lg font-semibold font-mono tabular-nums text-[var(--ink-primary)] whitespace-nowrap">
                {snapshot?.summary.totalActiveReplicas ?? 0} Active ·{" "}
                {snapshot?.summary.totalOrphanedReplicas ?? 0} Orphaned ·{" "}
                {snapshot?.summary.totalCorruptedReplicas ?? 0} Bad
              </div>
              <div className="text-xs text-[var(--ink-muted)]">
                SHA-256 verification rate{" "}
                <span className="font-mono">
                  {snapshot?.summary.integrityRatePct ?? 100}%
                </span>
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] p-4 space-y-1">
              <div className="text-xs font-medium text-[var(--ink-secondary)]">
                Measured I/O Performance
              </div>
              <div className="text-lg font-semibold font-mono tabular-nums text-[var(--ink-primary)]">
                {snapshot?.summary.avgRetrievalMs ?? 0} ms download ·{" "}
                {snapshot?.summary.avgThroughputKbps ?? 0} KB/s
              </div>
              <div className="text-xs text-[var(--ink-muted)]">
                Download mean latency across{" "}
                <span className="font-mono">{samples.length}</span> recorded transfers
              </div>
            </div>
          </>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Per-Node Storage Share Distribution */}
        <section className="lg:col-span-6 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
              Cluster Storage Share by Node
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
              Each node&apos;s percentage share of total replicated cluster bytes alongside pool capacity usage.
            </p>
          </div>

          <div className="space-y-3">
            {nodes.map((node) => {
              const sharePct =
                totalClusterUsed > 0
                  ? (Number(node.used_storage) / totalClusterUsed) * 100
                  : 0;
              const capPct =
                node.capacity_bytes > 0
                  ? ((node.used_storage / node.capacity_bytes) * 100).toFixed(3)
                  : "0.000";

              return (
                <div key={node.node_id} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-[var(--ink-primary)]">
                        {node.node_id}
                      </span>
                      <StatusBadge status={node.status} />
                    </div>
                    <span className="font-mono text-[11.5px] text-[var(--ink-secondary)] tabular-nums">
                      {sharePct.toFixed(1)}% share · {formatBytes(node.used_storage)} ({capPct}% of{" "}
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
                        width: `${Math.max(node.used_storage > 0 ? 3 : 0, Math.min(100, sharePct))}%`,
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
              <svg
                viewBox="0 0 560 156"
                className="w-full h-36 border border-[var(--border-hairline)] rounded bg-[var(--bg-subtle)]"
                role="img"
                aria-label="Observed operation latency bar chart"
              >
                <line x1="16" y1="132" x2="544" y2="132" stroke="#CBD5E1" strokeWidth="1" />
                {samples
                  .slice(0, 14)
                  .reverse()
                  .map((s, idx, arr) => {
                    const slotW = 528 / Math.max(1, arr.length);
                    const barW = Math.min(22, slotW * 0.56);
                    const h = Math.max(6, (Number(s.duration_ms) / maxMs) * 94);
                    const x = 16 + idx * slotW + (slotW - barW) / 2;
                    const y = 132 - h;
                    const fill =
                      s.operation === "upload"
                        ? "#1D4ED8"
                        : s.operation === "download"
                          ? "#0F766E"
                          : "#92400E";
                    const isPeakOrRecovery =
                      Number(s.duration_ms) === maxMs ||
                      s.operation === "recovery" ||
                      Number(s.duration_ms) >= maxMs * 0.5;
                    const prevHigh =
                      idx > 0 &&
                      (Number(arr[idx - 1].duration_ms) === maxMs ||
                        arr[idx - 1].operation === "recovery" ||
                        Number(arr[idx - 1].duration_ms) >= maxMs * 0.5);
                    const showLabel =
                      isPeakOrRecovery || (idx % 2 === 0 && !prevHigh);
                    return (
                      <g key={s.sample_id}>
                        <title>{`${s.operation.toUpperCase()}: ${s.duration_ms} ms (${s.throughput_kbps} KB/s)`}</title>
                        <rect x={x} y={y} width={barW} height={h} rx="2" fill={fill} />
                        {showLabel && (
                          <text
                            x={x + barW / 2}
                            y={y - 5}
                            textAnchor="middle"
                            fontSize="8.5"
                            fill="#334155"
                            style={{
                              fontFamily:
                                "var(--font-geist-mono), ui-monospace, monospace",
                            }}
                          >
                            {s.duration_ms}ms
                          </text>
                        )}
                      </g>
                    );
                  })}
              </svg>

              <div className="flex items-center gap-4 text-[11px] font-medium text-[var(--ink-secondary)]">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-xs bg-[#1D4ED8]" /> Upload
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-xs bg-[#0F766E]" /> Download
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-xs bg-[#92400E]" /> Recovery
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
