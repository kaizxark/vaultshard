"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  BookmarkPlus,
  Download,
  Lock,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";
import { ItemIcon } from "@/components/ItemIcon";
import { VaultCodeEditor } from "@/components/editors/VaultCodeEditor";
import { VaultDocEditor } from "@/components/editors/VaultDocEditor";
import { VaultSheetEditor } from "@/components/editors/VaultSheetEditor";
import { formatBytes, formatRelativeTime, getItemVisualKind } from "@/lib/format";
import type { DriveItem, ItemComment, ShareRole } from "@/lib/types";

interface ShareResponse {
  requiresPassword: boolean;
  share: {
    id?: string;
    token: string;
    accessRole: ShareRole;
    allowDownload: boolean;
    expiresAt: string | null;
    maxDownloads: number | null;
    downloadCount: number;
  };
  ownerName: string;
  rootItem?: { id: string; name: string; item_type: string };
  item: DriveItem;
  children?: DriveItem[];
  previewUrl?: string | null;
  inlineContent?: string | null;
  comments?: ItemComment[];
}

export default function PublicSharePage() {
  const params = useParams<{ token: string }>();
  const token = params.token;

  const [data, setData] = useState<ShareResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [unlockedPassword, setUnlockedPassword] = useState<string | undefined>(undefined);
  const [activeChildId, setActiveChildId] = useState<string | null>(null);
  const [commentBody, setCommentBody] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const loadShare = useCallback(
    async (childId?: string | null, pwd?: string) => {
      setLoading(true);
      setError(null);
      try {
        if (pwd !== undefined) {
          const res = await fetch(`/api/shares/public/${token}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "unlock", password: pwd, itemId: childId }),
          });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || "Failed to unlock share.");
          setData(json);
        } else {
          const q = childId ? `?itemId=${encodeURIComponent(childId)}` : "";
          const res = await fetch(`/api/shares/public/${token}${q}`, { cache: "no-store" });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || "Share link unavailable.");
          setData(json);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load shared link.");
      } finally {
        setLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/shares/public/${token}`, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Share link unavailable.");
        return json;
      })
      .then((json) => {
        if (!cancelled) setData(json);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load shared link.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setUnlockedPassword(password);
    await loadShare(activeChildId, password);
  }

  async function handleDownload(targetItemId?: string) {
    const res = await fetch(`/api/shares/public/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "download",
        password: unlockedPassword,
        itemId: targetItemId ?? data?.item.id,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setToast(json.error || "Download failed.");
      return;
    }
    window.location.href = json.downloadUrl;
  }

  async function handleSaveToDrive() {
    const res = await fetch(`/api/shares/public/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save-copy",
        password: unlockedPassword,
        itemId: data?.item.id,
      }),
    });
    const json = await res.json();
    setToast(res.ok ? "Saved a copy to your VaultShard Drive!" : json.error || "Save failed.");
  }

  async function handleComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentBody.trim()) return;
    const res = await fetch(`/api/shares/public/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "comment",
        password: unlockedPassword,
        itemId: data?.item.id,
        commentBody: commentBody.trim(),
      }),
    });
    if (res.ok) {
      setCommentBody("");
      await loadShare(activeChildId, unlockedPassword);
    }
  }

  async function handleEditSave(content: string, plainText: string) {
    const res = await fetch(`/api/shares/public/${token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "edit",
        password: unlockedPassword,
        itemId: data?.item.id,
        content,
        plainText,
      }),
    });
    setToast(res.ok ? "Changes saved to shared file!" : "Failed to save changes.");
  }

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-[var(--bg-shell)] flex items-center justify-center text-sm text-[var(--ink-muted)]">
        Opening shared VaultShard item…
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="min-h-screen bg-[var(--bg-shell)] flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center space-y-3 shadow-[var(--shadow-card)]">
          <div className="text-base font-semibold text-[var(--crit)]">
            Shared link unavailable
          </div>
          <p className="text-xs text-[var(--ink-secondary)]">{error}</p>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white"
          >
            Go to VaultShard Drive
          </Link>
        </div>
      </div>
    );
  }

  if (!data) return null;

  if (data.requiresPassword) {
    return (
      <div className="min-h-screen bg-[var(--bg-shell)] flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlock}
          className="max-w-sm w-full rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 space-y-4 shadow-[var(--shadow-card)]"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-full bg-[var(--warn-bg)] text-[var(--warn)] flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{data.item.name}</div>
              <div className="text-xs text-[var(--ink-muted)]">
                Shared by {data.ownerName}
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-lg bg-[var(--crit-bg)] text-[var(--crit)] px-3 py-2 text-xs">
              {error}
            </div>
          )}

          <input
            autoFocus
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter share password…"
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
          />

          <button
            type="submit"
            className="w-full rounded-full bg-[var(--accent)] py-2.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            Unlock shared item
          </button>
        </form>
      </div>
    );
  }

  const activeItem = data.item;
  const kind = getItemVisualKind(activeItem);
  const canEdit = data.share.accessRole === "editor";
  const canComment =
    data.share.accessRole === "commenter" || data.share.accessRole === "editor";

  return (
    <div className="min-h-screen bg-[var(--bg-shell)] text-[var(--ink-primary)] flex flex-col">
      {/* Header */}
      <header className="h-14 px-4 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] hover:underline shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">VaultShard Drive</span>
          </Link>
          <span className="text-[var(--border-strong)]">/</span>
          <ItemIcon item={activeItem} size="sm" />
          <span className="text-sm font-semibold truncate">{activeItem.name}</span>
          <span className="hidden md:inline rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-2 py-0.5 text-[11px] capitalize">
            {data.share.accessRole}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeChildId && data.rootItem && (
            <button
              type="button"
              onClick={() => {
                setActiveChildId(null);
                loadShare(null, unlockedPassword);
              }}
              className="rounded-full border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
            >
              Back to {data.rootItem.name}
            </button>
          )}
          {activeItem.item_type !== "folder" && (
            <>
              <button
                type="button"
                onClick={handleSaveToDrive}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Save to My Drive</span>
              </button>
              {data.share.allowDownload && (
                <button
                  type="button"
                  onClick={() => handleDownload(activeItem.id)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
              )}
            </>
          )}
        </div>
      </header>

      {toast && (
        <div className="bg-[var(--ok-bg)] text-[var(--ok)] px-4 py-2 text-xs font-medium text-center border-b border-[var(--border-hairline)]">
          {toast}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto flex flex-col lg:flex-row gap-5">
        <div className="flex-1 min-w-0">
          {activeItem.item_type === "folder" ? (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden shadow-[var(--shadow-card)]">
              <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between text-xs">
                <span className="font-semibold">Shared folder contents</span>
                <span className="text-[var(--ink-muted)]">Shared by {data.ownerName}</span>
              </div>
              {(data.children ?? []).length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--ink-muted)]">
                  This shared folder is empty.
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-hairline)]">
                  {(data.children ?? []).map((ch) => (
                    <div
                      key={ch.id}
                      onClick={() => {
                        setActiveChildId(ch.id);
                        loadShare(ch.id, unlockedPassword);
                      }}
                      className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[var(--bg-hover)] cursor-pointer text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ItemIcon item={ch} size="md" />
                        <span className="font-medium truncate">{ch.name}</span>
                      </div>
                      <div className="flex items-center gap-3 text-[var(--ink-muted)] shrink-0">
                        <span className="font-mono">
                          {ch.item_type === "folder" ? "Folder" : formatBytes(ch.size_bytes)}
                        </span>
                        <span>{formatRelativeTime(ch.updated_at)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : kind === "doc" && data.inlineContent !== null && data.inlineContent !== undefined ? (
            <div className="h-[78vh]">
              <VaultDocEditor
                key={activeItem.id}
                filename={activeItem.name}
                initialRaw={data.inlineContent}
                readOnly={!canEdit}
                onSave={handleEditSave}
              />
            </div>
          ) : kind === "sheet" && data.inlineContent !== null && data.inlineContent !== undefined ? (
            <div className="h-[78vh]">
              <VaultSheetEditor
                key={activeItem.id}
                filename={activeItem.name}
                initialRaw={data.inlineContent}
                readOnly={!canEdit}
                isCsv={activeItem.extension?.toLowerCase() === "csv"}
                onSave={handleEditSave}
              />
            </div>
          ) : (kind === "code" || kind === "text") && data.inlineContent !== null && data.inlineContent !== undefined ? (
            <div className="h-[78vh]">
              <VaultCodeEditor
                key={activeItem.id}
                filename={activeItem.name}
                extension={activeItem.extension || "txt"}
                initialRaw={data.inlineContent}
                readOnly={!canEdit}
                onSave={handleEditSave}
              />
            </div>
          ) : kind === "image" && data.previewUrl ? (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 flex items-center justify-center min-h-[60vh]">
              <img
                src={data.previewUrl}
                alt={activeItem.name}
                className="max-h-[72vh] max-w-full object-contain rounded-lg"
              />
            </div>
          ) : kind === "pdf" && data.previewUrl ? (
            <iframe
              src={data.previewUrl}
              title={activeItem.name}
              className="w-full h-[78vh] rounded-2xl border border-[var(--border-hairline)] bg-white"
            />
          ) : kind === "video" && data.previewUrl ? (
            <video
              src={data.previewUrl}
              controls
              className="w-full max-h-[75vh] rounded-2xl bg-black"
            />
          ) : kind === "audio" && data.previewUrl ? (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 flex flex-col items-center gap-4">
              <ItemIcon item={activeItem} size="xl" />
              <audio src={data.previewUrl} controls className="w-full max-w-md" />
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center space-y-4">
              <div className="flex justify-center">
                <ItemIcon item={activeItem} size="xl" />
              </div>
              <div>
                <div className="text-base font-semibold">{activeItem.name}</div>
                <div className="text-xs text-[var(--ink-muted)] mt-1">
                  {formatBytes(activeItem.size_bytes)} · Shared by {data.ownerName}
                </div>
              </div>
              {data.share.allowDownload && (
                <button
                  type="button"
                  onClick={() => handleDownload(activeItem.id)}
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white"
                >
                  <Download className="w-4 h-4" />
                  <span>Download file</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Share Metadata & Comments Sidebar */}
        <aside className="w-full lg:w-76 shrink-0 space-y-4">
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-xs space-y-2.5 shadow-[var(--shadow-card)]">
            <div className="font-semibold text-sm flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[var(--ok)]" />
              <span>Shared Link Info</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--ink-muted)]">Owner</span>
              <span className="font-medium">{data.ownerName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--ink-muted)]">Downloads</span>
              <span className="font-mono">
                {data.share.downloadCount}
                {data.share.maxDownloads ? `/${data.share.maxDownloads}` : ""}
              </span>
            </div>
            {data.share.expiresAt && (
              <div className="flex justify-between">
                <span className="text-[var(--ink-muted)]">Expires</span>
                <span>{new Date(data.share.expiresAt).toLocaleDateString()}</span>
              </div>
            )}
          </div>

          {activeItem.item_type !== "folder" && (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-xs space-y-3 shadow-[var(--shadow-card)]">
              <div className="font-semibold flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-[var(--accent)]" />
                <span>Comments ({data.comments?.length ?? 0})</span>
              </div>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {(data.comments ?? []).length === 0 ? (
                  <div className="text-[var(--ink-muted)]">No comments yet.</div>
                ) : (
                  (data.comments ?? []).map((c) => (
                    <div
                      key={c.id}
                      className="rounded-xl bg-[var(--bg-subtle)] p-2.5 space-y-1"
                    >
                      <div className="font-semibold">{c.author_name}</div>
                      <p className="text-[var(--ink-secondary)]">{c.body}</p>
                    </div>
                  ))
                )}
              </div>
              {canComment && (
                <form onSubmit={handleComment} className="space-y-2 pt-1">
                  <textarea
                    rows={2}
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder="Add a comment…"
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1.5 outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="submit"
                    disabled={!commentBody.trim()}
                    className="w-full rounded-full bg-[var(--accent)] py-1.5 font-medium text-white disabled:opacity-50"
                  >
                    Post comment
                  </button>
                </form>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
