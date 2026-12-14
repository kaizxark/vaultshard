import { NextResponse } from "next/server";
import { deleteVaultFile } from "@/lib/orchestrator";
import { getActiveActor, getServiceDb } from "@/lib/supabase";

export async function GET(
  req: Request,
  context: { params: Promise<{ fileId: string }> }
) {
  try {
    const { fileId } = await context.params;
    const actor = await getActiveActor();
    const db = getServiceDb();

    const { data: file } = await db
      .from("files")
      .select("*")
      .eq("file_id", fileId)
      .single();

    if (!file) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }
    if (!file.is_public_demo && file.owner_id !== actor.id) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 403 });
    }

    const url = new URL(req.url);
    const requestedVersion = url.searchParams.get("version");

    const { data: versions } = await db
      .from("file_versions")
      .select("*")
      .eq("file_id", fileId)
      .order("version_number", { ascending: false });

    const activeVerNum = requestedVersion
      ? Number(requestedVersion)
      : file.current_version;
    const targetVer =
      (versions ?? []).find((v) => v.version_number === activeVerNum) ??
      versions?.[0];

    const { data: chunks } = targetVer
      ? await db
          .from("chunks")
          .select("*")
          .eq("version_id", targetVer.version_id)
          .order("chunk_index", { ascending: true })
      : { data: [] };

    const chunkIds = (chunks ?? []).map((c) => c.chunk_id);
    const { data: replicas } = chunkIds.length
      ? await db
          .from("chunk_replicas")
          .select("*")
          .in("chunk_id", chunkIds)
          .order("replica_role", { ascending: true })
      : { data: [] };

    const { data: shares } = await db
      .from("share_links")
      .select(
        "share_id, file_id, version_id, token, password_hash, expires_at, max_downloads, download_count, revoked, created_by, created_at"
      )
      .eq("file_id", fileId)
      .order("created_at", { ascending: false });

    const safeShares = (shares ?? []).map(({ password_hash, ...rest }) => ({
      ...rest,
      has_password: Boolean(password_hash),
    }));

    return NextResponse.json({
      file,
      versions: versions ?? [],
      selectedVersion: targetVer ?? null,
      chunks: (chunks ?? []).map((c) => ({
        ...c,
        replicas: (replicas ?? []).filter((r) => r.chunk_id === c.chunk_id),
      })),
      shares: safeShares,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load file details.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ fileId: string }> }
) {
  try {
    const { fileId } = await context.params;
    const actor = await getActiveActor();
    await deleteVaultFile({ actor, fileId });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete file.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
