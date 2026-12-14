"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Copy,
  Download,
  History,
  Layers,
  Link2,
  Loader2,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import type { ChunkReplica, FileChunk, FileVersion, ShareLink, VaultFile } from "@/lib/types";
import { formatBytes, formatRelativeTime, formatShortHash } from "@/lib/format";
import { StatusBadge } from "./StatusBadge";
import { UploadDropzone } from "./UploadDropzone";

interface FileDetailsPayload {
  file: VaultFile;
  versions: FileVersion[];
  selectedVersion: FileVersion | null;
  chunks: Array<FileChunk & { replicas: ChunkReplica[] }>;
  shares: ShareLink[];
}

interface FileInspectorDrawerProps {
  fileId: string | null;
  isDemoUser: boolean;
  onClose: () => void;
  onMutated: () => Promise<void> | void;
}

export function FileInspectorDrawer({
  fileId,
  isDemoUser,
  onClose,
  onMutated,
}: FileInspectorDrawerProps) {
  const [tab, setTab] = useState<"chunks" | "versions" | "shares">("chunks");
  const [details, setDetails] = useState<FileDetailsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(
    null
  );

  // Share creation form state
  const [sharePassword, setSharePassword] = useState("");
  const [shareHours, setShareHours] = useState("24");
  const [shareMaxDl, setShareMaxDl] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadDetails = useCallback(
    async (version?: number) => {
      if (!fileId) return;
      setLoading(true);
      try {
        const qs = version ? `?version=${version}` : "";
        const res = await fetch(`/api/files/${fileId}${qs}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load file details.");
        setDetails(json);
      } catch (err) {
        setMessage({
          kind: "err",
          text: err instanceof Error ? err.message : "Failed to inspect file.",
        });
      } finally {
        setLoading(false);
      }
    },
    [fileId]
  );

  useEffect(() => {
    setMessage(null);
    setDetails(null);
    if (fileId) loadDetails();
  }, [fileId, loadDetails]);

  if (!fileId) return null;

  async function handleCorruptReplica(replicaId: string) {
    setActionBusy(replicaId);
    setMessage(null);
    try {
      const res = await fetch(`/api/replicas/${replicaId}/corrupt`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Bit-rot injection failed.");
      setMessage({
        kind: "ok",
        text: `Physical byte mutation written to ${json.nodeId} chunk #${json.chunkIndex}. Run Audit & Heal or Download to watch SHA-256 detect and repair it.`,
      });
      await loadDetails(details?.selectedVersion?.version_number);
      await onMutated();
    } catch (err) {
      setMessage({
        kind: "err",
        text: err instanceof Error ? err.message : "Operation failed.",
      });
    } finally {
      setActionBusy(null);
    }
  }

  async function handleVersionAction(
    action: "restore" | "delete",
    versionNumber: number
  ) {
    setActionBusy(`${action}-${versionNumber}`);
    setMessage(null);
    try {
      const res = await fetch(`/api/files/${fileId}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, versionNumber }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Version update failed.");
      setMessage({
        kind: "ok",
        text:
          action === "restore"
            ? `Active version switched to v${versionNumber}.`
            : `Removed version v${versionNumber} and reclaimed chunk storage.`,
      });
      await loadDetails();
      await onMutated();
    } catch (err) {
      setMessage({
        kind: "err",
        text: err instanceof Error ? err.message : "Operation failed.",
      });
    } finally {
      setActionBusy(null);
    }
  }

  async function handleCreateShare(e: React.FormEvent) {
    e.preventDefault();
    setActionBusy("create-share");
    setMessage(null);
    try {
      const res = await fetch("/api/shares", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileId,
          versionId: details?.selectedVersion?.version_id ?? null,
          expiresInHours: Number(shareHours) > 0 ? Number(shareHours) : null,
          password: sharePassword.trim() || null,
          maxDownloads: shareMaxDl.trim() ? Number(shareMaxDl) : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to generate share link.");
      setSharePassword("");
      setShareMaxDl("");
      setMessage({ kind: "ok", text: "Secure share link generated." });
      await loadDetails(details?.selectedVersion?.version_number);
      await onMutated();
    } catch (err) {
      setMessage({
        kind: "err",
        text: err instanceof Error ? err.message : "Failed to create share link.",
      });
    } finally {
      setActionBusy(null);
    }
  }

  async function handleRevokeShare(shareId: string) {
    setActionBusy(shareId);
    setMessage(null);
    try {
      const res = await fetch(`/api/shares/${shareId}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Revoke failed.");
      await loadDetails(details?.selectedVersion?.version_number);
      await onMutated();
    } catch (err) {
      setMessage({
        kind: "err",
        text: err instanceof Error ? err.message : "Revoke failed.",
      });
    } finally {
      setActionBusy(null);
    }
  }

  function copyShareUrl(shareId: string, token: string) {
    const url = `${window.location.origin}/s/${token}`;
    navigator.clipboard.writeText(url);
    setCopiedId(shareId);
    setTimeout(() => setCopiedId(null), 1800);
  }

  return (
    <aside className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-col">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-[var(--ink-primary)] truncate">
              {details?.file.filename ?? "Loading file…"}
            </h2>
            {details && (
              <StatusBadge status={details.file.status} />
            )}
          </div>
          {details?.selectedVersion && (
            <div className="text-[11.5px] font-mono text-[var(--ink-muted)] mt-1 truncate">
              v{details.selectedVersion.version_number} ·{" "}
              {formatBytes(details.selectedVersion.file_size)} · SHA-256{" "}
              {formatShortHash(details.selectedVersion.file_checksum, 18)}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded border border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          aria-label="Close inspector"
        >
          <X className="w-4 h-4" strokeWidth={1.75} />
        </button>
      </div>

      {/* Tabs */}
      <div className="px-4 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center gap-1">
        {(
          [
            { id: "chunks", label: "Chunks & Replicas", icon: Layers },
            { id: "versions", label: "Versions", icon: History },
            { id: "shares", label: "Share Links", icon: Link2 },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
                active
                  ? "border-[var(--accent)] text-[var(--accent)]"
                  : "border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {message && (
        <div
          className={`mx-4 mt-3 rounded border px-3 py-2 text-xs ${
            message.kind === "ok"
              ? "border-[var(--ok-border)] bg-[var(--ok-bg)] text-[var(--ok)]"
              : "border-[var(--crit-border)] bg-[var(--crit-bg)] text-[var(--crit)]"
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="p-4 space-y-4 overflow-y-auto max-h-[680px]">
        {loading && !details ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs text-[var(--ink-muted)]">
            <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
            <span>Loading distributed metadata…</span>
          </div>
        ) : details ? (
          <>
            {tab === "chunks" && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--ink-secondary)]">
                    Showing {details.chunks.length} chunk(s) for{" "}
                    <strong className="font-mono text-[var(--ink-primary)]">
                      v{details.selectedVersion?.version_number}
                    </strong>{" "}
                    (Target R={details.file.replication_factor})
                  </span>
                  <a
                    href={`/api/files/${details.file.file_id}/download?version=${details.selectedVersion?.version_number ?? details.file.current_version}`}
                    className="inline-flex items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--accent)]"
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Verify &amp; Download
                  </a>
                </div>

                {details.chunks.map((chunk) => (
                  <div
                    key={chunk.chunk_id}
                    className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-[var(--ink-primary)]">
                        Chunk #{chunk.chunk_index} ({formatBytes(chunk.chunk_size)})
                      </span>
                      <span className="font-mono text-[11px] text-[var(--ink-secondary)] break-all">
                        SHA-256: {chunk.checksum}
                      </span>
                    </div>

                    <div className="divide-y divide-[var(--border-hairline)] rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                      {chunk.replicas.map((rep) => (
                        <div
                          key={rep.replica_id}
                          className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono font-medium text-[var(--ink-primary)]">
                              {rep.node_id}
                            </span>
                            <span className="rounded bg-[var(--bg-rail)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--ink-secondary)]">
                              {rep.replica_role}
                            </span>
                            <StatusBadge status={rep.replica_status} />
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="hidden sm:inline font-mono text-[11px] text-[var(--ink-muted)] truncate max-w-[180px]">
                              {rep.storage_key.split("/").slice(-1)[0]}
                            </span>
                            <button
                              type="button"
                              disabled={actionBusy === rep.replica_id}
                              onClick={() => handleCorruptReplica(rep.replica_id)}
                              title="Simulate physical bit-rot by mutating stored chunk bytes"
                              className="inline-flex items-center gap-1 rounded border border-[var(--warn-border)] bg-[var(--warn-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--warn)] hover:bg-amber-100 disabled:opacity-50"
                            >
                              <AlertTriangle className="w-3 h-3" strokeWidth={1.75} />
                              <span>
                                {actionBusy === rep.replica_id
                                  ? "Mutating…"
                                  : "Inject Bit-Rot"}
                              </span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tab === "versions" && (
              <div className="space-y-4">
                <UploadDropzone
                  existingFileId={details.file.file_id}
                  existingFilename={details.file.filename}
                  isDemoUser={isDemoUser}
                  onComplete={async () => {
                    await loadDetails();
                    await onMutated();
                  }}
                />

                <div className="rounded border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
                  {details.versions.map((ver) => {
                    const isCurrent = ver.version_number === details.file.current_version;
                    return (
                      <div
                        key={ver.version_id}
                        className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-[var(--ink-primary)]">
                              v{ver.version_number}
                            </span>
                            {isCurrent && (
                              <span className="rounded border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--accent)]">
                                Active
                              </span>
                            )}
                            <span className="font-mono text-[var(--ink-secondary)]">
                              {formatBytes(ver.file_size)} · {ver.chunk_count} chunks
                            </span>
                          </div>
                          <div className="text-[11.5px] text-[var(--ink-secondary)] truncate">
                            {ver.notes || "Snapshot"} · {formatRelativeTime(ver.created_at)}
                          </div>
                          <div className="font-mono text-[11px] text-[var(--ink-muted)] truncate">
                            SHA-256 {formatShortHash(ver.file_checksum, 24)}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              loadDetails(ver.version_number);
                              setTab("chunks");
                            }}
                            className="rounded border border-[var(--border-hairline)] px-2 py-1 text-[11.5px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                          >
                            Chunks
                          </button>
                          <a
                            href={`/api/files/${details.file.file_id}/download?version=${ver.version_number}`}
                            className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] px-2 py-1 text-[11.5px] text-[var(--ink-primary)] hover:border-[var(--accent)]"
                          >
                            <Download className="w-3 h-3" strokeWidth={1.75} />
                            DL
                          </a>
                          {!isCurrent && (
                            <button
                              type="button"
                              disabled={actionBusy === `restore-${ver.version_number}`}
                              onClick={() =>
                                handleVersionAction("restore", ver.version_number)
                              }
                              className="inline-flex items-center gap-1 rounded border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-2 py-1 text-[11.5px] font-medium text-[var(--accent)]"
                            >
                              <RotateCcw className="w-3 h-3" strokeWidth={1.75} />
                              Restore
                            </button>
                          )}
                          {details.versions.length > 1 && (
                            <button
                              type="button"
                              disabled={actionBusy === `delete-${ver.version_number}`}
                              onClick={() =>
                                handleVersionAction("delete", ver.version_number)
                              }
                              className="inline-flex items-center gap-1 rounded border border-[var(--crit-border)] bg-[var(--crit-bg)] px-2 py-1 text-[11.5px] text-[var(--crit)]"
                              title="Delete version and reclaim chunk storage"
                            >
                              <Trash2 className="w-3 h-3" strokeWidth={1.75} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === "shares" && (
              <div className="space-y-4">
                <form
                  onSubmit={handleCreateShare}
                  className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 space-y-3"
                >
                  <div className="text-xs font-semibold text-[var(--ink-primary)]">
                    Issue Temporary Share Link
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <label className="space-y-1">
                      <span className="text-[var(--ink-muted)] block">Expires</span>
                      <select
                        value={shareHours}
                        onChange={(e) => setShareHours(e.target.value)}
                        className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1.5"
                      >
                        <option value="1">1 hour</option>
                        <option value="24">24 hours</option>
                        <option value="168">7 days</option>
                        <option value="0">No expiry</option>
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-[var(--ink-muted)] block">
                        Password (optional)
                      </span>
                      <input
                        type="password"
                        value={sharePassword}
                        onChange={(e) => setSharePassword(e.target.value)}
                        placeholder="Leave blank for open"
                        className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1.5"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="text-[var(--ink-muted)] block">Max downloads</span>
                      <input
                        type="number"
                        min={1}
                        value={shareMaxDl}
                        onChange={(e) => setShareMaxDl(e.target.value)}
                        placeholder="Unlimited"
                        className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1.5 font-mono"
                      />
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={actionBusy === "create-share"}
                    className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                  >
                    <Link2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>
                      {actionBusy === "create-share" ? "Issuing…" : "Generate Share URL"}
                    </span>
                  </button>
                </form>

                <div className="rounded border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
                  {details.shares.length === 0 ? (
                    <div className="p-4 text-xs text-[var(--ink-muted)]">
                      No share links created for this file yet.
                    </div>
                  ) : (
                    details.shares.map((s) => (
                      <div
                        key={s.share_id}
                        className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[var(--ink-primary)] truncate">
                              /s/{s.token.slice(0, 14)}…
                            </span>
                            {s.revoked ? (
                              <StatusBadge status="offline" labelOverride="Revoked" />
                            ) : (
                              <StatusBadge status="active" labelOverride="Active" />
                            )}
                            {s.has_password && (
                              <span className="rounded bg-[var(--bg-rail)] px-1.5 py-0.5 text-[10.5px] font-mono text-[var(--ink-secondary)]">
                                Password
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-[var(--ink-muted)]">
                            Downloads: {s.download_count}
                            {s.max_downloads ? `/${s.max_downloads}` : ""} ·{" "}
                            {s.expires_at
                              ? `Expires ${new Date(s.expires_at).toLocaleString()}`
                              : "No expiration"}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => copyShareUrl(s.share_id, s.token)}
                            className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] px-2 py-1 text-[11.5px] text-[var(--ink-primary)] hover:border-[var(--accent)]"
                          >
                            <Copy className="w-3 h-3" strokeWidth={1.75} />
                            <span>{copiedId === s.share_id ? "Copied" : "Copy"}</span>
                          </button>
                          {!s.revoked && (
                            <button
                              type="button"
                              disabled={actionBusy === s.share_id}
                              onClick={() => handleRevokeShare(s.share_id)}
                              className="rounded border border-[var(--crit-border)] bg-[var(--crit-bg)] px-2 py-1 text-[11.5px] text-[var(--crit)] hover:bg-red-100"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </>
        ) : null}
      </div>
    </aside>
  );
}
