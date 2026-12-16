"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  UploadCloud,
  X,
} from "lucide-react";
import { formatBytes } from "@/lib/format";
import type { UploadQueueTask } from "@/lib/types";

interface UploadManagerProps {
  tasks: UploadQueueTask[];
  onClearDone: () => void;
}

export function UploadManager({ tasks, onClearDone }: UploadManagerProps) {
  const [collapsed, setCollapsed] = useState(false);

  if (tasks.length === 0) return null;

  const activeCount = tasks.filter(
    (t) => t.status !== "done" && t.status !== "error"
  ).length;
  const doneCount = tasks.filter((t) => t.status === "done").length;

  return (
    <div className="fixed bottom-24 lg:bottom-4 right-4 z-40 w-[340px] max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[var(--shadow-float)] overflow-hidden">
      <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
        <div className="text-[13px] font-semibold text-[var(--ink-primary)] flex items-center gap-2">
          {activeCount > 0 ? (
            <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[var(--ok)]" />
          )}
          <span>
            {activeCount > 0
              ? `Uploading ${activeCount} item${activeCount > 1 ? "s" : ""}`
              : `${doneCount} upload${doneCount === 1 ? "" : "s"} complete`}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[var(--ink-secondary)]"
            aria-label={collapsed ? "Expand uploads" : "Collapse uploads"}
          >
            {collapsed ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onClearDone}
            className="p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[var(--ink-secondary)]"
            aria-label="Close upload manager"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="max-h-60 overflow-y-auto divide-y divide-[var(--border-hairline)]">
          {tasks.map((task) => (
            <div key={task.id} className="px-4 py-2.5 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium truncate text-[var(--ink-primary)]">
                  {task.fileName}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-[var(--ink-muted)]">
                  {task.status === "done"
                    ? formatBytes(task.fileSize)
                    : task.status === "error"
                      ? "Failed"
                      : `${task.progress}%`}
                </span>
              </div>
              {task.status === "error" ? (
                <div className="flex items-center gap-1 text-[11px] text-[var(--crit)]">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{task.error}</span>
                </div>
              ) : (
                <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      task.status === "done" ? "bg-[var(--ok)]" : "bg-[var(--accent)]"
                    }`}
                    style={{ width: `${task.progress}%` }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function DragDropOverlay({
  visible,
  folderName,
}: {
  visible: boolean;
  folderName: string;
}) {
  if (!visible) return null;
  return (
    <div className="fixed inset-0 z-50 pointer-events-none bg-[var(--accent)]/10 backdrop-blur-[2px] border-4 border-dashed border-[var(--accent)] m-3 rounded-3xl flex items-center justify-center">
      <div className="rounded-2xl bg-[var(--bg-surface)] px-8 py-6 shadow-[var(--shadow-float)] border border-[var(--border-hairline)] flex flex-col items-center gap-2 text-center">
        <div className="w-12 h-12 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
          <UploadCloud className="w-6 h-6" />
        </div>
        <div className="text-base font-semibold text-[var(--ink-primary)]">
          Drop files or folders to upload
        </div>
        <div className="text-xs text-[var(--ink-secondary)]">
          Destination: <span className="font-semibold text-[var(--accent)]">{folderName}</span>
        </div>
      </div>
    </div>
  );
}
