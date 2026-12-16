"use client";

import React, { useEffect, useRef } from "react";
import {
  Copy,
  Download,
  Edit3,
  Eye,
  FolderInput,
  Info,
  RotateCcw,
  Share2,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { DRIVE_FOLDER_COLORS } from "@/lib/format";
import { useAnimatedValue } from "@/lib/use-presence";
import type { DriveItem } from "@/lib/types";

interface ContextMenuProps {
  menu: {
    item: DriveItem;
    x: number;
    y: number;
  } | null;
  isTrashView: boolean;
  onClose: () => void;
  onOpen: (item: DriveItem) => void;
  onDownload: (item: DriveItem) => void;
  onShare: (item: DriveItem) => void;
  onRename: (item: DriveItem) => void;
  onMove: (item: DriveItem) => void;
  onCopy: (item: DriveItem) => void;
  onToggleStar: (item: DriveItem) => void;
  onColorChange: (item: DriveItem, color: string) => void;
  onShowDetails: (item: DriveItem) => void;
  onUploadVersion: (item: DriveItem) => void;
  onVaultMirror: (item: DriveItem) => void;
  onTrash: (item: DriveItem) => void;
  onRestore: (item: DriveItem) => void;
  onDeleteForever: (item: DriveItem) => void;
}

export function ContextMenu({
  menu,
  isTrashView,
  onClose,
  onOpen,
  onDownload,
  onShare,
  onRename,
  onMove,
  onCopy,
  onToggleStar,
  onColorChange,
  onShowDetails,
  onUploadVersion,
  onVaultMirror,
  onTrash,
  onRestore,
  onDeleteForever,
}: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const { item: activeMenu, mounted, dataState } = useAnimatedValue(menu, 120);

  useEffect(() => {
    if (!menu) return;
    const closeOnOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const closeOnEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("keydown", closeOnEsc);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEsc);
    };
  }, [menu, onClose]);

  if (!mounted || !activeMenu) return null;

  const { item, x, y } = activeMenu;
  const isFolder = item.item_type === "folder";
  const canEdit = item.role === "owner" || item.role === "editor";
  const winW = typeof window !== "undefined" ? window.innerWidth : 1280;
  const winH = typeof window !== "undefined" ? window.innerHeight : 900;
  const clampedX = Math.max(12, Math.min(x, winW - 252));
  const clampedY = Math.max(12, Math.min(y, winH - 390));
  const originX = clampedX < x ? "right" : "left";
  const originY = clampedY < y ? "bottom" : "top";

  return (
    <div
      ref={menuRef}
      data-state={dataState}
      style={
        {
          top: clampedY,
          left: clampedX,
          "--popover-origin": `${originY} ${originX}`,
        } as React.CSSProperties
      }
      className="vs-popover fixed z-50 w-60 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 shadow-[var(--shadow-float)] text-[13px] text-[var(--ink-primary)]"
    >
      {isTrashView ? (
        <>
          <MenuBtn
            icon={<RotateCcw className="w-4 h-4" />}
            label="Restore from Trash"
            onClick={() => {
              onRestore(item);
              onClose();
            }}
          />
          {item.role === "owner" && (
            <MenuBtn
              icon={<Trash2 className="w-4 h-4 text-[var(--crit)]" />}
              label="Delete forever"
              danger
              onClick={() => {
                onDeleteForever(item);
                onClose();
              }}
            />
          )}
        </>
      ) : (
        <>
          <MenuBtn
            icon={<Eye className="w-4 h-4" />}
            label={isFolder ? "Open folder" : "Preview & Edit"}
            shortcut="Enter"
            onClick={() => {
              onOpen(item);
              onClose();
            }}
          />
          <MenuBtn
            icon={<Download className="w-4 h-4" />}
            label={isFolder ? "Download as ZIP" : "Download"}
            onClick={() => {
              onDownload(item);
              onClose();
            }}
          />
          {canEdit && (
            <MenuBtn
              icon={<Share2 className="w-4 h-4" />}
              label="Share & Link"
              onClick={() => {
                onShare(item);
                onClose();
              }}
            />
          )}
          <Separator />
          {canEdit && (
            <MenuBtn
              icon={<Edit3 className="w-4 h-4" />}
              label="Rename"
              shortcut="F2"
              onClick={() => {
                onRename(item);
                onClose();
              }}
            />
          )}
          {!isFolder && (
            <MenuBtn
              icon={<Copy className="w-4 h-4" />}
              label="Make a copy"
              onClick={() => {
                onCopy(item);
                onClose();
              }}
            />
          )}
          {canEdit && (
            <MenuBtn
              icon={<FolderInput className="w-4 h-4" />}
              label="Move to…"
              onClick={() => {
                onMove(item);
                onClose();
              }}
            />
          )}
          <MenuBtn
            icon={
              <Star
                className={`w-4 h-4 ${
                  item.starred ? "fill-amber-400 text-amber-500" : ""
                }`}
              />
            }
            label={item.starred ? "Remove from Starred" : "Add to Starred"}
            onClick={() => {
              onToggleStar(item);
              onClose();
            }}
          />

          {isFolder && canEdit && (
            <div className="px-3 py-2 border-y border-[var(--border-hairline)] my-1">
              <div className="text-[11px] font-medium text-[var(--ink-muted)] mb-1.5">
                Folder color
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DRIVE_FOLDER_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    title={c.name}
                    onClick={() => {
                      onColorChange(item, c.value);
                      onClose();
                    }}
                    className={`w-4 h-4 rounded-full border border-black/15 transition-transform hover:scale-125 ${
                      item.folder_color === c.value ? "ring-2 ring-offset-1 ring-[var(--accent)]" : ""
                    }`}
                    style={{ backgroundColor: c.value }}
                  />
                ))}
              </div>
            </div>
          )}

          {!isFolder && canEdit && (
            <>
              <MenuBtn
                icon={<Upload className="w-4 h-4" />}
                label="Upload new version"
                onClick={() => {
                  onUploadVersion(item);
                  onClose();
                }}
              />
              <MenuBtn
                icon={<ShieldCheck className="w-4 h-4 text-[var(--ok)]" />}
                label={
                  item.mirror_url || item.mirror_path
                    ? "Verify Multi-Cloud Integrity"
                    : "Mirror to Multi-Cloud Vault"
                }
                onClick={() => {
                  onVaultMirror(item);
                  onClose();
                }}
              />
            </>
          )}

          <MenuBtn
            icon={<Info className="w-4 h-4" />}
            label="File details & Activity"
            onClick={() => {
              onShowDetails(item);
              onClose();
            }}
          />

          {canEdit && (
            <>
              <Separator />
              <MenuBtn
                icon={<Trash2 className="w-4 h-4 text-[var(--crit)]" />}
                label="Move to Trash"
                shortcut="Del"
                danger
                onClick={() => {
                  onTrash(item);
                  onClose();
                }}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

function MenuBtn({
  icon,
  label,
  shortcut,
  danger,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`vs-pressable w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] ${
        danger ? "text-[var(--crit)]" : "text-[var(--ink-primary)]"
      }`}
    >
      <span className="flex items-center gap-2.5 truncate">
        {icon}
        <span className="truncate">{label}</span>
      </span>
      {shortcut && (
        <span className="text-[11px] font-mono text-[var(--ink-muted)] shrink-0">
          {shortcut}
        </span>
      )}
    </button>
  );
}

function Separator() {
  return <div className="my-1 h-px bg-[var(--border-hairline)]" />;
}
