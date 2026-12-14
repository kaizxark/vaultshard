"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Download, ShieldCheck } from "lucide-react";
import { ShellLayout } from "@/components/ShellLayout";
import { StatusBadge } from "@/components/StatusBadge";
import { TopologyMap } from "@/components/TopologyMap";
import { UploadDropzone } from "@/components/UploadDropzone";
import { formatBytes, formatRelativeTime, formatShortHash } from "@/lib/format";
import { useCluster } from "@/lib/use-cluster";

export default function OverviewPage() {
  const {
    snapshot,
    loading,
    error,
    auditing,
    refresh,
    toggleNodeStatus,
    runHealthAudit,
  } = useCluster();
  const [auditBanner, setAuditBanner] = useState<string | null>(null);

  async function handleAudit() {
    setAuditBanner(null);
    const res = await runHealthAudit();
    if (res) {
      setAuditBanner(
        res.recoveredReplicas + res.healedCorrupted > 0
          ? `Recovered ${res.recoveredReplicas} missing replica(s) and healed ${res.healedCorrupted} corrupted shard(s) in ${res.durationMs} ms.`
          : `Cluster integrity audit verified all replicas across active nodes in ${res.durationMs} ms.`
      );
    }
  }

  return (
    <ShellLayout
      title="Cluster Overview"
      snapshot={snapshot}
      onRefresh={refresh}
      onAudit={handleAudit}
      auditing={auditing}
    >
      {error && (
        <div className="rounded-md border border-[var(--crit-border)] bg-[var(--crit-bg)] px-4 py-3 text-xs text-[var(--crit)]">
          {error}
        </div>
      )}

      {auditBanner && (
        <div className="rounded-md border border-[var(--ok-border)] bg-[var(--ok-bg)] px-4 py-2.5 text-xs text-[var(--ok)] flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            {auditBanner}
          </span>
          <button
            type="button"
            onClick={() => setAuditBanner(null)}
            className="text-xs underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4-Column Hairline Telemetry Ledger */}
      <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--border-hairline)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden">
        {loading && !snapshot ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-[var(--bg-surface)] p-4 space-y-2 animate-pulse">
              <div className="h-3 w-24 rounded bg-[var(--bg-rail)]" />
              <div className="h-6 w-20 rounded bg-[var(--bg-rail)]" />
              <div className="h-3 w-32 rounded bg-[var(--bg-rail)]" />
            </div>
          ))
        ) : (
          <>
            <div className="bg-[var(--bg-surface)] p-4 space-y-1">
              <div className="text-xs font-medium text-[var(--ink-secondary)]">
                Logical Data Stored
              </div>
              <div className="text-xl font-semibold font-mono tabular-nums text-[var(--ink-primary)]">
                {formatBytes(snapshot?.summary.logicalBytes ?? 0)}
              </div>
              <div className="text-xs text-[var(--ink-muted)] tabular-nums">
                <span className="font-mono">{snapshot?.summary.totalFiles ?? 0}</span> files ·{" "}
                <span className="font-mono">{snapshot?.summary.totalVersions ?? 0}</span> versions
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] p-4 space-y-1">
              <div className="text-xs font-medium text-[var(--ink-secondary)]">
                Physical Replicated Storage
              </div>
              <div className="text-xl font-semibold font-mono tabular-nums text-[var(--ink-primary)]">
                {formatBytes(snapshot?.summary.physicalBytes ?? 0)}
              </div>
              <div className="text-xs text-[var(--ink-muted)] tabular-nums">
                <span className="font-mono">
                  {snapshot?.summary.replicationOverheadRatio ?? 0}x
                </span>{" "}
                factor ·{" "}
                <span className="font-mono">
                  {snapshot?.summary.totalActiveReplicas ?? 0}
                </span>{" "}
                active replicas
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] p-4 space-y-1">
              <div className="text-xs font-medium text-[var(--ink-secondary)]">
                Chunk Integrity Rate
              </div>
              <div className="text-xl font-semibold font-mono tabular-nums text-[var(--ink-primary)]">
                {snapshot?.summary.integrityRatePct ?? 100}%
              </div>
              <div className="text-xs text-[var(--ink-muted)] tabular-nums">
                <span className="font-mono">{snapshot?.summary.totalChunks ?? 0}</span> chunks ·{" "}
                <span className="font-mono">
                  {snapshot?.summary.underReplicatedChunks ?? 0}
                </span>{" "}
                under-replicated
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] p-4 space-y-1">
              <div className="text-xs font-medium text-[var(--ink-secondary)]">
                Mean Download Latency
              </div>
              <div className="text-xl font-semibold font-mono tabular-nums text-[var(--ink-primary)]">
                {snapshot?.summary.avgRetrievalMs ?? 0} ms
              </div>
              <div className="text-xs text-[var(--ink-muted)] tabular-nums">
                All-op throughput{" "}
                <span className="font-mono">
                  {snapshot?.summary.avgThroughputKbps ?? 0} KB/s
                </span>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Topology Matrix */}
      {snapshot && (
        <TopologyMap
          nodes={snapshot.nodes}
          scoreBoard={snapshot.scoreBoard}
          onToggleNode={toggleNodeStatus}
        />
      )}

      {/* Upload + Recent Vault Ledger + Telemetry Stream */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div id="ingest" className="xl:col-span-7 space-y-5">
          <UploadDropzone
            isDemoUser={snapshot?.currentUser.isDemo ?? true}
            onComplete={refresh}
          />

          <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
            <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                Recent Distributed Objects
              </h2>
              <Link
                href="/files"
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
              >
                <span>Open File Explorer</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[var(--bg-rail)]/65 text-[var(--ink-secondary)] border-b border-[var(--border-hairline)]">
                    <th className="py-2 px-4 font-medium">File</th>
                    <th className="py-2 px-3 font-medium">Size</th>
                    <th className="py-2 px-3 font-medium">Chunks</th>
                    <th className="py-2 px-3 font-medium">Replicas</th>
                    <th className="py-2 px-3 font-medium">Health</th>
                    <th className="py-2 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {(snapshot?.files ?? []).slice(0, 6).map((file) => (
                    <tr key={file.file_id} className="hover:bg-[var(--bg-subtle)]">
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-[var(--ink-primary)] truncate max-w-[200px]">
                          {file.filename}
                        </div>
                        <div className="font-mono text-[11px] text-[var(--ink-muted)]">
                          v{file.current_version} · {formatShortHash(file.latest_checksum, 12)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[var(--ink-secondary)]">
                        {formatBytes(file.file_size)}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[var(--ink-secondary)]">
                        {file.chunk_count ?? 0}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[var(--ink-secondary)]">
                        {file.active_replicas ?? 0}/{file.expected_replicas ?? 0}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusBadge status={file.status} />
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <a
                          href={`/api/files/${file.file_id}/download`}
                          className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] px-2 py-1 text-[11.5px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent)]"
                        >
                          <Download className="w-3 h-3" strokeWidth={1.75} />
                          <span>Get</span>
                        </a>
                      </td>
                    </tr>
                  ))}
                  {snapshot && snapshot.files.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-8 px-4 text-center text-xs text-[var(--ink-muted)]"
                      >
                        No files in cluster yet. Drop a file above to chunk and replicate across nodes.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Live Telemetry Event Stream */}
        <section className="xl:col-span-5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
              Cluster Event Log
            </h2>
            <Link
              href="/fault-lab"
              className="text-xs font-medium text-[var(--accent)] hover:underline"
            >
              Simulate Faults
            </Link>
          </div>

          <div className="divide-y divide-[var(--border-hairline)] max-h-[540px] overflow-y-auto">
            {(snapshot?.events ?? []).slice(0, 14).map((ev) => (
              <div key={ev.event_id} className="px-4 py-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                  <span
                    className={`font-semibold ${
                      ev.severity === "critical"
                        ? "text-[var(--crit)]"
                        : ev.severity === "warning"
                          ? "text-[var(--warn)]"
                          : ev.severity === "success"
                            ? "text-[var(--ok)]"
                            : "text-[var(--accent)]"
                    }`}
                  >
                    {ev.event_type}
                    {ev.node_id ? ` · ${ev.node_id}` : ""}
                  </span>
                  <span className="text-[var(--ink-muted)] tabular-nums">
                    {ev.duration_ms ? `${ev.duration_ms}ms · ` : ""}
                    {formatRelativeTime(ev.created_at)}
                  </span>
                </div>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  {ev.message}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </ShellLayout>
  );
}
