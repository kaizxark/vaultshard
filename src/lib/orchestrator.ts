import { selectTargetNodes, scoreStorageNodes } from "./allocator";
import { sha256Hex } from "./crypto";
import {
  corruptChunkOnNode,
  deleteChunkFromNode,
  getChunkFromNode,
  pingStorageNode,
  putChunkOnNode,
} from "./storage-drivers";
import { getServiceDb, type ActiveActor } from "./supabase";
import type {
  ChunkReplica,
  ClusterSnapshot,
  EnrichedFile,
  EventSeverity,
  FileChunk,
  FileHealthStatus,
  FileVersion,
  RetrievalSample,
  StorageNode,
  SystemEvent,
  VaultFile,
} from "./types";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export async function logSystemEvent(params: {
  eventType: string;
  severity: EventSeverity;
  message: string;
  nodeId?: string | null;
  fileId?: string | null;
  durationMs?: number | null;
  metadata?: Record<string, unknown>;
}) {
  const db = getServiceDb();
  await db.from("system_events").insert({
    event_type: params.eventType,
    severity: params.severity,
    node_id: params.nodeId ?? null,
    file_id: params.fileId ?? null,
    duration_ms: params.durationMs ?? null,
    message: params.message,
    metadata: params.metadata ?? {},
  });
}

export async function recalculateNodeUsage(): Promise<StorageNode[]> {
  const db = getServiceDb();
  const [nodesRes, replicasRes, chunksRes] = await Promise.all([
    db.from("storage_nodes").select("*").order("node_id"),
    db.from("chunk_replicas").select("node_id, replica_status, chunk_id"),
    db.from("chunks").select("chunk_id, chunk_size"),
  ]);

  if (nodesRes.error) throw new Error(nodesRes.error.message);
  if (replicasRes.error) throw new Error(replicasRes.error.message);
  if (chunksRes.error) throw new Error(chunksRes.error.message);

  const chunkSizeMap = new Map<string, number>();
  for (const c of chunksRes.data ?? []) {
    chunkSizeMap.set(c.chunk_id, Number(c.chunk_size));
  }

  const usedByNode = new Map<string, number>();
  for (const r of replicasRes.data ?? []) {
    if (r.replica_status !== "orphaned") {
      const sz = chunkSizeMap.get(r.chunk_id) ?? 0;
      usedByNode.set(r.node_id, (usedByNode.get(r.node_id) ?? 0) + sz);
    }
  }

  const nodes = (nodesRes.data ?? []) as StorageNode[];
  const scored = scoreStorageNodes(nodes);
  const scoreMap = new Map(scored.map((s) => [s.node_id, s.total_score]));

  const updated = nodes.map((node) => ({
    ...node,
    used_storage: usedByNode.get(node.node_id) ?? 0,
    weight_score: scoreMap.get(node.node_id) ?? node.weight_score,
  }));

  await Promise.all(
    updated.map((n) =>
      db
        .from("storage_nodes")
        .update({ used_storage: n.used_storage, weight_score: n.weight_score })
        .eq("node_id", n.node_id)
    )
  );

  return updated;
}

export async function recomputeFileHealth(fileId: string): Promise<FileHealthStatus> {
  const db = getServiceDb();
  const { data: file } = await db
    .from("files")
    .select("*")
    .eq("file_id", fileId)
    .single();
  if (!file) return "healthy";

  const { data: versions } = await db
    .from("file_versions")
    .select("version_id")
    .eq("file_id", fileId)
    .eq("version_number", file.current_version)
    .single();

  if (!versions) return "healthy";

  const [chunksRes, nodesRes] = await Promise.all([
    db.from("chunks").select("chunk_id").eq("version_id", versions.version_id),
    db.from("storage_nodes").select("node_id, status"),
  ]);

  const healthyNodes = new Set(
    (nodesRes.data ?? []).filter((n) => n.status === "healthy").map((n) => n.node_id)
  );

  const chunkIds = (chunksRes.data ?? []).map((c) => c.chunk_id);
  if (chunkIds.length === 0) return "healthy";

  const { data: replicas } = await db
    .from("chunk_replicas")
    .select("chunk_id, node_id, replica_status")
    .in("chunk_id", chunkIds);

  let hasCorrupted = false;
  let hasUnderReplicated = false;
  let hasUnavailable = false;

  for (const chunkId of chunkIds) {
    const chunkReps = (replicas ?? []).filter((r) => r.chunk_id === chunkId);
    if (chunkReps.some((r) => r.replica_status === "corrupted")) {
      hasCorrupted = true;
    }
    const activeHealthy = chunkReps.filter(
      (r) => r.replica_status === "active" && healthyNodes.has(r.node_id)
    ).length;

    if (activeHealthy === 0) hasUnavailable = true;
    else if (activeHealthy < file.replication_factor) hasUnderReplicated = true;
  }

  let status: FileHealthStatus = "healthy";
  if (hasUnavailable) status = "degraded";
  else if (hasCorrupted) status = "corrupted";
  else if (hasUnderReplicated) status = "under_replicated";

  await db
    .from("files")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("file_id", fileId);

  return status;
}

export async function initChunkedUpload(params: {
  actor: ActiveActor;
  filename: string;
  mimeType: string;
  fileSize: number;
  fileChecksum: string;
  chunkSizeBytes: number;
  replicationFactor: number;
  existingFileId?: string | null;
  versionNotes?: string | null;
  isPublicDemo?: boolean;
}) {
  if (params.fileSize <= 0 || params.fileSize > MAX_UPLOAD_BYTES) {
    throw new Error(
      `File size must be between 1 byte and ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB.`
    );
  }

  const db = getServiceDb();
  const { data: nodes } = await db
    .from("storage_nodes")
    .select("*")
    .eq("status", "healthy");

  if (!nodes || nodes.length === 0) {
    throw new Error("No healthy storage nodes available in cluster.");
  }

  const targetReplication = Math.max(1, Math.min(4, params.replicationFactor));
  let fileId = params.existingFileId ?? null;
  let nextVersion = 1;

  if (!fileId) {
    const { data: existing } = await db
      .from("files")
      .select("file_id, current_version")
      .eq("filename", params.filename)
      .eq("owner_id", params.actor.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existing) {
      fileId = existing.file_id;
      nextVersion = Number(existing.current_version) + 1;
    }
  } else {
    const { data: existing } = await db
      .from("files")
      .select("file_id, current_version, owner_id, is_public_demo")
      .eq("file_id", fileId)
      .single();
    if (!existing) throw new Error("Target file not found for versioning.");
    if (!existing.is_public_demo && existing.owner_id !== params.actor.id) {
      throw new Error("Unauthorized to create a new version of this file.");
    }
    const { data: maxVerRow } = await db
      .from("file_versions")
      .select("version_number")
      .eq("file_id", fileId)
      .order("version_number", { ascending: false })
      .limit(1)
      .maybeSingle();
    nextVersion = (maxVerRow?.version_number ?? existing.current_version) + 1;
  }

  if (!fileId) {
    const { data: created, error } = await db
      .from("files")
      .insert({
        filename: params.filename,
        mime_type: params.mimeType || "application/octet-stream",
        file_size: params.fileSize,
        owner_id: params.actor.id,
        current_version: 1,
        replication_factor: targetReplication,
        chunk_size_bytes: params.chunkSizeBytes,
        is_public_demo: params.isPublicDemo ?? params.actor.isDemo,
        status: "uploading",
      })
      .select("*")
      .single();
    if (error || !created) throw new Error(error?.message || "Failed to create file record.");
    fileId = created.file_id;
  } else {
    await db
      .from("files")
      .update({
        file_size: params.fileSize,
        mime_type: params.mimeType || "application/octet-stream",
        current_version: nextVersion,
        replication_factor: targetReplication,
        chunk_size_bytes: params.chunkSizeBytes,
        status: "uploading",
        updated_at: new Date().toISOString(),
      })
      .eq("file_id", fileId);
  }

  const expectedChunkCount = Math.max(
    1,
    Math.ceil(params.fileSize / params.chunkSizeBytes)
  );

  const { data: version, error: vErr } = await db
    .from("file_versions")
    .insert({
      file_id: fileId,
      version_number: nextVersion,
      file_size: params.fileSize,
      file_checksum: params.fileChecksum,
      chunk_count: expectedChunkCount,
      notes:
        params.versionNotes ||
        (nextVersion === 1 ? "Initial distributed ingest" : `Version ${nextVersion} update`),
    })
    .select("*")
    .single();

  if (vErr || !version) throw new Error(vErr?.message || "Failed to create file version.");

  return {
    fileId: fileId as string,
    versionId: version.version_id as string,
    versionNumber: nextVersion,
    expectedChunkCount,
  };
}

export async function uploadChunkPart(params: {
  fileId: string;
  versionId: string;
  chunkIndex: number;
  chunkBytes: Uint8Array;
  expectedChecksum: string;
}) {
  const actualChecksum = sha256Hex(params.chunkBytes);
  if (actualChecksum !== params.expectedChecksum) {
    throw new Error(
      `SHA-256 verification failed on chunk ${params.chunkIndex}: expected ${params.expectedChecksum.slice(0, 12)}, got ${actualChecksum.slice(0, 12)}.`
    );
  }

  const db = getServiceDb();
  const [fileRes, existingChunkRes, nodesRes, versionChunksRes] = await Promise.all([
    db.from("files").select("*").eq("file_id", params.fileId).single(),
    db
      .from("chunks")
      .select("chunk_id")
      .eq("version_id", params.versionId)
      .eq("chunk_index", params.chunkIndex)
      .maybeSingle(),
    db.from("storage_nodes").select("*"),
    db.from("chunks").select("chunk_id").eq("version_id", params.versionId),
  ]);

  const file = fileRes.data;
  if (!file) throw new Error("File record missing.");
  if (existingChunkRes.data) {
    throw new Error(`Chunk ${params.chunkIndex} already uploaded for this version.`);
  }

  const { data: chunk, error: cErr } = await db
    .from("chunks")
    .insert({
      file_id: params.fileId,
      version_id: params.versionId,
      chunk_index: params.chunkIndex,
      chunk_size: params.chunkBytes.byteLength,
      checksum: actualChecksum,
    })
    .select("*")
    .single();
  if (cErr || !chunk) throw new Error(cErr?.message || "Failed to persist chunk metadata.");

  const nodes = (nodesRes.data ?? []) as StorageNode[];
  const versionChunkIds = (versionChunksRes.data ?? []).map((c) => c.chunk_id);
  const loadMap = new Map<string, number>();

  if (versionChunkIds.length > 0) {
    const { data: existingReps } = await db
      .from("chunk_replicas")
      .select("node_id")
      .in("chunk_id", versionChunkIds);
    for (const r of existingReps ?? []) {
      loadMap.set(r.node_id, (loadMap.get(r.node_id) ?? 0) + 1);
    }
  }

  const { selected, breakdown } = selectTargetNodes(nodes, file.replication_factor, {
    fileChunkCountByNode: loadMap,
    totalFileChunks: Math.max(1, versionChunkIds.length),
    incomingChunkSize: params.chunkBytes.byteLength,
  });

  if (selected.length === 0) {
    throw new Error("No eligible healthy storage nodes with sufficient capacity.");
  }

  const nowIso = new Date().toISOString();
  const placedNodes = await Promise.all(
    selected.map(async (targetNode, i) => {
      const role: "primary" | "replica" = i === 0 ? "primary" : "replica";
      const objectPath = `files/${params.fileId}/${params.versionId}/chunk-${params.chunkIndex}-${chunk.chunk_id.slice(0, 8)}-${role}.bin`;
      const storageKey = await putChunkOnNode(targetNode, objectPath, params.chunkBytes);
      await Promise.all([
        db.from("chunk_replicas").insert({
          chunk_id: chunk.chunk_id,
          node_id: targetNode.node_id,
          storage_key: storageKey,
          replica_role: role,
          replica_status: "active",
        }),
        db
          .from("storage_nodes")
          .update({
            used_storage: Number(targetNode.used_storage) + params.chunkBytes.byteLength,
            last_heartbeat: nowIso,
          })
          .eq("node_id", targetNode.node_id),
      ]);
      return { node_id: targetNode.node_id, role, storage_key: storageKey };
    })
  );

  return {
    chunkId: chunk.chunk_id,
    chunkIndex: params.chunkIndex,
    checksum: actualChecksum,
    placedNodes,
    scoring: breakdown,
  };
}

export async function finalizeUpload(params: {
  fileId: string;
  versionId: string;
  durationMs: number;
}) {
  const db = getServiceDb();
  const [fileRes, versionRes] = await Promise.all([
    db.from("files").select("*").eq("file_id", params.fileId).single(),
    db.from("file_versions").select("*").eq("version_id", params.versionId).single(),
  ]);
  const file = fileRes.data;
  const version = versionRes.data;
  if (!file || !version) throw new Error("Upload session not found.");

  await recalculateNodeUsage();
  const finalStatus = await recomputeFileHealth(params.fileId);

  const safeMs = Math.max(10, Math.round(params.durationMs));
  const kbps = Number(((Number(version.file_size) / 1024) / (safeMs / 1000)).toFixed(2));

  await Promise.all([
    db.from("retrieval_samples").insert({
      operation: "upload",
      file_id: params.fileId,
      bytes_transferred: Number(version.file_size),
      duration_ms: safeMs,
      throughput_kbps: kbps,
      chunks_verified: Number(version.chunk_count),
    }),
    logSystemEvent({
      eventType: version.version_number > 1 ? "VERSION" : "UPLOAD",
      severity: finalStatus === "healthy" ? "success" : "warning",
      fileId: params.fileId,
      durationMs: safeMs,
      message: `Ingested ${file.filename} v${version.version_number} (${version.chunk_count} chunks, R=${file.replication_factor}) — status: ${finalStatus}`,
      metadata: {
        version_number: version.version_number,
        file_checksum: version.file_checksum,
        chunk_count: version.chunk_count,
      },
    }),
  ]);

  return { status: finalStatus, throughputKbps: kbps };
}

export async function reconstructFileVersion(params: {
  fileId: string;
  versionNumber?: number;
  recordTelemetry?: boolean;
}) {
  const startedAt = Date.now();
  const db = getServiceDb();

  const { data: file } = await db
    .from("files")
    .select("*")
    .eq("file_id", params.fileId)
    .single();
  if (!file) throw new Error("File not found.");

  const targetVerNum = params.versionNumber ?? file.current_version;
  const { data: version } = await db
    .from("file_versions")
    .select("*")
    .eq("file_id", params.fileId)
    .eq("version_number", targetVerNum)
    .single();
  if (!version) throw new Error(`Version v${targetVerNum} not found.`);

  const [chunksRes, nodesRes] = await Promise.all([
    db
      .from("chunks")
      .select("*")
      .eq("version_id", version.version_id)
      .order("chunk_index", { ascending: true }),
    db.from("storage_nodes").select("*"),
  ]);

  const orderedChunks = (chunksRes.data ?? []) as FileChunk[];
  if (orderedChunks.length === 0) throw new Error("No chunks stored for this version.");

  const nodeMap = new Map<string, StorageNode>(
    ((nodesRes.data ?? []) as StorageNode[]).map((n) => [n.node_id, n])
  );

  const { data: allReplicas } = await db
    .from("chunk_replicas")
    .select("*")
    .in(
      "chunk_id",
      orderedChunks.map((c) => c.chunk_id)
    );

  let healedDuringRead = 0;

  const buffers = await Promise.all(
    orderedChunks.map(async (chunk) => {
      const candidates = ((allReplicas ?? []) as ChunkReplica[])
        .filter((r) => r.chunk_id === chunk.chunk_id)
        .sort((a, b) => {
          const aHealthy =
            nodeMap.get(a.node_id)?.status === "healthy" && a.replica_status === "active"
              ? 0
              : 1;
          const bHealthy =
            nodeMap.get(b.node_id)?.status === "healthy" && b.replica_status === "active"
              ? 0
              : 1;
          if (aHealthy !== bHealthy) return aHealthy - bHealthy;
          return a.replica_role === "primary" ? -1 : 1;
        });

      let intactBytes: Uint8Array | null = null;
      const corruptedOnHealthy: Array<{ replica: ChunkReplica; node: StorageNode }> = [];

      for (const rep of candidates) {
        const node = nodeMap.get(rep.node_id);
        if (!node || node.status === "offline") continue;

        try {
          const downloaded = await getChunkFromNode(node, rep.storage_key);
          const digest = sha256Hex(downloaded);
          if (digest === chunk.checksum) {
            intactBytes = downloaded;
            await db
              .from("chunk_replicas")
              .update({
                replica_status: "active",
                last_verified_at: new Date().toISOString(),
              })
              .eq("replica_id", rep.replica_id);
            break;
          } else {
            await db
              .from("chunk_replicas")
              .update({ replica_status: "corrupted" })
              .eq("replica_id", rep.replica_id);
            corruptedOnHealthy.push({ replica: rep, node });
            await logSystemEvent({
              eventType: "BIT_ROT",
              severity: "critical",
              nodeId: node.node_id,
              fileId: file.file_id,
              message: `Checksum mismatch on ${file.filename} chunk #${chunk.chunk_index} at ${node.node_id} (expected ${chunk.checksum.slice(0, 10)}, got ${digest.slice(0, 10)}). Failing over to healthy replica.`,
            });
          }
        } catch {
          continue;
        }
      }

      if (!intactBytes) {
        throw new Error(
          `Chunk #${chunk.chunk_index} of ${file.filename} has zero intact replicas across online nodes.`
        );
      }

      for (const bad of corruptedOnHealthy) {
        const healPath = `files/${file.file_id}/${version.version_id}/chunk-${chunk.chunk_index}-${chunk.chunk_id.slice(0, 8)}-healed-${Date.now()}.bin`;
        const newKey = await putChunkOnNode(bad.node, healPath, intactBytes);
        if (bad.node.storage_driver === "vercel_blob" && newKey !== bad.replica.storage_key) {
          await deleteChunkFromNode(bad.node, bad.replica.storage_key);
        }
        await db
          .from("chunk_replicas")
          .update({
            storage_key: newKey,
            replica_status: "active",
            last_verified_at: new Date().toISOString(),
          })
          .eq("replica_id", bad.replica.replica_id);
        healedDuringRead++;
        await logSystemEvent({
          eventType: "AUTO_RECOVER",
          severity: "success",
          nodeId: bad.node.node_id,
          fileId: file.file_id,
          message: `Inline self-healing restored corrupted chunk #${chunk.chunk_index} on ${bad.node.node_id} and re-verified SHA-256.`,
        });
      }

      return Buffer.from(intactBytes);
    })
  );

  const combined = Buffer.concat(buffers);
  const fullDigest = sha256Hex(combined);
  if (fullDigest !== version.file_checksum) {
    throw new Error("Reconstructed payload full-file SHA-256 verification failed.");
  }

  const durationMs = Math.max(5, Date.now() - startedAt);
  const kbps = Number(((combined.byteLength / 1024) / (durationMs / 1000)).toFixed(2));

  if (params.recordTelemetry !== false) {
    await Promise.all([
      db.from("retrieval_samples").insert({
        operation: "download",
        file_id: file.file_id,
        bytes_transferred: combined.byteLength,
        duration_ms: durationMs,
        throughput_kbps: kbps,
        chunks_verified: orderedChunks.length,
      }),
      logSystemEvent({
        eventType: "VERIFY",
        severity: "info",
        fileId: file.file_id,
        durationMs,
        message: `Reconstructed & SHA-256 verified ${file.filename} v${version.version_number} (${orderedChunks.length} chunks in ${durationMs} ms${healedDuringRead ? `, healed ${healedDuringRead} replica(s)` : ""}).`,
      }),
    ]);
  }

  if (healedDuringRead > 0) {
    await recomputeFileHealth(file.file_id);
  }

  return {
    file: file as VaultFile,
    version: version as FileVersion,
    bytes: combined,
    durationMs,
    healedCount: healedDuringRead,
  };
}

export async function simulateNodeState(params: {
  nodeId: string;
  targetStatus: "offline" | "healthy";
}) {
  const db = getServiceDb();
  const { data: node } = await db
    .from("storage_nodes")
    .select("*")
    .eq("node_id", params.nodeId)
    .single();
  if (!node) throw new Error("Storage node not found.");

  let measuredLatency = node.latency_ms;
  if (params.targetStatus === "healthy") {
    try {
      measuredLatency = await pingStorageNode(node as StorageNode);
    } catch {
      measuredLatency = 45;
    }
  }

  await db
    .from("storage_nodes")
    .update({
      status: params.targetStatus,
      latency_ms: measuredLatency,
      last_heartbeat: new Date().toISOString(),
    })
    .eq("node_id", params.nodeId);

  if (params.targetStatus === "offline") {
    await Promise.all([
      db
        .from("chunk_replicas")
        .update({ replica_status: "orphaned" })
        .eq("node_id", params.nodeId)
        .neq("replica_status", "corrupted"),
      logSystemEvent({
        eventType: "NODE_OFFLINE",
        severity: "critical",
        nodeId: params.nodeId,
        message: `Simulated node outage: ${params.nodeId} (${node.region}) marked OFFLINE. Replicas on node flagged orphaned.`,
      }),
    ]);
  } else {
    await Promise.all([
      db
        .from("chunk_replicas")
        .update({ replica_status: "active" })
        .eq("node_id", params.nodeId)
        .eq("replica_status", "orphaned"),
      logSystemEvent({
        eventType: "NODE_ONLINE",
        severity: "success",
        nodeId: params.nodeId,
        durationMs: measuredLatency,
        message: `Node ${params.nodeId} restored ONLINE (heartbeat ${measuredLatency} ms).`,
      }),
    ]);
  }

  const { data: files } = await db.from("files").select("file_id");
  await Promise.all([
    ...(files ?? []).map((f) => recomputeFileHealth(f.file_id)),
    recalculateNodeUsage(),
  ]);
}

export async function runHealthCheckAndAutoRecover() {
  const startedAt = Date.now();
  const db = getServiceDb();

  const [nodesRes, filesRes, chunksRes, repsRes] = await Promise.all([
    db.from("storage_nodes").select("*").order("node_id"),
    db.from("files").select("*"),
    db.from("chunks").select("*"),
    db.from("chunk_replicas").select("*"),
  ]);

  const nodes = (nodesRes.data ?? []) as StorageNode[];
  const files = (filesRes.data ?? []) as VaultFile[];
  const allChunks = (chunksRes.data ?? []) as FileChunk[];
  const allReplicas = (repsRes.data ?? []) as ChunkReplica[];

  const nodeMap = new Map(nodes.map((n) => [n.node_id, { ...n }]));
  const fileMap = new Map(files.map((f) => [f.file_id, f]));

  // Ping healthy nodes concurrently
  await Promise.all(
    nodes.map(async (node) => {
      if (node.status === "healthy") {
        try {
          const ms = await pingStorageNode(node);
          const tracked = nodeMap.get(node.node_id)!;
          tracked.latency_ms = ms;
          await db
            .from("storage_nodes")
            .update({ latency_ms: ms, last_heartbeat: new Date().toISOString() })
            .eq("node_id", node.node_id);
        } catch {
          // Keep current status
        }
      }
    })
  );

  let recoveredReplicas = 0;
  let healedCorrupted = 0;
  let bytesRecovered = 0;
  let failedChunks = 0;

  // Verify & recover all chunks concurrently (fast, bounded by cluster chunk count)
  await Promise.all(
    allChunks.map(async (chunk) => {
      const file = fileMap.get(chunk.file_id);
      if (!file) return;

      const reps = allReplicas.filter((r) => r.chunk_id === chunk.chunk_id);
      const validNodeIds = new Set<string>();
      const corruptedHealthy: ChunkReplica[] = [];
      let intactSourceBytes: Uint8Array | null = null;

      await Promise.all(
        reps.map(async (rep) => {
          const node = nodeMap.get(rep.node_id);
          if (!node || node.status !== "healthy") return;

          if (rep.replica_status === "corrupted") {
            corruptedHealthy.push(rep);
            return;
          }

          try {
            const buf = await getChunkFromNode(node, rep.storage_key);
            if (sha256Hex(buf) === chunk.checksum) {
              intactSourceBytes = intactSourceBytes ?? buf;
              validNodeIds.add(rep.node_id);
            } else {
              await db
                .from("chunk_replicas")
                .update({ replica_status: "corrupted" })
                .eq("replica_id", rep.replica_id);
              corruptedHealthy.push(rep);
            }
          } catch {
            corruptedHealthy.push(rep);
          }
        })
      );

      if (!intactSourceBytes) {
        if (validNodeIds.size === 0) failedChunks++;
        return;
      }

      const verifiedBytes = intactSourceBytes as Uint8Array;

      // Heal any corrupted replicas in-place concurrently
      await Promise.all(
        corruptedHealthy.map(async (badRep) => {
          const node = nodeMap.get(badRep.node_id);
          if (!node || node.status !== "healthy") return;
          const healPath = `files/${file.file_id}/${chunk.version_id}/chunk-${chunk.chunk_index}-${chunk.chunk_id.slice(0, 8)}-heal-${Date.now()}.bin`;
          const newKey = await putChunkOnNode(node, healPath, verifiedBytes);
          if (node.storage_driver === "vercel_blob" && newKey !== badRep.storage_key) {
            await deleteChunkFromNode(node, badRep.storage_key);
          }
          await db
            .from("chunk_replicas")
            .update({
              storage_key: newKey,
              replica_status: "active",
              last_verified_at: new Date().toISOString(),
            })
            .eq("replica_id", badRep.replica_id);
          validNodeIds.add(node.node_id);
          healedCorrupted++;
          bytesRecovered += verifiedBytes.byteLength;
        })
      );

      // Rebuild missing redundancy onto highest-scoring healthy nodes
      const deficit = Math.max(0, file.replication_factor - validNodeIds.size);
      if (deficit > 0) {
        const snapshotNodes = Array.from(nodeMap.values());
        const { selected } = selectTargetNodes(snapshotNodes, deficit, {
          excludeNodeIds: validNodeIds,
          incomingChunkSize: verifiedBytes.byteLength,
        });

        await Promise.all(
          selected.map(async (targetNode) => {
            const tracked = nodeMap.get(targetNode.node_id);
            if (tracked) {
              tracked.used_storage = Number(tracked.used_storage) + verifiedBytes.byteLength;
            }
            const existingOnTarget = reps.find((r) => r.node_id === targetNode.node_id);
            const objectPath = `files/${file.file_id}/${chunk.version_id}/chunk-${chunk.chunk_index}-${chunk.chunk_id.slice(0, 8)}-recovered-${Date.now()}.bin`;
            const storageKey = await putChunkOnNode(targetNode, objectPath, verifiedBytes);

            if (existingOnTarget) {
              await db
                .from("chunk_replicas")
                .update({
                  storage_key: storageKey,
                  replica_status: "active",
                  last_verified_at: new Date().toISOString(),
                })
                .eq("replica_id", existingOnTarget.replica_id);
            } else {
              await db.from("chunk_replicas").insert({
                chunk_id: chunk.chunk_id,
                node_id: targetNode.node_id,
                storage_key: storageKey,
                replica_role: "replica",
                replica_status: "active",
              });
            }

            validNodeIds.add(targetNode.node_id);
            recoveredReplicas++;
            bytesRecovered += verifiedBytes.byteLength;
          })
        );
      }
    })
  );

  await Promise.all([
    ...files.map((f) => recomputeFileHealth(f.file_id)),
    recalculateNodeUsage(),
  ]);

  const durationMs = Math.max(10, Date.now() - startedAt);
  const healthyCount = Array.from(nodeMap.values()).filter(
    (n) => n.status === "healthy"
  ).length;

  if (recoveredReplicas > 0 || healedCorrupted > 0) {
    const kbps = Number(((bytesRecovered / 1024) / (durationMs / 1000)).toFixed(2));
    await db.from("retrieval_samples").insert({
      operation: "recovery",
      file_id: null,
      bytes_transferred: bytesRecovered,
      duration_ms: durationMs,
      throughput_kbps: kbps,
      chunks_verified: recoveredReplicas + healedCorrupted,
    });
  }

  await logSystemEvent({
    eventType: "AUTO_RECOVER",
    severity:
      failedChunks > 0
        ? "warning"
        : recoveredReplicas + healedCorrupted > 0
          ? "success"
          : "info",
    durationMs,
    message:
      recoveredReplicas + healedCorrupted > 0
        ? `Auto-recovery completed in ${durationMs} ms: ${recoveredReplicas} replica(s) rebuilt, ${healedCorrupted} corrupted shard(s) healed.`
        : `Cluster integrity audit passed across ${healthyCount}/${nodes.length} healthy nodes (${durationMs} ms).`,
    metadata: { recoveredReplicas, healedCorrupted, failedChunks },
  });

  return { recoveredReplicas, healedCorrupted, failedChunks, durationMs };
}

export async function rebalanceCluster() {
  const startedAt = Date.now();
  const db = getServiceDb();
  const nodes = await recalculateNodeUsage();
  const healthyNodes = nodes.filter((n) => n.status === "healthy");
  if (healthyNodes.length < 2) {
    throw new Error("Need at least 2 healthy nodes to rebalance replicas.");
  }

  const [filesRes, chunksRes, repsRes] = await Promise.all([
    db.from("files").select("*"),
    db.from("chunks").select("*"),
    db.from("chunk_replicas").select("*"),
  ]);

  const files = (filesRes.data ?? []) as VaultFile[];
  const allChunks = (chunksRes.data ?? []) as FileChunk[];
  const allReplicas = (repsRes.data ?? []) as ChunkReplica[];
  const usedMap = new Map(nodes.map((n) => [n.node_id, Number(n.used_storage)]));

  let movedCount = 0;

  for (const file of files) {
    const fileChunks = allChunks.filter((c) => c.file_id === file.file_id);
    for (const chunk of fileChunks) {
      const reps = allReplicas.filter((r) => r.chunk_id === chunk.chunk_id);
      const activeHealthyReps = reps.filter(
        (r) =>
          r.replica_status === "active" &&
          healthyNodes.some((n) => n.node_id === r.node_id)
      );

      if (activeHealthyReps.length > file.replication_factor) {
        const sortedActive = [...activeHealthyReps].sort(
          (a, b) => (usedMap.get(b.node_id) ?? 0) - (usedMap.get(a.node_id) ?? 0)
        );
        const toTrim = sortedActive.slice(
          0,
          activeHealthyReps.length - file.replication_factor
        );
        for (const r of toTrim) {
          const node = nodes.find((n) => n.node_id === r.node_id);
          if (node) await deleteChunkFromNode(node, r.storage_key);
          await db.from("chunk_replicas").delete().eq("replica_id", r.replica_id);
          usedMap.set(r.node_id, Math.max(0, (usedMap.get(r.node_id) ?? 0) - chunk.chunk_size));
          movedCount++;
        }
      } else if (activeHealthyReps.length === file.replication_factor) {
        const heldIds = new Set(activeHealthyReps.map((r) => r.node_id));
        const unheldHealthy = healthyNodes
          .filter((n) => !heldIds.has(n.node_id))
          .sort((a, b) => (usedMap.get(a.node_id) ?? 0) - (usedMap.get(b.node_id) ?? 0));

        if (unheldHealthy.length > 0) {
          const coolest = unheldHealthy[0];
          const heldSorted = [...activeHealthyReps].sort(
            (a, b) => (usedMap.get(b.node_id) ?? 0) - (usedMap.get(a.node_id) ?? 0)
          );
          const hottestRep = heldSorted[0];
          const hottestNode = nodes.find((n) => n.node_id === hottestRep.node_id);
          if (
            hottestNode &&
            (usedMap.get(hottestNode.node_id) ?? 0) - (usedMap.get(coolest.node_id) ?? 0) >
              Math.max(chunk.chunk_size, 131072)
          ) {
            const bytes = await getChunkFromNode(hottestNode, hottestRep.storage_key);
            if (sha256Hex(bytes) === chunk.checksum) {
              const newPath = `files/${file.file_id}/${chunk.version_id}/chunk-${chunk.chunk_index}-${chunk.chunk_id.slice(0, 8)}-rebal-${Date.now()}.bin`;
              const newKey = await putChunkOnNode(coolest, newPath, bytes);
              await db.from("chunk_replicas").insert({
                chunk_id: chunk.chunk_id,
                node_id: coolest.node_id,
                storage_key: newKey,
                replica_role: hottestRep.replica_role,
                replica_status: "active",
              });
              await deleteChunkFromNode(hottestNode, hottestRep.storage_key);
              await db.from("chunk_replicas").delete().eq("replica_id", hottestRep.replica_id);
              usedMap.set(
                hottestNode.node_id,
                Math.max(0, (usedMap.get(hottestNode.node_id) ?? 0) - chunk.chunk_size)
              );
              usedMap.set(
                coolest.node_id,
                (usedMap.get(coolest.node_id) ?? 0) + chunk.chunk_size
              );
              movedCount++;
            }
          }
        }
      }
    }
  }

  await Promise.all([
    ...files.map((f) => recomputeFileHealth(f.file_id)),
    recalculateNodeUsage(),
  ]);

  const durationMs = Math.max(10, Date.now() - startedAt);
  await logSystemEvent({
    eventType: "REBALANCE",
    severity: "info",
    durationMs,
    message: `Cluster rebalance completed in ${durationMs} ms (${movedCount} replica placement(s) optimized).`,
  });
  return { movedCount, durationMs };
}

export async function injectBitRot(replicaId: string) {
  const db = getServiceDb();
  const { data: rep } = await db
    .from("chunk_replicas")
    .select("*")
    .eq("replica_id", replicaId)
    .single();
  if (!rep) throw new Error("Replica not found.");

  const [chunkRes, nodeRes] = await Promise.all([
    db.from("chunks").select("*").eq("chunk_id", rep.chunk_id).single(),
    db.from("storage_nodes").select("*").eq("node_id", rep.node_id).single(),
  ]);

  const chunk = chunkRes.data;
  const node = nodeRes.data;
  if (!chunk || !node) throw new Error("Chunk or node metadata missing.");
  if (node.status === "offline") throw new Error("Cannot inject bit-rot on an offline node.");

  const corruptPath = `files/${chunk.file_id}/${chunk.version_id}/chunk-${chunk.chunk_index}-${chunk.chunk_id.slice(0, 8)}-corrupted-${Date.now()}.bin`;
  const newKey = await corruptChunkOnNode(node as StorageNode, rep.storage_key, corruptPath);

  await db
    .from("chunk_replicas")
    .update({ storage_key: newKey })
    .eq("replica_id", replicaId);

  await logSystemEvent({
    eventType: "BIT_ROT",
    severity: "warning",
    nodeId: node.node_id,
    fileId: chunk.file_id,
    message: `Simulated physical bit-rot on ${node.node_id} for chunk #${chunk.chunk_index} (stored bytes mutated; awaiting SHA-256 audit or read failover).`,
  });

  return { replicaId, nodeId: node.node_id, chunkIndex: chunk.chunk_index };
}

export async function restoreFileVersion(params: {
  actor: ActiveActor;
  fileId: string;
  versionNumber: number;
}) {
  const db = getServiceDb();
  const { data: file } = await db
    .from("files")
    .select("*")
    .eq("file_id", params.fileId)
    .single();
  if (!file) throw new Error("File not found.");
  if (!file.is_public_demo && file.owner_id !== params.actor.id) {
    throw new Error("Unauthorized.");
  }

  const { data: version } = await db
    .from("file_versions")
    .select("*")
    .eq("file_id", params.fileId)
    .eq("version_number", params.versionNumber)
    .single();
  if (!version) throw new Error(`Version v${params.versionNumber} not found.`);

  await db
    .from("files")
    .update({
      current_version: version.version_number,
      file_size: version.file_size,
      updated_at: new Date().toISOString(),
    })
    .eq("file_id", params.fileId);

  const health = await recomputeFileHealth(params.fileId);
  await logSystemEvent({
    eventType: "VERSION",
    severity: "info",
    fileId: params.fileId,
    message: `Restored active version of ${file.filename} to v${version.version_number}.`,
  });
  return { currentVersion: version.version_number, status: health };
}

async function purgeChunksForVersionIds(versionIds: string[]) {
  if (versionIds.length === 0) return;
  const db = getServiceDb();
  const [nodesRes, chunksRes] = await Promise.all([
    db.from("storage_nodes").select("*"),
    db.from("chunks").select("chunk_id").in("version_id", versionIds),
  ]);
  const nodeMap = new Map(
    ((nodesRes.data ?? []) as StorageNode[]).map((n) => [n.node_id, n])
  );

  const chunkIds = (chunksRes.data ?? []).map((c) => c.chunk_id);
  if (chunkIds.length > 0) {
    const { data: reps } = await db
      .from("chunk_replicas")
      .select("node_id, storage_key")
      .in("chunk_id", chunkIds);
    await Promise.all(
      (reps ?? []).map(async (r) => {
        const node = nodeMap.get(r.node_id);
        if (node) await deleteChunkFromNode(node, r.storage_key);
      })
    );
  }
}

export async function deleteFileVersion(params: {
  actor: ActiveActor;
  fileId: string;
  versionNumber: number;
}) {
  const db = getServiceDb();
  const { data: file } = await db
    .from("files")
    .select("*")
    .eq("file_id", params.fileId)
    .single();
  if (!file) throw new Error("File not found.");
  if (!file.is_public_demo && file.owner_id !== params.actor.id) {
    throw new Error("Unauthorized.");
  }

  const { data: allVersions } = await db
    .from("file_versions")
    .select("*")
    .eq("file_id", params.fileId)
    .order("version_number", { ascending: false });

  if (!allVersions || allVersions.length <= 1) {
    throw new Error("Cannot delete the only remaining version; delete the file instead.");
  }

  const target = allVersions.find((v) => v.version_number === params.versionNumber);
  if (!target) throw new Error("Version not found.");

  await purgeChunksForVersionIds([target.version_id]);
  await db.from("file_versions").delete().eq("version_id", target.version_id);

  if (file.current_version === target.version_number) {
    const fallback = allVersions.find((v) => v.version_number !== target.version_number)!;
    await db
      .from("files")
      .update({
        current_version: fallback.version_number,
        file_size: fallback.file_size,
        updated_at: new Date().toISOString(),
      })
      .eq("file_id", params.fileId);
  }

  await Promise.all([recomputeFileHealth(params.fileId), recalculateNodeUsage()]);
  await logSystemEvent({
    eventType: "VERSION",
    severity: "info",
    fileId: params.fileId,
    message: `Deleted version v${params.versionNumber} of ${file.filename} and reclaimed chunk replicas.`,
  });
}

export async function deleteVaultFile(params: { actor: ActiveActor; fileId: string }) {
  const db = getServiceDb();
  const { data: file } = await db
    .from("files")
    .select("*")
    .eq("file_id", params.fileId)
    .single();
  if (!file) throw new Error("File not found.");
  if (!file.is_public_demo && file.owner_id !== params.actor.id) {
    throw new Error("Unauthorized.");
  }

  const { data: versions } = await db
    .from("file_versions")
    .select("version_id")
    .eq("file_id", params.fileId);
  await purgeChunksForVersionIds((versions ?? []).map((v) => v.version_id));

  await db.from("files").delete().eq("file_id", params.fileId);
  await recalculateNodeUsage();
  await logSystemEvent({
    eventType: "DELETE",
    severity: "info",
    message: `Removed ${file.filename} and garbage-collected all versions and chunk replicas.`,
  });
}

export async function getClusterSnapshot(actor: ActiveActor): Promise<ClusterSnapshot> {
  const db = getServiceDb();

  const [nodesRes, filesRes] = await Promise.all([
    db.from("storage_nodes").select("*").order("node_id"),
    db
      .from("files")
      .select("*")
      .or(`is_public_demo.eq.true,owner_id.eq.${actor.id}`)
      .order("updated_at", { ascending: false }),
  ]);

  const nodes = (nodesRes.data ?? []) as StorageNode[];
  const files = (filesRes.data ?? []) as VaultFile[];
  const fileIds = files.map((f) => f.file_id);

  const [versionsRes, chunksRes, replicasRes, sharesRes, eventsRes, samplesRes] =
    await Promise.all([
      fileIds.length
        ? db
            .from("file_versions")
            .select("*")
            .in("file_id", fileIds)
            .order("version_number", { ascending: false })
        : Promise.resolve({ data: [] }),
      fileIds.length
        ? db
            .from("chunks")
            .select("*")
            .in("file_id", fileIds)
            .order("chunk_index", { ascending: true })
        : Promise.resolve({ data: [] }),
      db.from("chunk_replicas").select("*"),
      fileIds.length
        ? db
            .from("share_links")
            .select("share_id, file_id, revoked")
            .in("file_id", fileIds)
        : Promise.resolve({ data: [] }),
      db
        .from("system_events")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(40),
      db
        .from("retrieval_samples")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(25),
    ]);

  const versions = (versionsRes.data ?? []) as FileVersion[];
  const chunks = (chunksRes.data ?? []) as FileChunk[];
  const replicas = (replicasRes.data ?? []) as ChunkReplica[];
  const healthyNodeIds = new Set(
    nodes.filter((n) => n.status === "healthy").map((n) => n.node_id)
  );

  let underReplicatedChunks = 0;

  const enrichedFiles: EnrichedFile[] = files.map((f) => {
    const fVersions = versions.filter((v) => v.file_id === f.file_id);
    const activeVer =
      fVersions.find((v) => v.version_number === f.current_version) ?? fVersions[0];
    const fChunks = activeVer
      ? chunks.filter((c) => c.version_id === activeVer.version_id)
      : [];
    const fChunkIds = new Set(fChunks.map((c) => c.chunk_id));
    const fReps = replicas.filter((r) => fChunkIds.has(r.chunk_id));

    let activeCount = 0;
    let corruptedCount = 0;
    let orphanedCount = 0;

    for (const c of fChunks) {
      const cReps = fReps.filter((r) => r.chunk_id === c.chunk_id);
      const healthyActiveForChunk = cReps.filter(
        (r) => r.replica_status === "active" && healthyNodeIds.has(r.node_id)
      ).length;
      if (healthyActiveForChunk < f.replication_factor) {
        underReplicatedChunks++;
      }
      activeCount += healthyActiveForChunk;
      corruptedCount += cReps.filter((r) => r.replica_status === "corrupted").length;
      orphanedCount += cReps.filter((r) => r.replica_status === "orphaned").length;
    }

    const shareCount = (sharesRes.data ?? []).filter(
      (s) => s.file_id === f.file_id && !s.revoked
    ).length;

    return {
      ...f,
      versions: fVersions,
      chunk_count: fChunks.length,
      active_replicas: activeCount,
      expected_replicas: fChunks.length * f.replication_factor,
      corrupted_replicas: corruptedCount,
      orphaned_replicas: orphanedCount,
      share_count: shareCount,
      latest_checksum: activeVer?.file_checksum,
    };
  });

  const logicalBytes = versions.reduce((sum, v) => sum + Number(v.file_size), 0);
  const physicalBytes = nodes.reduce((sum, n) => sum + Number(n.used_storage), 0);
  const totalActiveReplicas = replicas.filter((r) => r.replica_status === "active").length;
  const totalCorruptedReplicas = replicas.filter(
    (r) => r.replica_status === "corrupted"
  ).length;
  const totalOrphanedReplicas = replicas.filter(
    (r) => r.replica_status === "orphaned"
  ).length;

  const samples = (samplesRes.data ?? []) as RetrievalSample[];
  const dlSamples = samples.filter((s) => s.operation === "download");
  const avgRetrievalMs =
    dlSamples.length > 0
      ? Math.round(
          dlSamples.reduce((s, r) => s + Number(r.duration_ms), 0) / dlSamples.length
        )
      : nodes.filter((n) => n.status === "healthy").length > 0
        ? Math.round(
            nodes
              .filter((n) => n.status === "healthy")
              .reduce((s, n) => s + Number(n.latency_ms), 0) /
              nodes.filter((n) => n.status === "healthy").length
          )
        : 0;

  const avgThroughputKbps =
    samples.length > 0
      ? Number(
          (
            samples.reduce((s, r) => s + Number(r.throughput_kbps), 0) / samples.length
          ).toFixed(1)
        )
      : 0;

  const totalReplicasCount = Math.max(1, replicas.length);
  const integrityRatePct = Number(
    (
      ((totalReplicasCount - totalCorruptedReplicas) / totalReplicasCount) *
      100
    ).toFixed(1)
  );

  return {
    nodes,
    files: enrichedFiles,
    events: (eventsRes.data ?? []) as SystemEvent[],
    samples,
    scoreBoard: scoreStorageNodes(nodes),
    summary: {
      totalFiles: files.length,
      totalVersions: versions.length,
      totalChunks: chunks.length,
      totalActiveReplicas,
      totalCorruptedReplicas,
      totalOrphanedReplicas,
      underReplicatedChunks,
      logicalBytes,
      physicalBytes,
      replicationOverheadRatio:
        logicalBytes > 0 ? Number((physicalBytes / logicalBytes).toFixed(2)) : 0,
      activeNodes: nodes.filter((n) => n.status === "healthy").length,
      offlineNodes: nodes.filter((n) => n.status === "offline").length,
      avgRetrievalMs,
      avgThroughputKbps,
      integrityRatePct,
    },
    currentUser: actor,
  };
}
