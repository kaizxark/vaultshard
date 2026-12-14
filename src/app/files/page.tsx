"use client";

import React, { useMemo, useState } from "react";
import { Download, Eye, Search, Trash2 } from "lucide-react";
import { FileInspectorDrawer } from "@/components/FileInspectorDrawer";
import { ShellLayout } from "@/components/ShellLayout";
import { StatusBadge } from "@/components/StatusBadge";
import { UploadDropzone } from "@/components/UploadDropzone";
import { formatBytes, formatRelativeTime, formatShortHash } from "@/lib/format";
import { useCluster } from "@/lib/use-cluster";

export default function FilesPage() {
  const { snapshot, loading, error, auditing, refresh, runHealthAudit } = useCluster();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filteredFiles = useMemo(() => {
    return (snapshot?.files ?? []).filter((f) => {
      const matchesQuery =
        !search.trim() ||
        f.filename.toLowerCase().includes(search.toLowerCase()) ||
        (f.latest_checksum ?? "").toLowerCase().includes(search.toLowerCase());
      const matchesStatus = statusFilter === "all" || f.status === statusFilter;
      return matchesQuery && matchesStatus;
    });
  }, [snapshot?.files, search, statusFilter]);

  async function handleDelete(fileId: string, filename: string) {
    setDeletingId(fileId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/files/${fileId}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Delete failed.");
      if (selectedFileId === fileId) setSelectedFileId(null);
      setFeedback(`Deleted ${filename} and reclaimed chunk replicas.`);
      await refresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <ShellLayout
      title="Files, Versions & Secure Shares"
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

      {feedback && (
        <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs text-[var(--ink-primary)] flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="underline text-[var(--ink-muted)]"
          >
            Dismiss
          </button>
        </div>
      )}

      <UploadDropzone
        isDemoUser={snapshot?.currentUser.isDemo ?? true}
        onComplete={refresh}
      />

      <div
        className={`grid grid-cols-1 gap-5 items-start ${
          selectedFileId ? "xl:grid-cols-12" : ""
        }`}
      >
        <section
          className={`rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] ${
            selectedFileId ? "xl:col-span-6" : ""
          }`}
        >
          {/* Filter Bar */}
          <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search
                className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-2.5 top-1/2 -translate-y-1/2"
                strokeWidth={1.75}
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by filename or SHA-256 checksum…"
                className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] pl-8 pr-3 py-1.5 text-xs text-[var(--ink-primary)]"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
            >
              <option value="all">All Health States</option>
              <option value="healthy">Healthy</option>
              <option value="under_replicated">Under-Replicated</option>
              <option value="corrupted">Corrupted</option>
              <option value="degraded">Degraded</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--bg-rail)]/65 text-[var(--ink-secondary)] border-b border-[var(--border-hairline)]">
                  <th className="py-2 px-4 font-medium">Object</th>
                  <th className="py-2 px-3 font-medium">Size</th>
                  <th className="py-2 px-3 font-medium">Version</th>
                  <th className="py-2 px-3 font-medium">Replicas</th>
                  <th className="py-2 px-3 font-medium">Status</th>
                  <th className="py-2 px-4 font-medium text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {loading && !snapshot ? (
                  <tr>
                    <td colSpan={6} className="py-8 px-4 text-center text-[var(--ink-muted)]">
                      Loading distributed ledger…
                    </td>
                  </tr>
                ) : filteredFiles.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 px-4 text-center text-[var(--ink-muted)]">
                      No matching distributed files found.
                    </td>
                  </tr>
                ) : (
                  filteredFiles.map((file) => {
                    const active = selectedFileId === file.file_id;
                    return (
                      <tr
                        key={file.file_id}
                        className={
                          active
                            ? "bg-[var(--accent-soft)]/50"
                            : "hover:bg-[var(--bg-subtle)]"
                        }
                      >
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-[var(--ink-primary)] truncate max-w-[200px]">
                            {file.filename}
                          </div>
                          <div className="font-mono text-[11px] text-[var(--ink-muted)]">
                            {formatShortHash(file.latest_checksum, 14)} ·{" "}
                            {formatRelativeTime(file.updated_at)}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-[var(--ink-secondary)]">
                          {formatBytes(file.file_size)}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-[var(--ink-secondary)]">
                          v{file.current_version}
                          {(file.versions?.length ?? 1) > 1
                            ? ` (${file.versions?.length})`
                            : ""}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-[var(--ink-secondary)]">
                          {file.active_replicas ?? 0}/{file.expected_replicas ?? 0}
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusBadge status={file.status} />
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedFileId(file.file_id)}
                              className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[11.5px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent)]"
                            >
                              <Eye className="w-3 h-3" strokeWidth={1.75} />
                              <span>Inspect</span>
                            </button>
                            <a
                              href={`/api/files/${file.file_id}/download`}
                              className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 text-[11.5px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent)]"
                              title="Download & verify SHA-256"
                              aria-label={`Download ${file.filename}`}
                            >
                              <Download className="w-3 h-3" strokeWidth={1.75} />
                            </a>
                            <button
                              type="button"
                              disabled={deletingId === file.file_id}
                              onClick={() => handleDelete(file.file_id, file.filename)}
                              className="inline-flex items-center gap-1 rounded border border-[var(--crit-border)] bg-[var(--crit-bg)] px-2 py-1 text-[11.5px] text-[var(--crit)] hover:bg-red-100 disabled:opacity-50"
                              title="Delete file and all chunk replicas"
                              aria-label={`Delete ${file.filename}`}
                            >
                              <Trash2 className="w-3 h-3" strokeWidth={1.75} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {selectedFileId && (
          <div className="xl:col-span-6">
            <FileInspectorDrawer
              fileId={selectedFileId}
              isDemoUser={snapshot?.currentUser.isDemo ?? true}
              onClose={() => setSelectedFileId(null)}
              onMutated={refresh}
            />
          </div>
        )}
      </div>
    </ShellLayout>
  );
}
