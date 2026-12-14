import { sha256Hex } from "./crypto";
import { finalizeUpload, initChunkedUpload, uploadChunkPart } from "./orchestrator";
import { getServiceDb } from "./supabase";

let seedPromise: Promise<void> | null = null;

export async function ensureSeededCluster(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    try {
      const db = getServiceDb();
      const { count } = await db
        .from("system_events")
        .select("event_id", { count: "exact", head: true });

      if ((count ?? 0) > 0) return;

      const demoUserId = process.env.VAULTSHARD_DEMO_USER_ID?.trim();
      const demoEmail =
        process.env.VAULTSHARD_DEMO_EMAIL?.trim() || "demo@vaultshard.vercel.app";
      if (!demoUserId) return;

      await db.from("users").upsert(
        {
          user_id: demoUserId,
          username: "demo-cluster",
          email: demoEmail,
          password_hash: "supabase_auth",
          role: "demo",
        },
        { onConflict: "user_id" }
      );

      const demoActor = {
        id: demoUserId,
        email: demoEmail,
        username: "demo-cluster",
        isDemo: true,
      };

      // Artifact 1: Cluster topology spec JSON (small 1-chunk file)
      const specText = JSON.stringify(
        {
          platform: "VaultShard",
          architecture: "Distributed Chunked Storage with Weighted Scoring",
          replication_default: 2,
          chunk_size_bytes: 262144,
          integrity_algorithm: "SHA-256",
          nodes: [
            { id: "node-iad1", driver: "vercel_blob", region: "iad1" },
            { id: "node-nrt1", driver: "supabase_storage", region: "ap-northeast-1" },
            { id: "node-eu1", driver: "supabase_storage", region: "eu-west" },
            { id: "node-bom1", driver: "supabase_storage", region: "ap-south" },
          ],
        },
        null,
        2
      );
      const specBytes = Buffer.from(specText, "utf8");

      // Artifact 2: Multi-chunk binary telemetry dataset (540 KB -> 3 chunks @ 256 KB)
      const binaryPayload = Buffer.alloc(540 * 1024);
      for (let i = 0; i < binaryPayload.length; i += 64) {
        const line = `VS-BLK-${String(i).padStart(8, "0")}-QUORUM-INTEGRITY-STREAM\n`;
        binaryPayload.write(line.slice(0, Math.min(64, binaryPayload.length - i)), i, "utf8");
      }

      // Artifact 3: Academic lab verification note (1-chunk markdown)
      const mdBytes = Buffer.from(
        `# VaultShard Distributed Verification Notes\n\n` +
          `Team: Sayyada Rida Aman (23DS045), Shaik Mohammed Ehtesham (23DS047), T N Poornesh (23DS052)\n` +
          `Course: Cloud Computing (22DS702) — Dept. of CSE(DS), SSIT Tumkur\n\n` +
          `## Fault Tolerance Checklist\n` +
          `- Upload multi-chunk payload across 4 storage nodes.\n` +
          `- Take any node OFFLINE in Fault Lab.\n` +
          `- Trigger Auto-Recovery to rebuild lost replicas onto surviving healthy nodes.\n` +
          `- Inject bit-rot corruption and run Audit / Download to confirm SHA-256 self-healing.\n`,
        "utf8"
      );

      const seeds = [
        {
          filename: "cluster-topology-spec.json",
          mimeType: "application/json",
          bytes: specBytes,
          chunkSize: 262144,
          replicationFactor: 2,
          notes: "Baseline cluster node manifest",
        },
        {
          filename: "telemetry-stream-540kb.bin",
          mimeType: "application/octet-stream",
          bytes: binaryPayload,
          chunkSize: 262144,
          replicationFactor: 2,
          notes: "Multi-shard replication test dataset (3 x 256 KB chunks)",
        },
        {
          filename: "fault-tolerance-runbook.md",
          mimeType: "text/markdown",
          bytes: mdBytes,
          chunkSize: 262144,
          replicationFactor: 3,
          notes: "Triple-replicated verification runbook (R=3)",
        },
      ];

      for (const item of seeds) {
        const t0 = Date.now();
        const fileChecksum = sha256Hex(item.bytes);
        const init = await initChunkedUpload({
          actor: demoActor,
          filename: item.filename,
          mimeType: item.mimeType,
          fileSize: item.bytes.byteLength,
          fileChecksum,
          chunkSizeBytes: item.chunkSize,
          replicationFactor: item.replicationFactor,
          versionNotes: item.notes,
          isPublicDemo: true,
        });

        for (let idx = 0; idx < init.expectedChunkCount; idx++) {
          const slice = item.bytes.subarray(
            idx * item.chunkSize,
            Math.min(item.bytes.byteLength, (idx + 1) * item.chunkSize)
          );
          await uploadChunkPart({
            fileId: init.fileId,
            versionId: init.versionId,
            chunkIndex: idx,
            chunkBytes: slice,
            expectedChecksum: sha256Hex(slice),
          });
        }

        await finalizeUpload({
          fileId: init.fileId,
          versionId: init.versionId,
          durationMs: Math.max(45, Date.now() - t0),
        });
      }
    } finally {
      seedPromise = null;
    }
  })();

  return seedPromise;
}
