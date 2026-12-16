"use client";

import React from "react";
import {
  File,
  FileArchive,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  Music,
} from "lucide-react";
import { getItemVisualKind } from "@/lib/format";
import type { DriveItem } from "@/lib/types";

interface ItemIconProps {
  item: Pick<DriveItem, "item_type" | "mime_type" | "extension" | "name" | "folder_color">;
  size?: "sm" | "md" | "lg" | "xl";
}

const SIZE_MAP = {
  sm: "w-4 h-4",
  md: "w-5 h-5",
  lg: "w-7 h-7",
  xl: "w-11 h-11",
};

export function ItemIcon({ item, size = "md" }: ItemIconProps) {
  const kind = getItemVisualKind(item);
  const iconCls = SIZE_MAP[size];

  if (kind === "folder") {
    return (
      <Folder
        className={iconCls}
        style={{ color: item.folder_color || "#5f6368", fill: item.folder_color || "#5f6368" }}
        strokeWidth={1.5}
      />
    );
  }
  if (kind === "doc") {
    return <FileText className={`${iconCls} text-[#1a73e8]`} strokeWidth={1.9} />;
  }
  if (kind === "sheet") {
    return <FileSpreadsheet className={`${iconCls} text-[#188038]`} strokeWidth={1.9} />;
  }
  if (kind === "pdf") {
    return <FileText className={`${iconCls} text-[#d93025]`} strokeWidth={1.9} />;
  }
  if (kind === "image") {
    return <ImageIcon className={`${iconCls} text-[#e37400]`} strokeWidth={1.9} />;
  }
  if (kind === "video") {
    return <Film className={`${iconCls} text-[#d93025]`} strokeWidth={1.9} />;
  }
  if (kind === "audio") {
    return <Music className={`${iconCls} text-[#8e24aa]`} strokeWidth={1.9} />;
  }
  if (kind === "code") {
    return <FileCode2 className={`${iconCls} text-[#8e24aa]`} strokeWidth={1.9} />;
  }
  if (kind === "archive") {
    return <FileArchive className={`${iconCls} text-[#5f6368]`} strokeWidth={1.9} />;
  }
  if (kind === "text") {
    return <FileText className={`${iconCls} text-[var(--ink-secondary)]`} strokeWidth={1.8} />;
  }
  return <File className={`${iconCls} text-[var(--ink-secondary)]`} strokeWidth={1.8} />;
}

export function ItemTypeBadge({ item }: { item: Pick<DriveItem, "item_type" | "mime_type" | "extension" | "name"> }) {
  const kind = getItemVisualKind(item);
  const ext = item.extension?.toUpperCase();
  const label =
    kind === "folder"
      ? "Folder"
      : kind === "doc"
        ? "VaultDoc"
        : kind === "sheet"
          ? ext === "CSV"
            ? "CSV"
            : "VaultSheet"
          : ext || kind.toUpperCase();

  return (
    <span className="inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold tracking-wide bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border border-[var(--border-hairline)]">
      {label}
    </span>
  );
}
