"use client";

import React, { useEffect, useState } from "react";
import {
  CopyCheck,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { formatBytes, formatShortHash } from "@/lib/format";
import {
  getCachedStorageAnalytics,
  invalidateDriveCaches,
  setCachedStorageAnalytics,
} from "@/lib/client-cache";
import type { DriveItem, StorageAnalyticsResponse } from "@/lib/types";
import { ItemIcon } from "./ItemIcon";

interface StorageViewProps {
  onOpenItem: (item: DriveItem) => void;
  onRefreshParent: () => Promise<void> | void;
}

export function StorageView({ onOpenItem, onRefreshParent }: StorageViewProps) {
  const cached = getCachedStorageAnalytics();
  const [data, setData] = useState<StorageAnalyticsResponse | null>(cached);
  const [loading, setLoading] = useState(!cached);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/drive/storage");
      if (res.ok) {
        const json = (await res.json()) as StorageAnalyticsResponse;
        setCachedStorageAnalytics(json);
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetch("/api/drive/storage")
      .then((r) => (r.ok ? r.json() : null))
      .then((json: StorageAnalyticsResponse | null) => {
        if (!cancelled && json) {
          setCachedStorageAnalytics(json);
          setData(json);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function trashItems(ids: string[], msg: string) {
    setBusyId(ids[0]);
    try {
      await fetch("/api/drive/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "trash", itemIds: ids }),
      });
      invalidateDriveCaches();
      setBanner(msg);
      await load();
      await onRefreshParent();
    } finally {
      setBusyId(null);
    }
  }

  async function verifyVaultItem(itemId: string) {
    setBusyId(itemId);
    try {
      const res = await fetch(`/api/drive/items/${itemId}/vault`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify" }),
      });
      const json = await res.json();
      setBanner(
        json.healed
          ? "Detected bit-rot and automatically healed from Multi-Cloud mirror!"
          : `Verified SHA-256 checksum (${formatShortHash(json.checksum, 12)})`
      );
      await load();
    } finally {
      setBusyId(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="p-8 text-center text-sm text-[var(--ink-muted)]">
        Analyzing cloud storage, SHA-256 duplicates, and vault mirrors…
      </div>
    );
  }

  if (!data) return null;

  const pct =
    data.summary.quotaBytes > 0
      ? Math.min(100, (data.summary.usedBytes / data.summary.quotaBytes) * 100)
      : 0;

  return (
    <div className="vs-view-enter p-4 sm:p-6 space-y-6 max-w-6xl mx-auto">
      {banner && (
        <div className="rounded-xl bg-[var(--ok-bg)] text-[var(--ok)] px-4 py-2.5 text-xs font-medium flex items-center justify-between">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Quota Card */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <div className="text-lg font-semibold text-[var(--ink-primary)]">
                {formatBytes(data.summary.usedBytes)}{" "}
                <span className="text-sm font-normal text-[var(--ink-muted)]">
                  of {formatBytes(data.summary.quotaBytes)} used
                </span>
              </div>
              <div className="text-xs text-[var(--ink-secondary)]">
                {data.summary.fileCount} files · {data.summary.folderCount} folders ·{" "}
                {data.summary.mirroredCount} multi-cloud protected
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={load}
            className="vs-pressable inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Re-scan Storage</span>
          </button>
        </div>

        {/* Multi-segment bar */}
        <div className="h-3 w-full rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden flex">
          {data.categories.map((cat) => {
            const widthPct =
              data.summary.usedBytes > 0
                ? (cat.bytes / data.summary.quotaBytes) * 100
                : 0;
            if (cat.bytes <= 0) return null;
            return (
              <div
                key={cat.key}
                title={`${cat.label}: ${formatBytes(cat.bytes)}`}
                style={{
                  width: `${Math.max(1.5, widthPct)}%`,
                  backgroundColor: cat.color,
                }}
                className="h-full"
              />
            );
          })}
          {pct === 0 && <div className="w-0" />}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {data.categories.map((cat) => (
            <div
              key={cat.key}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 space-y-1 min-w-0"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-secondary)] min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: cat.color }}
                />
                <span className="leading-tight break-words">{cat.label}</span>
              </div>
              <div className="text-sm font-semibold font-mono text-[var(--ink-primary)]">
                {formatBytes(cat.bytes)}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)]">
                {cat.count} {cat.count === 1 ? "file" : "files"}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Steroids Feature: Exact SHA-256 Duplicate Scanner */}
      <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CopyCheck className="w-4 h-4 text-[var(--accent)]" />
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              Duplicate File Scanner (SHA-256 Exact Match)
            </h3>
          </div>
          <span className="text-xs text-[var(--ink-muted)]">
            {data.duplicateGroups.length} duplicate group(s)
          </span>
        </div>

        {data.duplicateGroups.length === 0 ? (
          <div className="p-6 text-center text-xs text-[var(--ink-muted)]">
            Zero duplicate files detected across your Drive. Your storage is clean!
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {data.duplicateGroups.map((grp) => {
              // Keep newest item; suggest trashing older copies
              const sorted = [...grp.items].sort(
                (a, b) =>
                  new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
              );
              const extras = sorted.slice(1).map((i) => i.id);
              return (
                <div key={grp.checksum} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs font-semibold text-[var(--ink-primary)]">
                      {grp.items.length} identical copies ({formatBytes(grp.reclaimableBytes)} reclaimable)
                    </div>
                    <div className="text-[11px] font-mono text-[var(--ink-muted)]">
                      SHA-256: {formatShortHash(grp.checksum, 18)}
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {sorted.map((it, idx) => (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => onOpenItem(it)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2 py-1 text-[11px] hover:bg-[var(--bg-hover)]"
                        >
                          <span>{it.name}</span>
                          {idx === 0 && (
                            <span className="text-[10px] text-[var(--ok)] font-semibold">
                              (Keep)
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === extras[0]}
                    onClick={() =>
                      trashItems(extras, `Moved ${extras.length} duplicate copy(s) to Trash.`)
                    }
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--crit-bg)] text-[var(--crit)] px-3.5 py-1.5 text-xs font-medium hover:opacity-90"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Trash {extras.length} duplicate(s)</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Two-Column: Largest Files & Multi-Cloud Vault */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] font-semibold text-sm text-[var(--ink-primary)]">
            Largest Files
          </div>
          <div className="divide-y divide-[var(--border-hairline)] max-h-80 overflow-y-auto">
            {data.largestItems.map((it) => (
              <div
                key={it.id}
                className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-[var(--bg-hover)]/50"
              >
                <button
                  type="button"
                  onClick={() => onOpenItem(it)}
                  className="flex items-center gap-2.5 min-w-0 text-left"
                >
                  <ItemIcon item={it} size="sm" />
                  <span className="truncate font-medium text-[var(--ink-primary)]">
                    {it.name}
                  </span>
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-[var(--ink-muted)]">
                    {formatBytes(it.size_bytes)}
                  </span>
                  <button
                    type="button"
                    disabled={busyId === it.id}
                    onClick={() => trashItems([it.id], `Moved "${it.name}" to Trash.`)}
                    className="p-1.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--crit)]"
                    title="Move to Trash"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center gap-2 font-semibold text-sm text-[var(--ink-primary)]">
            <ShieldCheck className="w-4 h-4 text-[var(--ok)]" />
            <span>Multi-Cloud Vault Replicas (Vercel Blob + Supabase)</span>
          </div>
          {data.vaultProtectedItems.length === 0 ? (
            <div className="p-6 text-center text-xs text-[var(--ink-muted)]">
              Open any file’s details drawer and click “Mirror to Vault” to protect critical files across Vercel Blob + Supabase buckets.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)] max-h-80 overflow-y-auto">
              {data.vaultProtectedItems.map((it) => (
                <div
                  key={it.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => onOpenItem(it)}
                    className="flex items-center gap-2.5 min-w-0 text-left"
                  >
                    <ItemIcon item={it} size="sm" />
                    <div className="min-w-0">
                      <div className="truncate font-medium text-[var(--ink-primary)]">
                        {it.name}
                      </div>
                      <div className="font-mono text-[10.5px] text-[var(--ink-muted)]">
                        {formatShortHash(it.checksum_sha256, 14)}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === it.id}
                    onClick={() => verifyVaultItem(it.id)}
                    className="rounded-full bg-[var(--ok-bg)] text-[var(--ok)] px-3 py-1 text-[11px] font-medium hover:opacity-90 shrink-0"
                  >
                    {busyId === it.id ? "Checking…" : "Verify & Heal"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
