import crypto from "node:crypto";

export function sha256Hex(data: Buffer | Uint8Array | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function generateShareToken(): string {
  return crypto.randomBytes(16).toString("base64url");
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[\r\n\0\\/:*?"<>|]/g, "_")
    .trim()
    .slice(0, 180);
  return cleaned || "untitled";
}

export function extractExtension(filename: string): string {
  const base = filename.split("/").pop() || filename;
  const idx = base.lastIndexOf(".");
  if (idx <= 0 || idx === base.length - 1) return "";
  return base.slice(idx + 1).toLowerCase().slice(0, 16);
}

const MIME_BY_EXT: Record<string, string> = {
  vdoc: "application/vnd.vaultshard.doc+json",
  vsheet: "application/vnd.vaultshard.sheet+json",
  md: "text/markdown",
  markdown: "text/markdown",
  txt: "text/plain",
  csv: "text/csv",
  json: "application/json",
  ts: "text/typescript",
  tsx: "text/typescript",
  js: "text/javascript",
  jsx: "text/javascript",
  py: "text/x-python",
  html: "text/html",
  css: "text/css",
  sql: "text/sql",
  yaml: "text/yaml",
  yml: "text/yaml",
  xml: "application/xml",
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  avif: "image/avif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  zip: "application/zip",
  gz: "application/gzip",
  tar: "application/x-tar",
};

export function inferMimeType(filename: string, provided?: string): string {
  const ext = extractExtension(filename);
  if (provided && provided !== "application/octet-stream" && provided.trim()) {
    return provided.trim();
  }
  return MIME_BY_EXT[ext] || "application/octet-stream";
}
