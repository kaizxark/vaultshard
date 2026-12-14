"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  HardDrive,
  Power,
  PowerOff,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { ShellLayout } from "@/components/ShellLayout";
import { StatusBadge } from "@/components/StatusBadge";
import { formatBytes, formatRelativeTime, formatShortHash } from "@/lib/format";
import type { ChunkReplica, StorageNode } from "@/lib/types";
import { useCluster } from "@/lib/use-cluster";

interface MatrixRow {
  chunk_id: string;
  file_id: string;
  filename: string;
  chunk_index: number;
  chunk_size: number;
  checksum: string;
  target_replication: number;
  healthy_replicas: number;
  under_replicated: boolean;
  replicas: ChunkReplica[];
}

export default function FaultLabPage() {
  const { snapshot, loading, error, auditing, refresh, toggleNodeStatus, runHealthAudit } =
    useCluster();
  const [matrix, setMatrix] = useState<MatrixRow[]>([]);
  const [busyNode, setBusyNode] = useState<string | null>(null);
  const [rebalancing, setRebalancing] = useState(false);
  const [corrupting, setCorrupting] = useState(false);
  const [banner, setBanner] = useState<{ kind: "ok" | "warn" | "err"; text: string } | null>(
    null
  );

  const loadMatrix = useCallback(async () => {
    const res = await fetch("/api/fault-lab", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setMatrix(json.matrix ?? []);
    }
  }, []);

  useEffect(() => {
    loadMatrix();
  }, [loadMatrix]);

  async function handleNodeToggle(node: StorageNode) {
    setBusyNode(node.node_id);
    setBanner(null);
    const target = node.status === "healthy" ? "offline" : "healthy";
    try {
      await toggleNodeStatus(node.node_id, target);
      await loadMatrix();
      setBanner({
        kind: target === "offline" ? "warn" : "ok",
        text:
          target === "offline"
            ? `${node.node_id} taken OFFLINE. Replicas on that node are orphaned; review affected chunks below and run Auto-Recovery.`
            : `${node.node_id} brought back ONLINE. Run Rebalance Cluster to redistribute replicas evenly.`,
      });
    } catch (err) {
      setBanner({
        kind: "err",
        text: err instanceof Error ? err.message : "Node operation failed.",
      });
    } finally {
      setBusyNode(null);
    }
  }

  async function handleRecover() {
    setBanner(null);
    try {
      const res = await runHealthAudit();
      await loadMatrix();
      setBanner({
        kind: "ok",
        text:
          res.recoveredReplicas + res.healedCorrupted > 0
            ? `Auto-Recovery finished in ${res.durationMs} ms: rebuilt ${res.recoveredReplicas} missing replica(s) and healed ${res.healedCorrupted} corrupted shard(s).`
            : `Health Audit verified all active replicas across healthy nodes in ${res.durationMs} ms.`,
      });
    } catch (err) {
      setBanner({
        kind: "err",
        text: err instanceof Error ? err.message : "Recovery failed.",
      });
    }
  }

  async function handleRebalance() {
    setRebalancing(true);
    setBanner(null);
    try {
      const res = await fetch("/api/cluster/rebalance", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Rebalance failed.");
      await refresh();
      await loadMatrix();
      setBanner({
        kind: "ok",
        text: `Cluster rebalanced in ${json.durationMs} ms (${json.movedCount} replica placement(s) optimized).`,
      });
    } catch (err) {
      setBanner({
        kind: "err",
        text: err instanceof Error ? err.message : "Rebalance failed.",
      });
    } finally {
      setRebalancing(false);
    }
  }

  async function handleInjectRandomBitRot() {
    const candidate = matrix
      .flatMap((m) => m.replicas)
      .find((r) => {
        const node = snapshot?.nodes.find((n) => n.node_id === r.node_id);
        return r.replica_status === "active" && node?.status === "healthy";
      });

    if (!candidate) {
      setBanner({
        kind: "err",
        text: "No active healthy replica available for bit-rot injection.",
      });
      return;
    }

    setCorrupting(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/replicas/${candidate.replica_id}/corrupt`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Bit-rot failed.");
      await refresh();
      await loadMatrix();
      setBanner({
        kind: "warn",
        text: `Injected physical byte corruption on ${json.nodeId} chunk #${json.chunkIndex}. Run Auto-Recovery to detect the SHA-256 mismatch and heal from a clean replica.`,
      });
    } catch (err) {
      setBanner({
        kind: "err",
        text: err instanceof Error ? err.message : "Bit-rot injection failed.",
      });
    } finally {
      setCorrupting(false);
    }
  }

  const underReplicatedCount = matrix.filter((m) => m.under_replicated).length;

  return (
    <ShellLayout
      title="Fault Tolerance & Self-Healing Simulator"
      snapshot={snapshot}
      onRefresh={async () => {
        await refresh();
        await loadMatrix();
      }}
      onAudit={handleRecover}
      auditing={auditing}
    >
      {error && (
        <div className="rounded-md border border-[var(--crit-border)] bg-[var(--crit-bg)] px-4 py-3 text-xs text-[var(--crit)]">
          {error}
        </div>
      )}

      {banner && (
        <div
          className={`rounded-md border px-4 py-2.5 text-xs flex items-center justify-between gap-3 ${
            banner.kind === "ok"
              ? "border-[var(--ok-border)] bg-[var(--ok-bg)] text-[var(--ok)]"
              : banner.kind === "warn"
                ? "border-[var(--warn-border)] bg-[var(--warn-bg)] text-[var(--warn)]"
                : "border-[var(--crit-border)] bg-[var(--crit-bg)] text-[var(--crit)]"
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Simulation Controls Bar */}
      <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
            Cluster Failure &amp; Recovery Orchestration
          </h2>
          <p className="text-xs text-[var(--ink-secondary)]">
            Shut down a storage node or corrupt a replica object, then trigger Auto-Recovery to restore quorum across surviving nodes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={corrupting}
            onClick={handleInjectRandomBitRot}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3 py-1.5 text-xs font-medium text-[var(--warn)] hover:bg-amber-100 disabled:opacity-60"
          >
            <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{corrupting ? "Corrupting…" : "Inject Bit-Rot"}</span>
          </button>

          <button
            type="button"
            disabled={rebalancing}
            onClick={handleRebalance}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] disabled:opacity-60"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{rebalancing ? "Rebalancing…" : "Rebalance Cluster"}</span>
          </button>

          <button
            type="button"
            disabled={auditing}
            onClick={handleRecover}
            className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${auditing ? "animate-spin" : ""}`}
              strokeWidth={1.75}
            />
            <span>{auditing ? "Recovering…" : "Run Health Audit & Auto-Recover"}</span>
          </button>
        </div>
      </section>

      {/* 4 Storage Node Switchboard */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {loading && !snapshot
          ? Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 h-36 animate-pulse"
              />
            ))
          : (snapshot?.nodes ?? []).map((node) => {
          const isHealthy = node.status === "healthy";
          return (
            <div
              key={node.node_id}
              className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--ink-primary)]">
                    <HardDrive
                      className={`w-3.5 h-3.5 ${
                        isHealthy ? "text-[var(--accent)]" : "text-[var(--crit)]"
                      }`}
                      strokeWidth={1.75}
                    />
                    {node.node_id}
                  </span>
                  <StatusBadge status={node.status} />
                </div>
                <div className="text-xs text-[var(--ink-secondary)]">{node.node_name}</div>
                <div className="text-[11px] font-mono text-[var(--ink-muted)] tabular-nums">
                  {formatBytes(node.used_storage)} stored · {node.region}
                </div>
              </div>

              <button
                type="button"
                disabled={busyNode === node.node_id}
                onClick={() => handleNodeToggle(node)}
                className={`w-full inline-flex items-center justify-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${
                  isHealthy
                    ? "border border-[var(--crit-border)] bg-[var(--crit-bg)] text-[var(--crit)] hover:bg-red-100"
                    : "border border-[var(--ok-border)] bg-[var(--ok-bg)] text-[var(--ok)] hover:bg-teal-100"
                }`}
              >
                {isHealthy ? (
                  <>
                    <PowerOff className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Take Node Offline</span>
                  </>
                ) : (
                  <>
                    <Power className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Bring Node Online</span>
                  </>
                )}
              </button>
            </div>
          );
        })}
      </section>

      {/* Replica Distribution Matrix */}
      <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
              Chunk Replica Quorum Matrix
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
              Live mapping of every chunk across the 4 storage pools.{" "}
              {underReplicatedCount > 0 ? (
                <span className="text-[var(--warn)] font-medium">
                  {underReplicatedCount} chunk(s) currently under-replicated.
                </span>
              ) : (
                <span className="text-[var(--ok)] font-medium">
                  All chunks satisfy target replication factors.
                </span>
              )}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--ink-muted)]">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--ok)]" strokeWidth={1.75} />
            {matrix.length} total chunks
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--bg-rail)]/65 text-[var(--ink-secondary)] border-b border-[var(--border-hairline)]">
                <th className="py-2 px-4 font-medium">File · Chunk</th>
                <th className="py-2 px-3 font-medium">SHA-256</th>
                <th className="py-2 px-3 font-medium">Quorum</th>
                {(snapshot?.nodes ?? []).map((n) => (
                  <th key={n.node_id} className="py-2 px-3 font-mono font-medium text-center">
                    {n.node_id}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {matrix.map((row) => (
                <tr key={row.chunk_id} className="hover:bg-[var(--bg-subtle)]">
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-[var(--ink-primary)] truncate max-w-[200px]">
                      {row.filename}
                    </div>
                    <div className="font-mono text-[11px] text-[var(--ink-muted)]">
                      chunk#{row.chunk_index} · {formatBytes(row.chunk_size)}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-[var(--ink-secondary)]">
                    {formatShortHash(row.checksum, 14)}
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">
                    <span
                      className={
                        row.under_replicated
                          ? "font-semibold text-[var(--warn)]"
                          : "font-semibold text-[var(--ok)]"
                      }
                    >
                      {row.healthy_replicas}/{row.target_replication}
                    </span>
                  </td>
                  {(snapshot?.nodes ?? []).map((n) => {
                    const rep = row.replicas.find((r) => r.node_id === n.node_id);
                    return (
                      <td key={n.node_id} className="py-2.5 px-3 text-center">
                        {rep ? (
                          <StatusBadge
                            status={n.status === "offline" ? "orphaned" : rep.replica_status}
                            labelOverride={
                              n.status === "offline"
                                ? "Offline"
                                : rep.replica_status === "active"
                                  ? rep.replica_role === "primary"
                                    ? "Primary"
                                    : "Replica"
                                  : rep.replica_status
                            }
                          />
                        ) : (
                          <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                            —
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Fault & Recovery Event History */}
      <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="px-4 py-3 border-b border-[var(--border-hairline)]">
          <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
            Fault Detection &amp; Recovery Audit Trail
          </h2>
        </div>
        <div className="divide-y divide-[var(--border-hairline)] max-h-[320px] overflow-y-auto">
          {(snapshot?.events ?? []).slice(0, 15).map((ev) => (
            <div
              key={ev.event_id}
              className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`font-mono text-[11px] font-semibold shrink-0 ${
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
                </span>
                <span className="text-[var(--ink-secondary)]">{ev.message}</span>
              </div>
              <span className="font-mono text-[11px] text-[var(--ink-muted)] shrink-0">
                {formatRelativeTime(ev.created_at)}
              </span>
            </div>
          ))}
        </div>
      </section>
    </ShellLayout>
  );
}
