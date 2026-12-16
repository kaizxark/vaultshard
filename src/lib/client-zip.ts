import { zipSync } from "fflate";

export interface ZipManifestEntry {
  id: string;
  relativePath: string;
  url: string;
  sizeBytes: number;
}

export async function downloadManifestAsZip(
  entries: ZipManifestEntry[],
  archiveName = "vaultshard-download.zip",
  onProgress?: (completed: number, total: number) => void
): Promise<void> {
  if (entries.length === 0) {
    throw new Error("No downloadable files found in selection.");
  }

  // Single file shortcut: download directly without wrapping in ZIP
  if (entries.length === 1 && !entries[0].relativePath.includes("/")) {
    const res = await fetch(entries[0].url);
    if (!res.ok) throw new Error("Failed to download file.");
    const blob = await res.blob();
    triggerBlobDownload(blob, entries[0].relativePath);
    onProgress?.(1, 1);
    return;
  }

  const zipFiles: Record<string, Uint8Array> = {};
  const seenPaths = new Map<string, number>();
  let completed = 0;

  // Fetch with bounded concurrency (4 at a time)
  const queue = [...entries];
  async function worker() {
    while (queue.length > 0) {
      const entry = queue.shift();
      if (!entry) break;
      const res = await fetch(entry.url);
      if (!res.ok) throw new Error(`Failed to fetch ${entry.relativePath}`);
      const buf = new Uint8Array(await res.arrayBuffer());

      // Deduplicate identical archive paths
      let finalPath = entry.relativePath;
      const count = seenPaths.get(finalPath) ?? 0;
      seenPaths.set(finalPath, count + 1);
      if (count > 0) {
        const dot = finalPath.lastIndexOf(".");
        finalPath =
          dot > 0
            ? `${finalPath.slice(0, dot)} (${count})${finalPath.slice(dot)}`
            : `${finalPath} (${count})`;
      }

      zipFiles[finalPath] = buf;
      completed++;
      onProgress?.(completed, entries.length);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(4, entries.length) }, () => worker())
  );

  const zipped = zipSync(zipFiles, { level: 6 });
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  const blob = new Blob([copy.buffer], { type: "application/zip" });
  triggerBlobDownload(blob, archiveName);
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
