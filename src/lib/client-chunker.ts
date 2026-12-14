"use client";

export interface ChunkUploadProgress {
  phase: "hashing" | "initializing" | "uploading" | "finalizing" | "done" | "error";
  filename: string;
  totalChunks: number;
  completedChunks: number;
  lastPlacements: Array<{
    chunkIndex: number;
    checksum: string;
    nodes: Array<{ node_id: string; role: string }>;
  }>;
  error?: string;
}

async function sha256BufferHex(buffer: ArrayBuffer): Promise<string> {
  const hashBuf = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function uploadFileInChunks(params: {
  file: File;
  chunkSizeBytes: number;
  replicationFactor: number;
  existingFileId?: string | null;
  versionNotes?: string | null;
  isPublicDemo?: boolean;
  onProgress: (p: ChunkUploadProgress) => void;
}) {
  const { file, chunkSizeBytes, replicationFactor, onProgress } = params;
  const totalChunks = Math.max(1, Math.ceil(file.size / chunkSizeBytes));
  const startedAt = performance.now();

  onProgress({
    phase: "hashing",
    filename: file.name,
    totalChunks,
    completedChunks: 0,
    lastPlacements: [],
  });

  const fullBuffer = await file.arrayBuffer();
  const fileChecksum = await sha256BufferHex(fullBuffer);

  onProgress({
    phase: "initializing",
    filename: file.name,
    totalChunks,
    completedChunks: 0,
    lastPlacements: [],
  });

  const initRes = await fetch("/api/upload/init", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename: file.name,
      mimeType: file.type || "application/octet-stream",
      fileSize: file.size,
      fileChecksum,
      chunkSizeBytes,
      replicationFactor,
      existingFileId: params.existingFileId ?? null,
      versionNotes: params.versionNotes ?? null,
      isPublicDemo: params.isPublicDemo,
    }),
  });

  const initJson = await initRes.json();
  if (!initRes.ok) {
    throw new Error(initJson.error || "Failed to initialize chunked upload.");
  }

  const placements: ChunkUploadProgress["lastPlacements"] = [];

  for (let idx = 0; idx < totalChunks; idx++) {
    const start = idx * chunkSizeBytes;
    const end = Math.min(file.size, start + chunkSizeBytes);
    const slice = fullBuffer.slice(start, end);
    const chunkChecksum = await sha256BufferHex(slice);

    const form = new FormData();
    form.append("fileId", initJson.fileId);
    form.append("versionId", initJson.versionId);
    form.append("chunkIndex", String(idx));
    form.append("expectedChecksum", chunkChecksum);
    form.append("chunk", new Blob([slice], { type: "application/octet-stream" }));

    const chunkRes = await fetch("/api/upload/chunk", {
      method: "POST",
      body: form,
    });
    const chunkJson = await chunkRes.json();
    if (!chunkRes.ok) {
      throw new Error(chunkJson.error || `Failed on chunk #${idx}.`);
    }

    placements.push({
      chunkIndex: idx,
      checksum: chunkChecksum,
      nodes: (chunkJson.placedNodes || []).map(
        (n: { node_id: string; role: string }) => ({
          node_id: n.node_id,
          role: n.role,
        })
      ),
    });

    onProgress({
      phase: "uploading",
      filename: file.name,
      totalChunks,
      completedChunks: idx + 1,
      lastPlacements: [...placements],
    });
  }

  onProgress({
    phase: "finalizing",
    filename: file.name,
    totalChunks,
    completedChunks: totalChunks,
    lastPlacements: placements,
  });

  const durationMs = Math.max(25, Math.round(performance.now() - startedAt));
  const finRes = await fetch("/api/upload/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fileId: initJson.fileId,
      versionId: initJson.versionId,
      durationMs,
    }),
  });

  const finJson = await finRes.json();
  if (!finRes.ok) {
    throw new Error(finJson.error || "Failed to finalize upload.");
  }

  onProgress({
    phase: "done",
    filename: file.name,
    totalChunks,
    completedChunks: totalChunks,
    lastPlacements: placements,
  });

  return { fileId: initJson.fileId, versionNumber: initJson.versionNumber, ...finJson };
}
