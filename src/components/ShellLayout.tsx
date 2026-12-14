"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  FolderKanban,
  LayoutGrid,
  Menu,
  Plus,
  RefreshCw,
  ShieldAlert,
  UserCheck,
  X,
} from "lucide-react";
import type { ClusterSnapshot } from "@/lib/types";
import { formatBytes } from "@/lib/format";

interface ShellLayoutProps {
  title: string;
  snapshot: ClusterSnapshot | null;
  onRefresh?: () => Promise<void> | void;
  onAudit?: () => Promise<void> | void;
  auditing?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: "/", label: "Cluster Overview", icon: LayoutGrid },
  { href: "/files", label: "Files & Shares", icon: FolderKanban },
  { href: "/fault-lab", label: "Fault Lab", icon: ShieldAlert },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/auth", label: "Account", icon: UserCheck },
];

export function ShellLayout({
  title,
  snapshot,
  onRefresh,
  onAudit,
  auditing,
  actions,
  children,
}: ShellLayoutProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [replicationPref, setReplicationPref] = useState<number>(2);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("vaultshard_rep");
      if (saved && ["2", "3", "4"].includes(saved)) {
        setReplicationPref(Number(saved));
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  function updateReplicationPref(val: number) {
    setReplicationPref(val);
    try {
      window.localStorage.setItem("vaultshard_rep", String(val));
      window.dispatchEvent(new CustomEvent("vaultshard:rep-change", { detail: val }));
    } catch {
      // Ignore
    }
  }

  const activeNodes = snapshot?.summary.activeNodes ?? 0;
  const totalNodes = snapshot?.nodes.length ?? 4;
  const allHealthy = totalNodes > 0 && activeNodes === totalNodes;

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/25 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Navigation Rail */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[228px] shrink-0 bg-[var(--bg-rail)] border-r border-[var(--border-hairline)] flex flex-col transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="h-[52px] px-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 text-[var(--ink-primary)] no-underline">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect
                x="2.5"
                y="2.5"
                width="8.5"
                height="8.5"
                rx="1.5"
                stroke="#1D4ED8"
                strokeWidth="1.75"
                fill="#EFF6FF"
              />
              <rect
                x="13"
                y="2.5"
                width="8.5"
                height="8.5"
                rx="1.5"
                stroke="#0F172A"
                strokeWidth="1.75"
                fill="#FFFFFF"
              />
              <rect
                x="2.5"
                y="13"
                width="8.5"
                height="8.5"
                rx="1.5"
                stroke="#0F172A"
                strokeWidth="1.75"
                fill="#FFFFFF"
              />
              <rect
                x="13"
                y="13"
                width="8.5"
                height="8.5"
                rx="1.5"
                stroke="#0F766E"
                strokeWidth="1.75"
                fill="#F0FDFA"
              />
            </svg>
            <span className="text-[15px] font-semibold tracking-tight">VaultShard</span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1 rounded text-[var(--ink-secondary)] hover:bg-white/70"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <nav className="p-2.5 flex-1 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-[13.5px] font-medium transition-colors ${
                  active
                    ? "bg-[var(--bg-surface)] text-[var(--accent)] border border-[var(--border-hairline)] shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-white/60 border border-transparent"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Live Storage Nodes Quick Readout */}
        <div className="p-3 border-t border-[var(--border-hairline)] space-y-2.5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-secondary)]">
            <span>Storage Nodes</span>
            <span className="font-mono tabular-nums">
              {activeNodes}/{totalNodes}
            </span>
          </div>

          <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
            {(snapshot?.nodes ?? []).map((node) => {
              const pct =
                node.capacity_bytes > 0
                  ? Math.min(100, (node.used_storage / node.capacity_bytes) * 100)
                  : 0;
              return (
                <div key={node.node_id} className="px-2.5 py-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 font-mono text-[11.5px] font-medium text-[var(--ink-primary)] truncate">
                      <span
                        className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                          node.status === "healthy"
                            ? "bg-[var(--ok)]"
                            : node.status === "degraded"
                              ? "bg-[var(--warn)]"
                              : "bg-[var(--crit)]"
                        }`}
                      />
                      {node.node_id}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                      {formatBytes(node.used_storage)}
                    </span>
                  </div>
                  <div className="mt-1 h-1 w-full rounded-full bg-[var(--bg-rail)] overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        node.status === "healthy"
                          ? "bg-[var(--accent)]"
                          : "bg-[var(--crit)]"
                      }`}
                      style={{ width: `${Math.max(pct > 0 ? 4 : 0, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <a
            href="/api/metrics"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between rounded border border-[var(--border-hairline)] bg-white/80 px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--accent)] hover:border-[var(--border-strong)] transition-colors"
          >
            <span className="flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" strokeWidth={1.75} />
              Prometheus /api/metrics
            </span>
            <span className="font-mono text-[10.5px]">GET</span>
          </a>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Operational Bar */}
        <header className="h-[52px] shrink-0 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded border border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" strokeWidth={1.75} />
            </button>
            <h1 className="text-[14.5px] sm:text-[17px] font-semibold tracking-tight text-[var(--ink-primary)] whitespace-nowrap truncate">
              {title}
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded border px-1.5 sm:px-2 py-0.5 text-[11px] sm:text-xs font-medium whitespace-nowrap shrink-0 ${
                allHealthy
                  ? "bg-[var(--ok-bg)] text-[var(--ok)] border-[var(--ok-border)]"
                  : "bg-[var(--warn-bg)] text-[var(--warn)] border-[var(--warn-border)]"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  allHealthy ? "bg-[var(--ok)]" : "bg-[var(--warn)]"
                }`}
              />
              <span className="font-mono tabular-nums">
                {activeNodes}/{totalNodes}
              </span>
              <span className="hidden sm:inline">Nodes Online</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <label
              className="hidden xl:inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-1 text-xs text-[var(--ink-secondary)]"
              title="Default replication factor for new uploads"
            >
              <span>Target</span>
              <select
                aria-label="Default replication factor"
                value={replicationPref}
                onChange={(e) => updateReplicationPref(Number(e.target.value))}
                className="bg-transparent font-mono text-xs font-medium text-[var(--ink-primary)] focus:outline-none"
              >
                <option value={2}>R=2</option>
                <option value={3}>R=3</option>
                <option value={4}>R=4</option>
              </select>
            </label>

            {snapshot?.currentUser && (
              <Link
                href="/auth"
                className="hidden md:inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
              >
                <span className="font-mono text-[11.5px]">
                  {snapshot.currentUser.isDemo
                    ? "demo-cluster"
                    : snapshot.currentUser.email}
                </span>
              </Link>
            )}

            <Link
              href={pathname === "/" ? "#ingest" : "/files"}
              className="hidden sm:inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--accent)] transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.75} />
              <span>Upload File</span>
            </Link>

            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 sm:px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-colors"
                title="Refresh cluster state"
                aria-label="Refresh cluster state"
              >
                <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span className="hidden md:inline">Refresh</span>
              </button>
            )}

            {onAudit && (
              <button
                type="button"
                onClick={onAudit}
                disabled={auditing}
                className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-2.5 sm:px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${auditing ? "animate-spin" : ""}`}
                  strokeWidth={1.75}
                />
                <span className="sm:hidden">{auditing ? "…" : "Heal"}</span>
                <span className="hidden sm:inline">
                  {auditing ? "Healing…" : "Audit & Heal"}
                </span>
              </button>
            )}

            {actions}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto space-y-5">
          {children}
        </main>
      </div>
    </div>
  );
}
