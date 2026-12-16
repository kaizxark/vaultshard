import type { UploadQueueTask } from "./types";

export interface DroppedFileEntry {
  file: File;
  relativePath: string; // e.g., "Design/Icons/logo.svg" or "notes.txt"
}

export async function computeBrowserSha256(file: File): Promise<string | null> {
  if (file.size > 25 * 1024 * 1024 || typeof crypto === "undefined" || !crypto.subtle) {
    return null;
  }
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function extractDroppedEntries(dataTransfer: DataTransfer): Promise<DroppedFileEntry[]> {
  const results: DroppedFileEntry[] = [];
  const items = Array.from(dataTransfer.items || []);

  async function walkEntry(entry: FileSystemEntry, prefix: string): Promise<void> {
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => {
        (entry as FileSystemFileEntry).file(resolve, reject);
      });
      const rel = prefix ? `${prefix}/${file.name}` : file.name;
      results.push({ file, relativePath: rel });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      const readAll = async (): Promise<FileSystemEntry[]> => {
        const all: FileSystemEntry[] = [];
        while (true) {
          const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
            reader.readEntries(resolve, reject);
          });
          if (!batch.length) break;
          all.push(...batch);
        }
        return all;
      };
      const children = await readAll();
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      for (const ch of children) {
        await walkEntry(ch, nextPrefix);
      }
    }
  }

  const hasWebkitEntries = items.some(
    (it) => typeof (it as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry === "function"
  );

  if (hasWebkitEntries) {
    for (const item of items) {
      const entry = (
        item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }
      ).webkitGetAsEntry?.();
      if (entry) {
        await walkEntry(entry, "");
      }
    }
  }

  if (results.length === 0 && dataTransfer.files.length > 0) {
    for (const file of Array.from(dataTransfer.files)) {
      results.push({
        file,
        relativePath: file.webkitRelativePath || file.name,
      });
    }
  }

  return results;
}

function xhrUploadToSignedUrl(
  signedUrl: string,
  file: File,
  onProgress: (pct: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", signedUrl, true);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`Storage upload error (${xhr.status}): ${xhr.responseText || xhr.statusText}`));
      }
    };
    xhr.onerror = () => reject(new Error("Network error while uploading to cloud storage."));

    const formData = new FormData();
    formData.append("cacheControl", "3600");
    formData.append("", file);
    xhr.send(formData);
  });
}

export async function runUploadBatch(params: {
  entries: DroppedFileEntry[];
  baseParentId: string | null;
  existingItemId?: string | null;
  vaultProtected?: boolean;
  onTasksChange: (updater: (prev: UploadQueueTask[]) => UploadQueueTask[]) => void;
  onFileUploaded?: () => Promise<void> | void;
}) {
  const folderIdCache = new Map<string, string>();

  async function ensureFolderPath(folderSegments: string[]): Promise<string | null> {
    if (folderSegments.length === 0) return params.baseParentId;
    let currentParent = params.baseParentId;
    let accPath = "";

    for (const seg of folderSegments) {
      accPath = accPath ? `${accPath}/${seg}` : seg;
      const cached = folderIdCache.get(accPath);
      if (cached) {
        currentParent = cached;
        continue;
      }
      const res = await fetch("/api/drive/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: seg, parentId: currentParent }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Failed to create folder ${seg}`);
      folderIdCache.set(accPath, json.item.id);
      currentParent = json.item.id;
    }
    return currentParent;
  }

  const tasks: UploadQueueTask[] = params.entries.map((entry, idx) => ({
    id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    fileName: entry.file.name,
    fileSize: entry.file.size,
    parentId: params.baseParentId,
    progress: 0,
    status: "queued",
  }));

  params.onTasksChange((prev) => [...tasks, ...prev].slice(0, 30));

  const updateTask = (id: string, patch: Partial<UploadQueueTask>) => {
    params.onTasksChange((prev) =>
      prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
    );
  };

  for (let i = 0; i < params.entries.length; i++) {
    const entry = params.entries[i];
    const task = tasks[i];

    try {
      const segments = entry.relativePath.split("/").filter(Boolean);
      const dirSegments = segments.length > 1 ? segments.slice(0, -1) : [];
      const targetParentId = params.existingItemId
        ? params.baseParentId
        : await ensureFolderPath(dirSegments);

      updateTask(task.id, { status: "hashing", progress: 5 });
      const checksumSha256 = await computeBrowserSha256(entry.file);

      const initRes = await fetch("/api/drive/upload/init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: entry.file.name,
          mimeType: entry.file.type || "application/octet-stream",
          sizeBytes: entry.file.size,
          parentId: targetParentId,
          existingItemId: params.existingItemId ?? null,
          checksumSha256,
        }),
      });
      const initJson = await initRes.json();
      if (!initRes.ok) throw new Error(initJson.error || "Upload initialization failed.");

      updateTask(task.id, { status: "uploading", progress: 10 });
      await xhrUploadToSignedUrl(initJson.signedUrl, entry.file, (pct) => {
        updateTask(task.id, { progress: Math.max(10, pct) });
      });

      updateTask(task.id, { status: "finalizing", progress: 98 });
      const compRes = await fetch("/api/drive/upload/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: initJson.itemId,
          versionNumber: initJson.versionNumber,
          storagePath: initJson.storagePath,
          sizeBytes: entry.file.size,
          checksumSha256,
          vaultProtected: Boolean(params.vaultProtected),
        }),
      });
      const compJson = await compRes.json();
      if (!compRes.ok) throw new Error(compJson.error || "Upload finalization failed.");

      updateTask(task.id, { status: "done", progress: 100 });
      await params.onFileUploaded?.();
    } catch (err) {
      updateTask(task.id, {
        status: "error",
        error: err instanceof Error ? err.message : "Upload failed",
      });
    }
  }
}
