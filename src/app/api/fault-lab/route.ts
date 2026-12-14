import { NextResponse } from "next/server";
import { getActiveActor, getServiceDb } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await getActiveActor();
    const db = getServiceDb();

    const { data: nodes } = await db
      .from("storage_nodes")
      .select("*")
      .order("node_id");

    const { data: files } = await db
      .from("files")
      .select("*")
      .or(`is_public_demo.eq.true,owner_id.eq.${actor.id}`)
      .order("updated_at", { ascending: false });

    const fileIds = (files ?? []).map((f) => f.file_id);
    const { data: chunks } = fileIds.length
      ? await db
          .from("chunks")
          .select("*")
          .in("file_id", fileIds)
          .order("chunk_index", { ascending: true })
      : { data: [] };

    const chunkIds = (chunks ?? []).map((c) => c.chunk_id);
    const { data: replicas } = chunkIds.length
      ? await db.from("chunk_replicas").select("*").in("chunk_id", chunkIds)
      : { data: [] };

    const fileMap = new Map((files ?? []).map((f) => [f.file_id, f]));
    const healthyNodes = new Set(
      (nodes ?? []).filter((n) => n.status === "healthy").map((n) => n.node_id)
    );

    const matrix = (chunks ?? []).map((c) => {
      const f = fileMap.get(c.file_id);
      const reps = (replicas ?? []).filter((r) => r.chunk_id === c.chunk_id);
      const healthyCount = reps.filter(
        (r) => r.replica_status === "active" && healthyNodes.has(r.node_id)
      ).length;
      const targetR = f?.replication_factor ?? 2;

      return {
        chunk_id: c.chunk_id,
        file_id: c.file_id,
        filename: f?.filename ?? "file",
        chunk_index: c.chunk_index,
        chunk_size: c.chunk_size,
        checksum: c.checksum,
        target_replication: targetR,
        healthy_replicas: healthyCount,
        under_replicated: healthyCount < targetR,
        replicas: reps,
      };
    });

    return NextResponse.json({ nodes: nodes ?? [], matrix });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load fault matrix.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
