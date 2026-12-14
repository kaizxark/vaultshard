"use client";

import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, FileUp, Loader2, ShieldCheck } from "lucide-react";
import { uploadFileInChunks, type ChunkUploadProgress } from "@/lib/client-chunker";
import { formatBytes, formatShortHash } from "@/lib/format";

interface UploadDropzoneProps {
  existingFileId?: string | null;
  existingFilename?: string | null;
  isDemoUser: boolean;
  onComplete: () => Promise<void> | void;
}

export function UploadDropzone({
  existingFileId,
  existingFilename,
  isDemoUser,
  onComplete,
}: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [replicationFactor, setReplicationFactor] = useState<number>(2);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("vaultshard_rep");
      if (saved && ["2", "3", "4"].includes(saved)) {
        setReplicationFactor(Number(saved));
      }
    } catch {
      // Ignore
    }
    const handler = (ev: Event) => {
      const val = (ev as CustomEvent<number>).detail;
      if (val >= 2 && val <= 4) setReplicationFactor(val);
    };
    window.addEventListener("vaultshard:rep-change", handler);
    return () => window.removeEventListener("vaultshard:rep-change", handler);
  }, []);
  const [chunkSizeBytes, setChunkSizeBytes] = useState<number>(262144);
  const [versionNotes, setVersionNotes] = useState("");
  const [isPublicDemo, setIsPublicDemo] = useState(isDemoUser);
  const [progress, setProgress] = useState<ChunkUploadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const busy =
    progress !== null && progress.phase !== "done" && progress.phase !== "error";

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);

    try {
      await uploadFileInChunks({
        file,
        chunkSizeBytes,
        replicationFactor,
        existingFileId,
        versionNotes: versionNotes.trim() || null,
        isPublicDemo: isDemoUser ? true : isPublicDemo,
        onProgress: setProgress,
      });
      setVersionNotes("");
      await onComplete();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload failed.";
      setError(msg);
      setProgress((prev) => (prev ? { ...prev, phase: "error", error: msg } : null));
    }
  }

  return (
    <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
      <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
            {existingFileId
              ? `Upload New Version for ${existingFilename}`
              : "Chunked File Ingest"}
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
            Slices payload in-browser, computes SHA-256 digests, and distributes weighted replicas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
            <span>Replication</span>
            <select
              value={replicationFactor}
              onChange={(e) => setReplicationFactor(Number(e.target.value))}
              disabled={busy}
              className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-xs text-[var(--ink-primary)]"
            >
              <option value={2}>R=2 (Dual)</option>
              <option value={3}>R=3 (Quorum)</option>
              <option value={4}>R=4 (Full)</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
            <span>Chunk</span>
            <select
              value={chunkSizeBytes}
              onChange={(e) => setChunkSizeBytes(Number(e.target.value))}
              disabled={busy}
              className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-xs text-[var(--ink-primary)]"
            >
              <option value={131072}>128 KB</option>
              <option value={262144}>256 KB</option>
              <option value={524288}>512 KB</option>
            </select>
          </label>

          {!isDemoUser && !existingFileId && (
            <label className="flex items-center gap-1.5 text-[var(--ink-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isPublicDemo}
                onChange={(e) => setIsPublicDemo(e.target.checked)}
                disabled={busy}
                className="accent-[var(--accent)]"
              />
              <span>Shared Cluster</span>
            </label>
          )}
        </div>
      </div>

      <div className="p-4 space-y-3">
        {existingFileId && (
          <input
            type="text"
            value={versionNotes}
            onChange={(e) => setVersionNotes(e.target.value)}
            placeholder="Optional version note (e.g. Updated schema or binary patch)"
            className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs text-[var(--ink-primary)]"
          />
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => !busy && inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !busy) {
              inputRef.current?.click();
            }
          }}
          className={`rounded border border-dashed px-4 py-5 text-center transition-colors cursor-pointer ${
            dragOver
              ? "border-[var(--accent)] bg-[var(--accent-soft)]"
              : "border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:border-[var(--accent)]"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            onChange={(e) => {
              handleFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <div className="flex flex-col items-center gap-1.5">
            {busy ? (
              <Loader2 className="w-5 h-5 text-[var(--accent)] animate-spin" strokeWidth={1.75} />
            ) : (
              <FileUp className="w-5 h-5 text-[var(--accent)]" strokeWidth={1.75} />
            )}
            <div className="text-[13px] font-medium text-[var(--ink-primary)]">
              {busy
                ? `Uploading ${progress?.filename} (${progress?.completedChunks}/${progress?.totalChunks} chunks)`
                : "Drop a file here or click to select (up to 25 MB)"}
            </div>
            <div className="text-xs text-[var(--ink-muted)] font-mono">
              {formatBytes(chunkSizeBytes)} chunks · SHA-256 verified · R={replicationFactor} nodes
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded border border-[var(--crit-border)] bg-[var(--crit-bg)] px-3 py-2 text-xs text-[var(--crit)]">
            {error}
          </div>
        )}

        {progress && progress.phase !== "error" && (
          <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-[var(--ink-primary)]">
                {progress.phase === "done" ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--ok)]" strokeWidth={1.75} />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent)]" strokeWidth={1.75} />
                )}
                {progress.phase === "done"
                  ? `Distributed ${progress.filename} (${progress.totalChunks} chunks verified)`
                  : `Stage: ${progress.phase} (${progress.completedChunks}/${progress.totalChunks})`}
              </span>
              <span className="font-mono text-[11px] text-[var(--ink-secondary)] tabular-nums">
                {Math.round(
                  (progress.completedChunks / Math.max(1, progress.totalChunks)) * 100
                )}
                %
              </span>
            </div>

            <div className="h-1.5 w-full rounded-full bg-[var(--border-hairline)] overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  progress.phase === "done" ? "bg-[var(--ok)]" : "bg-[var(--accent)]"
                }`}
                style={{
                  width: `${Math.round(
                    (progress.completedChunks / Math.max(1, progress.totalChunks)) * 100
                  )}%`,
                }}
              />
            </div>

            {progress.lastPlacements.length > 0 && (
              <div className="max-h-28 overflow-y-auto space-y-1 pt-1">
                {progress.lastPlacements.slice(-4).map((p) => (
                  <div
                    key={p.chunkIndex}
                    className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--ink-secondary)]"
                  >
                    <span>
                      chunk#{p.chunkIndex} · {formatShortHash(p.checksum, 14)}
                    </span>
                    <span className="text-[var(--ink-primary)]">
                      → {p.nodes.map((n) => `${n.node_id}(${n.role[0]})`).join(", ")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
