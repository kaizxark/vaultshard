"use client";

import React, { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Info,
  MessageSquare,
  RotateCw,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  getCachedItemDetails,
  invalidateDriveCaches,
  setCachedItemDetails,
} from "@/lib/client-cache";
import { useAnimatedValue, useBooleanPresence } from "@/lib/use-presence";
import { formatBytes, getItemVisualKind } from "@/lib/format";
import type { DriveItem, ItemDetailsResponse } from "@/lib/types";
import { ItemIcon } from "./ItemIcon";
import { VaultCodeEditor } from "./editors/VaultCodeEditor";
import { VaultDocEditor } from "./editors/VaultDocEditor";
import { VaultSheetEditor } from "./editors/VaultSheetEditor";

interface PreviewModalProps {
  item: DriveItem | null;
  siblings: DriveItem[];
  onClose: () => void;
  onSelectSibling: (item: DriveItem) => void;
  onShare: (item: DriveItem) => void;
  onOpenDetails: (item: DriveItem) => void;
  onSaved: () => Promise<void> | void;
}

export function PreviewModal(props: PreviewModalProps) {
  const { item: activeItem, mounted, dataState } = useAnimatedValue(props.item, 150);
  if (!mounted || !activeItem) return null;
  return (
    <PreviewModalBody
      key={activeItem.id}
      {...props}
      item={activeItem}
      dataState={dataState}
    />
  );
}

function PreviewModalBody({
  item,
  dataState,
  siblings,
  onClose,
  onSelectSibling,
  onShare,
  onOpenDetails,
  onSaved,
}: Omit<PreviewModalProps, "item"> & { item: DriveItem; dataState: "open" | "closed" }) {
  const cachedInitial = getCachedItemDetails(item.id);
  const [details, setDetails] = useState<ItemDetailsResponse | null>(cachedInitial);
  const [loading, setLoading] = useState(!cachedInitial);
  const [zoom, setZoom] = useState(1);
  const [rotateDeg, setRotateDeg] = useState(0);
  const [showComments, setShowComments] = useState(false);
  const [commentInput, setCommentInput] = useState("");
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const commentsPresence = useBooleanPresence(showComments, 170);

  const previewableSiblings = siblings.filter((s) => s.item_type !== "folder");
  const currentIdx = previewableSiblings.findIndex((s) => s.id === item.id);

  async function loadItem(id: string) {
    if (!getCachedItemDetails(id)) setLoading(true);
    try {
      const res = await fetch(`/api/drive/items/${id}`);
      if (res.ok) {
        const json = (await res.json()) as ItemDetailsResponse;
        setCachedItemDetails(id, json);
        setDetails(json);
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
        if (!cancelled && json) {
          setCachedItemDetails(item.id, json);
          setDetails(json);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (
        e.key === "ArrowLeft" &&
        currentIdx > 0 &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA" &&
        !(document.activeElement as HTMLElement)?.isContentEditable
      ) {
        onSelectSibling(previewableSiblings[currentIdx - 1]);
      }
      if (
        e.key === "ArrowRight" &&
        currentIdx >= 0 &&
        currentIdx < previewableSiblings.length - 1 &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA" &&
        !(document.activeElement as HTMLElement)?.isContentEditable
      ) {
        onSelectSibling(previewableSiblings[currentIdx + 1]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [currentIdx, previewableSiblings, onClose, onSelectSibling]);

  const activeItem = details?.item ?? item;
  const kind = getItemVisualKind(activeItem);
  const readOnly = activeItem.role !== "owner" && activeItem.role !== "editor";

  async function handleSaveContent(
    content: string,
    plainText: string,
    createNewVersion: boolean
  ) {
    const res = await fetch(`/api/drive/items/${activeItem.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content,
        plainText,
        createNewVersion,
        versionNote: createNewVersion ? "Saved version snapshot" : undefined,
      }),
    });
    if (res.ok) {
      setSaveToast(createNewVersion ? "Saved new version snapshot!" : "Saved to cloud!");
      setTimeout(() => setSaveToast(null), 2200);
      invalidateDriveCaches(activeItem.id);
      await loadItem(activeItem.id);
      await onSaved();
    }
  }

  async function postComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentInput.trim()) return;
    const res = await fetch(`/api/drive/items/${activeItem.id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: commentInput.trim() }),
    });
    if (res.ok) {
      setCommentInput("");
      await loadItem(activeItem.id);
    }
  }

  return (
    <div
      data-state={dataState}
      className="vs-lightbox-backdrop fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex flex-col"
    >
      {/* Top Bar */}
      <header className="h-14 px-2.5 sm:px-4 bg-slate-900/90 border-b border-white/10 text-white flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onClose}
            className="vs-pressable p-2 rounded-full hover:bg-white/10 shrink-0"
            aria-label="Close preview"
          >
            <X className="w-5 h-5" />
          </button>
          <span className="shrink-0">
            <ItemIcon item={activeItem} size="sm" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium truncate">{activeItem.name}</div>
            <div className="text-[11px] text-white/60 font-mono whitespace-nowrap truncate">
              v{activeItem.current_version} · {formatBytes(activeItem.size_bytes)}
              {readOnly ? " · Read-only" : ""}
            </div>
          </div>
          {saveToast && (
            <span className="hidden sm:inline-flex ml-2 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-3 py-0.5 text-xs font-medium shrink-0">
              {saveToast}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {kind === "image" && (
            <div className="hidden sm:flex items-center gap-1 mr-2 bg-white/10 rounded-full px-2 py-1">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))}
                className="p-1 rounded-full hover:bg-white/10"
                title="Zoom out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono px-1">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
                className="p-1 rounded-full hover:bg-white/10"
                title="Zoom in"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRotateDeg((r) => (r + 90) % 360)}
                className="p-1 rounded-full hover:bg-white/10"
                title="Rotate 90°"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowComments((s) => !s)}
            aria-label={`Comments (${details?.comments.length ?? 0})`}
            className={`vs-pressable inline-flex items-center gap-1.5 rounded-full px-2.5 sm:px-3 py-1.5 text-xs font-medium hover:bg-white/10 ${
              showComments ? "bg-white/15" : ""
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span className="sm:hidden font-mono text-[11px]">
              {details?.comments.length ?? 0}
            </span>
            <span className="hidden sm:inline">
              Comments ({details?.comments.length ?? 0})
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onOpenDetails(activeItem);
              onClose();
            }}
            aria-label="File details"
            className="vs-pressable p-2 rounded-full hover:bg-white/10"
            title="File details"
          >
            <Info className="w-4 h-4" />
          </button>

          {details?.downloadUrl && (
            <a
              href={details.downloadUrl}
              download={activeItem.name}
              aria-label="Download file"
              className="vs-pressable p-2 rounded-full hover:bg-white/10"
              title="Download"
            >
              <Download className="w-4 h-4" />
            </a>
          )}

          {!readOnly && (
            <button
              type="button"
              onClick={() => onShare(activeItem)}
              aria-label="Share file"
              className="vs-pressable inline-flex items-center gap-1.5 rounded-full bg-[#0b57d0] hover:bg-[#1a73e8] px-3 sm:px-3.5 py-1.5 text-xs font-medium text-white ml-0.5 sm:ml-1"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Share</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Viewer Body */}
      <div
        data-state={dataState}
        className="vs-lightbox flex-1 min-h-0 flex relative"
      >
        {/* Previous / Next Navigation Arrows */}
        {currentIdx > 0 && (
          <button
            type="button"
            onClick={() => onSelectSibling(previewableSiblings[currentIdx - 1])}
            className="vs-pressable hidden md:flex absolute left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/50 hover:bg-black/75 text-white items-center justify-center border border-white/15"
            aria-label="Previous file"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        {currentIdx >= 0 && currentIdx < previewableSiblings.length - 1 && (
          <button
            type="button"
            onClick={() => onSelectSibling(previewableSiblings[currentIdx + 1])}
            className="vs-pressable hidden md:flex absolute right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/50 hover:bg-black/75 text-white items-center justify-center border border-white/15"
            aria-label="Next file"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}

        {/* Content Viewport */}
        <div
          key={activeItem.id}
          className="vs-view-enter flex-1 min-w-0 p-3 sm:p-6 flex items-center justify-center overflow-auto overscroll-contain"
        >
          {loading && !details ? (
            <div className="text-sm text-white/70">Loading preview…</div>
          ) : kind === "doc" && details?.inlineContent !== null && details?.inlineContent !== undefined ? (
            <div className="w-full h-full max-w-5xl">
              <VaultDocEditor
                key={activeItem.id}
                filename={activeItem.name}
                initialRaw={details.inlineContent}
                readOnly={readOnly}
                onSave={handleSaveContent}
              />
            </div>
          ) : kind === "sheet" && details?.inlineContent !== null && details?.inlineContent !== undefined ? (
            <div className="w-full h-full max-w-6xl">
              <VaultSheetEditor
                key={activeItem.id}
                filename={activeItem.name}
                initialRaw={details.inlineContent}
                readOnly={readOnly}
                isCsv={activeItem.extension.toLowerCase() === "csv"}
                onSave={handleSaveContent}
              />
            </div>
          ) : (kind === "code" || kind === "text") && details?.inlineContent !== null && details?.inlineContent !== undefined ? (
            <div className="w-full h-full max-w-6xl">
              <VaultCodeEditor
                key={activeItem.id}
                filename={activeItem.name}
                extension={activeItem.extension}
                initialRaw={details.inlineContent}
                readOnly={readOnly}
                onSave={handleSaveContent}
              />
            </div>
          ) : kind === "image" && details?.previewUrl ? (
            <div className="overflow-auto max-w-full max-h-full flex items-center justify-center p-4">
              <img
                src={details.previewUrl}
                alt={activeItem.name}
                style={{
                  transform: `scale(${zoom}) rotate(${rotateDeg}deg)`,
                  transition: "transform 160ms ease",
                }}
                className="max-h-[82vh] max-w-[88vw] object-contain rounded-lg shadow-2xl bg-white/5"
              />
            </div>
          ) : kind === "pdf" && details?.previewUrl ? (
            <iframe
              src={details.previewUrl}
              title={activeItem.name}
              className="w-full h-full max-w-5xl rounded-xl bg-white border border-white/10"
            />
          ) : kind === "video" && details?.previewUrl ? (
            <video
              src={details.previewUrl}
              controls
              autoPlay
              className="max-h-[82vh] max-w-[90vw] rounded-xl shadow-2xl bg-black"
            />
          ) : kind === "audio" && details?.previewUrl ? (
            <div className="rounded-2xl bg-[var(--bg-surface)] text-[var(--ink-primary)] p-8 border border-[var(--border-hairline)] flex flex-col items-center gap-4 w-full max-w-md shadow-2xl">
              <ItemIcon item={activeItem} size="xl" />
              <div className="text-sm font-semibold text-center">{activeItem.name}</div>
              <audio src={details.previewUrl} controls className="w-full" />
            </div>
          ) : (
            <div className="rounded-2xl bg-[var(--bg-surface)] text-[var(--ink-primary)] p-8 border border-[var(--border-hairline)] flex flex-col items-center gap-4 max-w-md text-center shadow-2xl">
              <ItemIcon item={activeItem} size="xl" />
              <div>
                <div className="text-base font-semibold">{activeItem.name}</div>
                <div className="text-xs text-[var(--ink-muted)] mt-1">
                  {formatBytes(activeItem.size_bytes)} · {activeItem.mime_type}
                </div>
              </div>
              {details?.downloadUrl && (
                <a
                  href={details.downloadUrl}
                  download={activeItem.name}
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                >
                  <Download className="w-4 h-4" />
                  <span>Download file</span>
                </a>
              )}
            </div>
          )}
        </div>

        {/* Slide-out Comments Sidebar (overlay sheet on <lg, docked sidebar on lg+) */}
        {commentsPresence.mounted && (
          <aside
            data-state={commentsPresence.dataState}
            className="vs-drawer-panel fixed inset-0 z-30 lg:static lg:inset-auto lg:z-auto lg:w-80 bg-[var(--bg-surface)] border-l border-[var(--border-hairline)] flex flex-col shrink-0"
          >
            <div className="px-4 py-3 border-b border-[var(--border-hairline)] font-semibold text-sm text-[var(--ink-primary)] flex items-center justify-between">
              <span>Comments ({details?.comments.length ?? 0})</span>
              <button
                type="button"
                onClick={() => setShowComments(false)}
                className="vs-pressable lg:hidden p-1.5 rounded-full hover:bg-[var(--bg-hover)] text-[var(--ink-secondary)]"
                aria-label="Close comments"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
              {(details?.comments ?? []).length === 0 ? (
                <div className="text-center text-[var(--ink-muted)] py-8">
                  No comments yet. Start a review thread below.
                </div>
              ) : (
                (details?.comments ?? []).map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-[var(--border-hairline)] p-3 space-y-1"
                  >
                    <div className="font-semibold text-[var(--ink-primary)]">
                      {c.author_name}
                    </div>
                    <p className="text-[var(--ink-secondary)]">{c.body}</p>
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={postComment}
              className="p-3 border-t border-[var(--border-hairline)] space-y-2"
            >
              <textarea
                rows={2}
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="Write a comment…"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-2 text-xs outline-none focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                disabled={!commentInput.trim()}
                className="w-full rounded-full bg-[var(--accent)] py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                Post comment
              </button>
            </form>
          </aside>
        )}
      </div>
    </div>
  );
}
