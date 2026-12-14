"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import { Download, Lock, ShieldCheck, ShieldOff } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { formatBytes } from "@/lib/format";

interface ShareMeta {
  active: boolean;
  unavailableReason: string | null;
  requiresPassword: boolean;
  expiresAt: string | null;
  maxDownloads: number | null;
  downloadCount: number;
  file: {
    filename: string;
    mime_type: string;
    file_size: number;
    version_number: number;
    file_checksum: string;
    status: string;
  } | null;
}

export default function PublicSharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const [meta, setMeta] = useState<ShareMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [password, setPassword] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadMeta() {
    setLoading(true);
    try {
      const res = await fetch(`/api/shares/public/${token}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Share link not found.");
      setMeta(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Share unavailable.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadMeta();
  }, [token]);

  async function handleDownload(e: React.FormEvent) {
    e.preventDefault();
    setDownloading(true);
    setError(null);
    try {
      const res = await fetch(`/api/shares/public/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || "Failed to download file.");
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = meta?.file?.filename || "vaultshard-file";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      await loadMeta();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Download failed.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] bg-[var(--bg-rail)]/65 flex items-center justify-between">
          <Link
            href="/"
            className="text-sm font-semibold text-[var(--ink-primary)] no-underline"
          >
            VaultShard Secure Transfer
          </Link>
          {meta && (
            <StatusBadge
              status={meta.active ? "active" : "offline"}
              labelOverride={meta.active ? "Active Link" : "Unavailable"}
            />
          )}
        </div>

        <div className="p-5 space-y-4">
          {loading ? (
            <div className="py-6 text-center text-xs text-[var(--ink-muted)]">
              Verifying share token…
            </div>
          ) : !meta ? (
            <div className="rounded border border-[var(--crit-border)] bg-[var(--crit-bg)] p-3 text-xs text-[var(--crit)]">
              {error || "Share link does not exist."}
            </div>
          ) : (
            <>
              {meta.file && (
                <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--ink-primary)] truncate">
                      {meta.file.filename}
                    </span>
                    <span className="font-mono text-xs text-[var(--ink-secondary)]">
                      v{meta.file.version_number}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-[var(--ink-secondary)] tabular-nums">
                    {formatBytes(meta.file.file_size)} · Downloads: {meta.downloadCount}
                    {meta.maxDownloads ? `/${meta.maxDownloads}` : ""}
                  </div>
                  {meta.file.file_checksum && (
                    <div className="text-[11px] font-mono text-[var(--ink-muted)] break-all">
                      SHA-256: {meta.file.file_checksum}
                    </div>
                  )}
                </div>
              )}

              {!meta.active ? (
                <div className="rounded border border-[var(--crit-border)] bg-[var(--crit-bg)] p-3 flex items-start gap-2 text-xs text-[var(--crit)]">
                  <ShieldOff className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                  <span>{meta.unavailableReason}</span>
                </div>
              ) : (
                <form onSubmit={handleDownload} className="space-y-3">
                  {meta.requiresPassword && (
                    <label className="block space-y-1 text-xs">
                      <span className="flex items-center gap-1.5 font-medium text-[var(--ink-secondary)]">
                        <Lock className="w-3.5 h-3.5" strokeWidth={1.75} />
                        Share Password Required
                      </span>
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter password to decrypt download"
                        className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--ink-primary)]"
                      />
                    </label>
                  )}

                  {error && (
                    <div className="rounded border border-[var(--crit-border)] bg-[var(--crit-bg)] p-2.5 text-xs text-[var(--crit)]">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={downloading}
                    className="w-full inline-flex items-center justify-center gap-2 rounded bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>
                      {downloading
                        ? "Reconstructing & Verifying SHA-256…"
                        : "Verify Checksum & Download"}
                    </span>
                  </button>

                  <div className="flex items-center justify-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[var(--ok)]" strokeWidth={1.75} />
                    <span>Chunks verified across healthy replicas on retrieval</span>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
