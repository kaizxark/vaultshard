import type { DriveItem } from "./types";

export const DRIVE_FOLDER_COLORS = [
  { name: "Slate", value: "#5f6368" },
  { name: "Cobalt", value: "#1a73e8" },
  { name: "Peacock", value: "#039be5" },
  { name: "Sage", value: "#188038" },
  { name: "Lemon", value: "#e37400" },
  { name: "Tangerine", value: "#f4511e" },
  { name: "Cherry", value: "#d93025" },
  { name: "Flamingo", value: "#e67c73" },
  { name: "Lavender", value: "#8e24aa" },
] as const;

export function formatBytes(bytes: number): string {
  const value = Number(bytes) || 0;
  if (value === 0) return "0 B";
  if (value < 1024) return `${value} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let idx = -1;
  let scaled = value;
  while (scaled >= 1024 && idx < units.length - 1) {
    scaled /= 1024;
    idx++;
  }
  return `${scaled.toFixed(scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2)} ${units[idx]}`;
}

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "svg", "avif", "ico"]);
const VIDEO_EXTS = new Set(["mp4", "webm", "mov", "mkv"]);
const AUDIO_EXTS = new Set(["mp3", "wav", "ogg", "m4a", "flac"]);
const ARCHIVE_EXTS = new Set(["zip", "tar", "gz", "rar", "7z"]);
const SHEET_EXTS = new Set(["csv", "xlsx", "xls"]);
const CODE_EXTS = new Set([
  "ts",
  "tsx",
  "js",
  "jsx",
  "py",
  "json",
  "html",
  "css",
  "sql",
  "yaml",
  "yml",
  "xml",
  "sh",
  "md",
  "markdown",
]);

// Cached Intl formatters avoid expensive per-call locale construction (~10x faster on large lists)
const REL_SAME_YEAR_FMT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

const REL_WITH_YEAR_FMT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const EXACT_DATE_FMT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const ts = d.getTime();
  if (Number.isNaN(ts)) return "—";
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 15) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  const currentYear = new Date().getFullYear();
  return d.getFullYear() !== currentYear
    ? REL_WITH_YEAR_FMT.format(d)
    : REL_SAME_YEAR_FMT.format(d);
}

export function formatExactDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return EXACT_DATE_FMT.format(d);
}

export function formatShortHash(hex?: string | null, chars = 12): string {
  if (!hex) return "—";
  if (hex.length <= chars) return hex;
  return `${hex.slice(0, chars)}…`;
}

export type ItemVisualKind =
  | "folder"
  | "doc"
  | "sheet"
  | "code"
  | "pdf"
  | "image"
  | "video"
  | "audio"
  | "archive"
  | "text"
  | "file";

export function getItemVisualKind(item: Pick<DriveItem, "item_type" | "mime_type" | "extension" | "name">): ItemVisualKind {
  if (item.item_type === "folder") return "folder";
  if (item.item_type === "doc") return "doc";
  if (item.item_type === "sheet") return "sheet";
  if (item.item_type === "code") return "code";

  const ext = (item.extension || "").toLowerCase();
  const mime = (item.mime_type || "").toLowerCase();

  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  if (mime.startsWith("image/") || IMAGE_EXTS.has(ext)) {
    return "image";
  }
  if (mime.startsWith("video/") || VIDEO_EXTS.has(ext)) {
    return "video";
  }
  if (mime.startsWith("audio/") || AUDIO_EXTS.has(ext)) {
    return "audio";
  }
  if (ARCHIVE_EXTS.has(ext) || mime.includes("zip")) {
    return "archive";
  }
  if (SHEET_EXTS.has(ext) || mime === "text/csv") {
    return "sheet";
  }
  if (
    CODE_EXTS.has(ext) ||
    mime.includes("json") ||
    mime.includes("javascript") ||
    mime.includes("typescript")
  ) {
    return "code";
  }
  if (mime.startsWith("text/") || ext === "txt" || ext === "log") {
    return "text";
  }
  return "file";
}

export function isEditableTextKind(item: Pick<DriveItem, "item_type" | "mime_type" | "extension" | "name">): boolean {
  const kind = getItemVisualKind(item);
  return kind === "doc" || kind === "sheet" || kind === "code" || kind === "text";
}

export function isImageKind(item: Pick<DriveItem, "item_type" | "mime_type" | "extension" | "name">): boolean {
  return getItemVisualKind(item) === "image";
}
