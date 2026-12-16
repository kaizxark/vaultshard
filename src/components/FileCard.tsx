"use client";

import React, { useState } from "react";
import { MoreVertical, ShieldCheck, Star, Users } from "lucide-react";
import { formatBytes, formatRelativeTime, getItemVisualKind } from "@/lib/format";
import type { DriveItem } from "@/lib/types";
import { ItemIcon, ItemTypeBadge } from "./ItemIcon";

interface FileCardProps {
  item: DriveItem;
  selected: boolean;
  onSelect: (e: React.MouseEvent, item: DriveItem) => void;
  onOpen: (item: DriveItem) => void;
  onContextMenu: (e: React.MouseEvent, item: DriveItem) => void;
  onToggleStar: (item: DriveItem) => void;
  onDragStartItem: (e: React.DragEvent, item: DriveItem) => void;
  onDropOnFolder: (e: React.DragEvent, targetFolder: DriveItem) => void;
  onPrefetch?: (item: DriveItem) => void;
}

export const FileCard = React.memo(function FileCard({
  item,
  selected,
  onSelect,
  onOpen,
  onContextMenu,
  onToggleStar,
  onDragStartItem,
  onDropOnFolder,
  onPrefetch,
}: FileCardProps) {
  const [dropActive, setDropActive] = useState(false);
  const isFolder = item.item_type === "folder";
  const kind = getItemVisualKind(item);
  const isVaultMirrored = Boolean(item.mirror_url || item.mirror_path);

  if (isFolder) {
    return (
      <div
        draggable
        onPointerEnter={() => onPrefetch?.(item)}
        onDragStart={(e) => onDragStartItem(e, item)}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDropActive(true);
        }}
        onDragLeave={() => setDropActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDropActive(false);
          onDropOnFolder(e, item);
        }}
        onClick={(e) => onSelect(e, item)}
        onDoubleClick={() => onOpen(item)}
        onContextMenu={(e) => {
          e.preventDefault();
          onContextMenu(e, item);
        }}
        className={`vs-card group relative flex items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 cursor-pointer select-none border ${
          dropActive
            ? "border-[var(--accent)] bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]"
            : selected
              ? "bg-[var(--bg-selected)] border-transparent text-[var(--nav-active-ink)]"
              : "bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border-[var(--border-hairline)]"
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <ItemIcon item={item} size="md" />
          <div className="min-w-0">
            <div className="text-[13.5px] font-medium truncate">{item.name}</div>
            <div className="text-[11px] text-[var(--ink-muted)] flex items-center gap-1.5">
              <span>
                {item.child_count ?? 0} {(item.child_count ?? 0) === 1 ? "item" : "items"}
              </span>
              {item.is_shared && (
                <Users className="w-3 h-3 text-[var(--accent)]" aria-label="Shared folder" />
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleStar(item);
            }}
            aria-label={item.starred ? "Remove star" : "Add star"}
            data-auto-hide={item.starred ? "false" : "true"}
            className="vs-card-reveal vs-pressable p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10"
          >
            <Star
              data-starred={item.starred ? "true" : "false"}
              className={`vs-star-pop w-3.5 h-3.5 ${
                item.starred ? "fill-amber-400 text-amber-500" : "text-[var(--ink-muted)]"
              }`}
            />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onContextMenu(e, item);
            }}
            aria-label="More actions"
            className="vs-card-reveal vs-pressable p-1.5 rounded-full opacity-100 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 text-[var(--ink-secondary)]"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      draggable
      onPointerEnter={() => onPrefetch?.(item)}
      onDragStart={(e) => onDragStartItem(e, item)}
      onClick={(e) => onSelect(e, item)}
      onDoubleClick={() => onOpen(item)}
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu(e, item);
      }}
      className={`vs-card group flex flex-col rounded-xl border overflow-hidden cursor-pointer select-none ${
        selected
          ? "bg-[var(--bg-selected)] border-[var(--accent)] ring-1 ring-[var(--accent)]"
          : "bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border-[var(--border-hairline)]"
      }`}
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <ItemIcon item={item} size="sm" />
          <span className="text-[13px] font-medium truncate text-[var(--ink-primary)]">
            {item.name}
          </span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleStar(item);
            }}
            aria-label={item.starred ? "Unstar" : "Star"}
            data-auto-hide={item.starred ? "false" : "true"}
            className="vs-card-reveal vs-pressable p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10"
          >
            <Star
              data-starred={item.starred ? "true" : "false"}
              className={`vs-star-pop w-3.5 h-3.5 ${
                item.starred ? "fill-amber-400 text-amber-500" : "text-[var(--ink-muted)]"
              }`}
            />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onContextMenu(e, item);
            }}
            aria-label="More actions"
            className="vs-pressable p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[var(--ink-secondary)]"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Live Preview Canvas */}
      <div className="mx-2.5 h-32 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden flex items-center justify-center relative">
        {item.thumbnail_url ? (
          <img
            src={item.thumbnail_url}
            alt={item.name}
            loading="lazy"
            className="w-full h-full object-cover transition-opacity duration-200"
          />
        ) : kind === "doc" || kind === "code" || kind === "text" ? (
          <div className="w-full h-full p-2.5 text-left flex flex-col justify-between overflow-hidden">
            <div className="text-[10.5px] leading-relaxed text-[var(--ink-secondary)] line-clamp-5 font-normal">
              {item.content_text || "Cloud document ready to edit."}
            </div>
            <div className="flex items-center justify-between pt-1">
              <ItemTypeBadge item={item} />
              <span className="text-[10px] font-mono text-[var(--ink-muted)]">
                v{item.current_version}
              </span>
            </div>
          </div>
        ) : kind === "sheet" ? (
          <div className="w-full h-full p-2 flex flex-col justify-between">
            <div className="grid grid-cols-3 gap-1 w-full">
              {Array.from({ length: 9 }).map((_, idx) => (
                <div
                  key={idx}
                  className={`h-4 rounded-[3px] border border-[var(--border-hairline)] ${
                    idx < 3 ? "bg-[#e6f4ea] dark:bg-[#0d3b1e]" : "bg-[var(--bg-subtle)]"
                  }`}
                />
              ))}
            </div>
            <div className="flex items-center justify-between">
              <ItemTypeBadge item={item} />
              <span className="text-[10px] font-mono text-[var(--ink-muted)]">Formulas</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <ItemIcon item={item} size="xl" />
            <ItemTypeBadge item={item} />
          </div>
        )}

        {isVaultMirrored && (
          <span
            title="Multi-Cloud Vault Protected (Vercel Blob + Supabase)"
            className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-0.5 rounded-full bg-[var(--ok-bg)] text-[var(--ok)] px-1.5 py-0.5 text-[10px] font-medium border border-[var(--border-hairline)]"
          >
            <ShieldCheck className="w-3 h-3" />
            Vault
          </span>
        )}
      </div>

      {/* Footer Metadata */}
      <div className="px-3 py-2 flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-4 h-4 rounded-full text-white text-[9px] font-semibold flex items-center justify-center shrink-0"
            style={{ backgroundColor: item.owner_color }}
          >
            {item.owner_name.slice(0, 1).toUpperCase()}
          </span>
          <span className="truncate" suppressHydrationWarning>
            {formatRelativeTime(item.updated_at)}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 font-mono">
          {item.is_shared && (
            <Users className="w-3 h-3 text-[var(--accent)]" aria-label="Shared" />
          )}
          <span>{formatBytes(item.size_bytes)}</span>
        </div>
      </div>
    </div>
  );
});
