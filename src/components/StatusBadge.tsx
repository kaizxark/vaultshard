"use client";

import React from "react";

const STATUS_MAP: Record<
  string,
  { label: string; dot: string; bg: string; text: string; border: string }
> = {
  healthy: {
    label: "Healthy",
    dot: "bg-[var(--ok)]",
    bg: "bg-[var(--ok-bg)]",
    text: "text-[var(--ok)]",
    border: "border-[var(--ok-border)]",
  },
  active: {
    label: "Active",
    dot: "bg-[var(--ok)]",
    bg: "bg-[var(--ok-bg)]",
    text: "text-[var(--ok)]",
    border: "border-[var(--ok-border)]",
  },
  under_replicated: {
    label: "Under-Replicated",
    dot: "bg-[var(--warn)]",
    bg: "bg-[var(--warn-bg)]",
    text: "text-[var(--warn)]",
    border: "border-[var(--warn-border)]",
  },
  recovering: {
    label: "Recovering",
    dot: "bg-[var(--warn)]",
    bg: "bg-[var(--warn-bg)]",
    text: "text-[var(--warn)]",
    border: "border-[var(--warn-border)]",
  },
  degraded: {
    label: "Degraded",
    dot: "bg-[var(--warn)]",
    bg: "bg-[var(--warn-bg)]",
    text: "text-[var(--warn)]",
    border: "border-[var(--warn-border)]",
  },
  corrupted: {
    label: "Corrupted",
    dot: "bg-[var(--crit)]",
    bg: "bg-[var(--crit-bg)]",
    text: "text-[var(--crit)]",
    border: "border-[var(--crit-border)]",
  },
  offline: {
    label: "Offline",
    dot: "bg-[var(--crit)]",
    bg: "bg-[var(--crit-bg)]",
    text: "text-[var(--crit)]",
    border: "border-[var(--crit-border)]",
  },
  orphaned: {
    label: "Orphaned",
    dot: "bg-[var(--ink-muted)]",
    bg: "bg-[var(--bg-subtle)]",
    text: "text-[var(--ink-secondary)]",
    border: "border-[var(--border-hairline)]",
  },
};

export function StatusBadge({
  status,
  labelOverride,
}: {
  status: string;
  labelOverride?: string;
}) {
  const cfg = STATUS_MAP[status] ?? {
    label: status,
    dot: "bg-[var(--ink-muted)]",
    bg: "bg-[var(--bg-subtle)]",
    text: "text-[var(--ink-secondary)]",
    border: "border-[var(--border-hairline)]",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${cfg.bg} ${cfg.text} ${cfg.border}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {labelOverride ?? cfg.label}
    </span>
  );
}
