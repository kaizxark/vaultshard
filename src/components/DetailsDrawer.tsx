"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  Check,
  History,
  MessageSquare,
  Plus,
  RotateCcw,
  Share2,
  ShieldCheck,
  Tag,
  X,
} from "lucide-react";
import {
  formatBytes,
  formatExactDate,
  formatRelativeTime,
  formatShortHash,
} from "@/lib/format";
import {
  getCachedItemDetails,
  invalidateDriveCaches,
  setCachedItemDetails,
} from "@/lib/client-cache";
import type { DriveItem, ItemDetailsResponse } from "@/lib/types";
import { ItemIcon } from "./ItemIcon";

interface DetailsDrawerProps {
  item: DriveItem | null;
  onClose: () => void;
  onShare: (item: DriveItem) => void;
  onRefresh: () => Promise<void> | void;
}

export function DetailsDrawer({
  item,
  onClose,
  onShare,
  onRefresh,
}: DetailsDrawerProps) {
  if (!item) return null;
  return (
    <DetailsDrawerBody
      key={item.id}
      item={item}
      onClose={onClose}
      onShare={onShare}
      onRefresh={onRefresh}
    />
  );
}

function DetailsDrawerBody({
  item,
  onClose,
  onShare,
  onRefresh,
}: {
  item: DriveItem;
  onClose: () => void;
  onShare: (item: DriveItem) => void;
  onRefresh: () => Promise<void> | void;
}) {
  const cached = getCachedItemDetails(item.id);
  const [tab, setTab] = useState<"details" | "activity" | "comments" | "versions">("details");
  const [details, setDetails] = useState<ItemDetailsResponse | null>(cached);
  const [loading, setLoading] = useState(!cached);
  const [description, setDescription] = useState(cached?.item.description ?? item.description ?? "");
  const [newTag, setNewTag] = useState("");
  const [commentText, setCommentText] = useState("");
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultBanner, setVaultBanner] = useState<string | null>(null);

  async function loadDetails(targetId: string) {
    if (!getCachedItemDetails(targetId)) setLoading(true);
    try {
      const res = await fetch(`/api/drive/items/${targetId}`);
      if (res.ok) {
        const json = (await res.json()) as ItemDetailsResponse;
        setCachedItemDetails(targetId, json);
        setDetails(json);
        setDescription(json.item.description || "");
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/drive/items/${item.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: ItemDetailsResponse | null) => {
        if (cancelled || !json) return;
        setCachedItemDetails(item.id, json);
        setDetails(json);
        setDescription(json.item.description || "");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item.id]);

  const activeItem = details?.item ?? item;
  const canEdit = activeItem.role === "owner" || activeItem.role === "editor";
  const isMirrored = Boolean(activeItem.mirror_url || activeItem.mirror_path);
  const tabIndex =
    tab === "details" ? 0 : tab === "comments" ? 1 : tab === "versions" ? 2 : 3;

  async function saveDescription() {
    if (!canEdit) return;
      await fetch(`/api/drive/items/${activeItem.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description }),
    });
    invalidateDriveCaches(activeItem.id);
    await onRefresh();
  }

  async function addTag() {
    if (!canEdit || !newTag.trim()) return;
    const next = Array.from(new Set([...activeItem.tags, newTag.trim().toLowerCase()]));
    setNewTag("");
    await fetch(`/api/drive/items/${activeItem.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tags: next }),
    });
    await loadDetails(activeItem.id);
    await onRefresh();
  }

  async function removeTag(tag: string) {
    if (!canEdit) return;
    const next = activeItem.tags.filter((t) => t !== tag);
    await fetch(`/api/drive/items/${activeItem.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tags: next }),
    });
    await loadDetails(activeItem.id);
    await onRefresh();
  }

  async function postComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentText.trim()) return;
    const res = await fetch(`/api/drive/items/${activeItem.id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: commentText.trim() }),
    });
    if (res.ok) {
      setCommentText("");
      await loadDetails(activeItem.id);
    }
  }

  async function toggleResolveComment(commentId: string, resolved: boolean) {
    await fetch(`/api/drive/comments/${commentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resolved: !resolved }),
    });
    await loadDetails(activeItem.id);
  }

  async function restoreVersion(versionId: string) {
    const res = await fetch(
      `/api/drive/items/${activeItem.id}/versions/${versionId}/restore`,
      { method: "POST" }
    );
    if (res.ok) {
      await loadDetails(activeItem.id);
      await onRefresh();
    }
  }

  async function triggerVault(action: "mirror" | "verify") {
    setVaultBusy(true);
    setVaultBanner(null);
    try {
      const res = await fetch(`/api/drive/items/${activeItem.id}/vault`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Vault action failed.");
      setVaultBanner(
        action === "mirror"
          ? "Mirrored to Vercel Blob & secondary Supabase bucket."
          : json.healed
            ? "Detected bit-rot and auto-healed from Multi-Cloud mirror!"
            : json.ok
              ? `SHA-256 verified healthy (${formatShortHash(json.checksum, 10)})`
              : "Integrity mismatch detected."
      );
      await loadDetails(activeItem.id);
      await onRefresh();
    } catch (err) {
      setVaultBanner(err instanceof Error ? err.message : "Vault check failed.");
    } finally {
      setVaultBusy(false);
    }
  }

  return (
    <aside className="w-full md:w-84 shrink-0 border-l border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <ItemIcon item={activeItem} size="sm" />
          <span className="text-sm font-semibold truncate text-[var(--ink-primary)]">
            {activeItem.name}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-full hover:bg-[var(--bg-hover)] text-[var(--ink-secondary)]"
          aria-label="Close details"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tabs with sliding active underline */}
      <div className="relative grid grid-cols-4 border-b border-[var(--border-hairline)] text-[11.5px] font-medium">
        {(
          [
            ["details", "Details"],
            ["comments", `Chat (${details?.comments.length ?? 0})`],
            ["versions", `Ver (${details?.versions.length ?? 0})`],
            ["activity", "Activity"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`vs-pressable py-2.5 transition-colors ${
              tab === k
                ? "text-[var(--accent)]"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {label}
          </button>
        ))}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-0 h-0.5 w-1/4 bg-[var(--accent)] transition-transform duration-200"
          style={{
            transform: `translateX(${tabIndex * 100}%)`,
            transitionTimingFunction: "var(--ease-out)",
          }}
        />
      </div>

      {/* Tab Content */}
      <div key={tab} className="vs-view-enter flex-1 overflow-y-auto overscroll-contain p-4 text-xs space-y-4">
        {loading && !details && (
          <div className="text-[var(--ink-muted)] py-6 text-center">Loading details…</div>
        )}

        {tab === "details" && (
          <>
            <div className="h-32 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-center overflow-hidden">
              {details?.previewUrl && activeItem.mime_type.startsWith("image/") ? (
                <img
                  src={details.previewUrl}
                  alt={activeItem.name}
                  className="w-full h-full object-contain"
                />
              ) : (
                <ItemIcon item={activeItem} size="xl" />
              )}
            </div>

            {/* Who has access */}
            <div className="space-y-2 pb-3 border-b border-[var(--border-hairline)]">
              <div className="font-semibold text-[var(--ink-primary)]">Who has access</div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-6 h-6 rounded-full text-white text-[11px] font-semibold flex items-center justify-center"
                    style={{ backgroundColor: activeItem.owner_color }}
                  >
                    {activeItem.owner_name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="text-[var(--ink-secondary)]">
                    {activeItem.owner_name}
                    {(details?.permissions.length ?? 0) > 0 &&
                      ` +${details?.permissions.length}`}
                  </span>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => onShare(activeItem)}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] px-3 py-1 font-medium hover:bg-[var(--bg-hover)]"
                  >
                    <Share2 className="w-3 h-3" />
                    <span>Manage</span>
                  </button>
                )}
              </div>
            </div>

            {/* Multi-Cloud Vault Protection */}
            {activeItem.item_type !== "folder" && (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5 text-[var(--ink-primary)]">
                    <ShieldCheck
                      className={`w-4 h-4 ${
                        isMirrored ? "text-[var(--ok)]" : "text-[var(--ink-muted)]"
                      }`}
                    />
                    <span>Multi-Cloud Vault</span>
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      isMirrored
                        ? "bg-[var(--ok-bg)] text-[var(--ok)]"
                        : "bg-[var(--bg-surface)] text-[var(--ink-muted)]"
                    }`}
                  >
                    {isMirrored ? "Mirrored (3x)" : "Single Bucket"}
                  </span>
                </div>

                {vaultBanner && (
                  <div className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-2.5 py-1.5 text-[11px] text-[var(--ink-primary)]">
                    {vaultBanner}
                  </div>
                )}

                {canEdit && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={vaultBusy}
                      onClick={() => triggerVault("mirror")}
                      className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 text-[11px] font-medium hover:bg-[var(--bg-hover)] disabled:opacity-50"
                    >
                      {isMirrored ? "Re-Mirror" : "Mirror to Vault"}
                    </button>
                    <button
                      type="button"
                      disabled={vaultBusy}
                      onClick={() => triggerVault("verify")}
                      className="flex-1 rounded-lg bg-[var(--accent)] text-white py-1.5 text-[11px] font-medium hover:bg-[var(--accent-hover)] disabled:opacity-50"
                    >
                      Verify SHA-256
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Tags */}
            <div className="space-y-2">
              <div className="font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5" />
                <span>Labels</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeItem.tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-2.5 py-0.5 text-[11px]"
                  >
                    #{tag}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => removeTag(tag)}
                        className="hover:text-[var(--crit)]"
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
                {canEdit && (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={newTag}
                      onChange={(e) => setNewTag(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addTag();
                        }
                      }}
                      placeholder="+ tag"
                      className="w-20 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] outline-none focus:border-[var(--accent)]"
                    />
                    <button
                      type="button"
                      onClick={addTag}
                      className="p-0.5 rounded-full hover:bg-[var(--bg-hover)]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Description */}
            <div className="space-y-1.5">
              <div className="font-semibold text-[var(--ink-primary)]">Description</div>
              <textarea
                rows={3}
                readOnly={!canEdit}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={saveDescription}
                placeholder="Add description…"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-2 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            {/* Properties */}
            <dl className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
              <PropRow label="Type" value={activeItem.mime_type} />
              <PropRow
                label="Size"
                value={
                  activeItem.item_type === "folder"
                    ? `${activeItem.child_count ?? 0} items`
                    : formatBytes(activeItem.size_bytes)
                }
              />
              <PropRow label="Owner" value={activeItem.owner_name} />
              <PropRow label="Modified" value={formatExactDate(activeItem.updated_at)} />
              <PropRow label="Opened" value={formatRelativeTime(activeItem.last_opened_at)} />
              <PropRow label="Created" value={formatExactDate(activeItem.created_at)} />
              {activeItem.checksum_sha256 && (
                <PropRow
                  label="SHA-256"
                  value={formatShortHash(activeItem.checksum_sha256, 16)}
                  mono
                />
              )}
            </dl>
          </>
        )}

        {tab === "comments" && (
          <div className="space-y-3">
            <form onSubmit={postComment} className="space-y-2">
              <textarea
                rows={2}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Add a comment or review note…"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!commentText.trim()}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-3.5 py-1.5 font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  <MessageSquare className="w-3 h-3" />
                  <span>Comment</span>
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {(details?.comments ?? []).length === 0 ? (
                <div className="text-center text-[var(--ink-muted)] py-6">
                  No comments yet.
                </div>
              ) : (
                (details?.comments ?? []).map((c) => (
                  <div
                    key={c.id}
                    className={`rounded-xl border border-[var(--border-hairline)] p-3 space-y-1.5 ${
                      c.resolved ? "opacity-60 bg-[var(--bg-subtle)]" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {c.author_name}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleResolveComment(c.id, c.resolved)}
                        title={c.resolved ? "Reopen" : "Resolve"}
                        className="inline-flex items-center gap-1 text-[11px] text-[var(--ok)] hover:underline"
                      >
                        <Check className="w-3 h-3" />
                        <span>{c.resolved ? "Resolved" : "Resolve"}</span>
                      </button>
                    </div>
                    <p className="text-[var(--ink-secondary)] leading-relaxed">{c.body}</p>
                    <div className="text-[10.5px] text-[var(--ink-muted)]">
                      {formatRelativeTime(c.created_at)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === "versions" && (
          <div className="space-y-2">
            {(details?.versions ?? []).length === 0 ? (
              <div className="text-center text-[var(--ink-muted)] py-6">
                No version snapshots recorded.
              </div>
            ) : (
              (details?.versions ?? []).map((v) => (
                <div
                  key={v.id}
                  className="rounded-xl border border-[var(--border-hairline)] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--ink-primary)]">
                      <History className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Version {v.version_number}</span>
                      {v.version_number === activeItem.current_version && (
                        <span className="rounded-full bg-[var(--accent-soft)] text-[var(--accent)] px-2 py-0.5 text-[10px]">
                          Current
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                      {formatBytes(v.size_bytes)}
                    </span>
                  </div>
                  {v.note && <div className="text-[var(--ink-secondary)]">{v.note}</div>}
                  <div className="flex items-center justify-between text-[10.5px] text-[var(--ink-muted)] pt-1">
                    <span>{formatExactDate(v.created_at)}</span>
                    {canEdit && v.version_number !== activeItem.current_version && (
                      <button
                        type="button"
                        onClick={() => restoreVersion(v.id)}
                        className="inline-flex items-center gap-1 text-[var(--accent)] font-medium hover:underline"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restore</span>
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "activity" && (
          <div className="space-y-2.5">
            {(details?.activity ?? []).length === 0 ? (
              <div className="text-center text-[var(--ink-muted)] py-6">
                No recorded activity yet.
              </div>
            ) : (
              (details?.activity ?? []).map((ev) => (
                <div key={ev.id} className="flex gap-2.5 items-start">
                  <Activity className="w-3.5 h-3.5 text-[var(--accent)] mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[var(--ink-primary)]">
                      <span className="font-semibold">{ev.actor_name}</span>{" "}
                      <span className="text-[var(--ink-secondary)]">
                        {ev.action.replace(/_/g, " ")}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-[var(--ink-muted)]">
                      {formatRelativeTime(ev.created_at)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
}

function PropRow({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-[var(--ink-muted)] shrink-0">{label}</dt>
      <dd
        className={`text-right text-[var(--ink-primary)] break-all ${
          mono ? "font-mono text-[11px]" : ""
        }`}
      >
        {value}
      </dd>
    </div>
  );
}
