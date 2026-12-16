"use client";

import React, { useState } from "react";
import {
  Download,
  MoreVertical,
  Share2,
  ShieldCheck,
  Star,
  Users,
} from "lucide-react";
import { formatBytes, formatExactDate, formatRelativeTime } from "@/lib/format";
import type { DriveItem } from "@/lib/types";
import { ItemIcon } from "./ItemIcon";

interface FileRowProps {
  item: DriveItem;
  selected: boolean;
  onSelect: (e: React.MouseEvent, item: DriveItem) => void;
  onOpen: (item: DriveItem) => void;
  onContextMenu: (e: React.MouseEvent, item: DriveItem) => void;
  onToggleStar: (item: DriveItem) => void;
  onShare: (item: DriveItem) => void;
  onDownload: (item: DriveItem) => void;
  onDragStartItem: (e: React.DragEvent, item: DriveItem) => void;
  onDropOnFolder: (e: React.DragEvent, targetFolder: DriveItem) => void;
  onPrefetch?: (item: DriveItem) => void;
}

export const FileRow = React.memo(function FileRow({
  item,
  selected,
  onSelect,
  onOpen,
  onContextMenu,
  onToggleStar,
  onShare,
  onDownload,
  onDragStartItem,
  onDropOnFolder,
  onPrefetch,
}: FileRowProps) {
  const [dropActive, setDropActive] = useState(false);
  const isFolder = item.item_type === "folder";
  const isVaultMirrored = Boolean(item.mirror_url || item.mirror_path);

  return (
    <tr
      draggable
      onPointerEnter={() => onPrefetch?.(item)}
      onDragStart={(e) => onDragStartItem(e, item)}
      onDragOver={
        isFolder
          ? (e) => {
              e.preventDefault();
              e.stopPropagation();
              setDropActive(true);
            }
          : undefined
      }
      onDragLeave={isFolder ? () => setDropActive(false) : undefined}
      onDrop={
        isFolder
          ? (e) => {
              e.preventDefault();
              e.stopPropagation();
              setDropActive(false);
              onDropOnFolder(e, item);
            }
          : undefined
      }
      onClick={(e) => onSelect(e, item)}
      onDoubleClick={() => onOpen(item)}
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu(e, item);
      }}
      className={`vs-row group border-b border-[var(--border-hairline)] cursor-pointer select-none ${
        dropActive
          ? "bg-[var(--accent-soft)]"
          : selected
            ? "bg-[var(--bg-selected)]/70"
            : "hover:bg-[var(--bg-hover)]/65"
      }`}
    >
      {/* Name */}
      <td className="py-2.5 pl-3 sm:pl-4 pr-2 max-w-0 w-full">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <span className="shrink-0">
            <ItemIcon item={item} size="md" />
          </span>
          <div className="min-w-0 flex-1 flex items-center gap-1.5 sm:gap-2">
            <span className="text-[13.5px] font-medium text-[var(--ink-primary)] truncate">
              {item.name}
            </span>
            {item.is_shared && (
              <span
                title="Shared"
                className="inline-flex items-center text-[var(--accent)] shrink-0"
              >
                <Users className="w-3.5 h-3.5" />
              </span>
            )}
            {isVaultMirrored && (
              <span
                title="Multi-Cloud Vault Protected"
                className="hidden sm:inline-flex items-center gap-0.5 rounded-full bg-[var(--ok-bg)] text-[var(--ok)] px-1.5 py-0.5 text-[10px] font-medium shrink-0"
              >
                <ShieldCheck className="w-3 h-3" />
                Vault
              </span>
            )}
            {item.tags.slice(0, 2).map((tag) => (
              <span
                key={tag}
                className="hidden md:inline-flex items-center rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-2 py-0.5 text-[10.5px] text-[var(--ink-secondary)] shrink-0"
              >
                #{tag}
              </span>
            ))}
          </div>
        </div>
      </td>

      {/* Owner */}
      <td className="hidden md:table-cell py-2.5 px-3 text-[12.5px] text-[var(--ink-secondary)]">
        <div className="flex items-center gap-2">
          <span
            className="w-5 h-5 rounded-full text-white text-[10px] font-semibold flex items-center justify-center shrink-0"
            style={{ backgroundColor: item.owner_color }}
          >
            {item.owner_name.slice(0, 1).toUpperCase()}
          </span>
          <span className="truncate max-w-[140px]">
            {item.role === "owner" ? "me" : item.owner_name}
          </span>
        </div>
      </td>

      {/* Modified */}
      <td
        className="hidden sm:table-cell py-2.5 px-3 text-[12.5px] text-[var(--ink-muted)] whitespace-nowrap"
        title={formatExactDate(item.updated_at)}
        suppressHydrationWarning
      >
        {formatRelativeTime(item.updated_at)}
      </td>

      {/* Size */}
      <td className="hidden lg:table-cell py-2.5 px-3 text-[12.5px] font-mono text-[var(--ink-muted)] whitespace-nowrap">
        {isFolder
          ? `${item.child_count ?? 0} ${(item.child_count ?? 0) === 1 ? "item" : "items"}`
          : formatBytes(item.size_bytes)}
      </td>

      {/* Quick Hover Actions + Kebab */}
      <td className="py-2 pl-1 pr-2 sm:pr-3 text-right whitespace-nowrap w-11 sm:w-36">
        <div className="inline-flex items-center justify-end gap-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onShare(item);
            }}
            title="Share"
            className="vs-row-reveal vs-pressable hidden sm:inline-flex p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[var(--ink-secondary)]"
          >
            <Share2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDownload(item);
            }}
            title={isFolder ? "Download folder as ZIP" : "Download"}
            className="vs-row-reveal vs-pressable hidden sm:inline-flex p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[var(--ink-secondary)]"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleStar(item);
            }}
            title={item.starred ? "Remove from Starred" : "Add to Starred"}
            data-pinned={item.starred ? "true" : "false"}
            className="vs-row-reveal vs-pressable hidden sm:inline-flex p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10"
          >
            <Star
              data-starred={item.starred ? "true" : "false"}
              className={`vs-star-pop w-3.5 h-3.5 ${
                item.starred ? "fill-amber-400 text-amber-500" : "text-[var(--ink-secondary)]"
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
            className="vs-pressable p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[var(--ink-secondary)]"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </td>
    </tr>
  );
});
