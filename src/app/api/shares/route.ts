import { NextResponse } from "next/server";
import { generateShareToken, hashPassword } from "@/lib/crypto";
import { logSystemEvent } from "@/lib/orchestrator";
import { getActiveActor, getServiceDb } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const actor = await getActiveActor();
    const db = getServiceDb();
    const url = new URL(req.url);
    const fileId = url.searchParams.get("fileId");

    let query = db
      .from("share_links")
      .select(
        "share_id, file_id, version_id, token, password_hash, expires_at, max_downloads, download_count, revoked, created_by, created_at"
      )
      .order("created_at", { ascending: false });

    if (fileId) {
      query = query.eq("file_id", fileId);
    }

    const { data: shares, error } = await query;
    if (error) throw new Error(error.message);

    // Filter to shares belonging to files visible to actor
    const { data: files } = await db
      .from("files")
      .select("file_id, filename, owner_id, is_public_demo")
      .or(`is_public_demo.eq.true,owner_id.eq.${actor.id}`);
    const fileMap = new Map((files ?? []).map((f) => [f.file_id, f]));

    const filtered = (shares ?? [])
      .filter((s) => fileMap.has(s.file_id))
      .map(({ password_hash, ...rest }) => ({
        ...rest,
        has_password: Boolean(password_hash),
        filename: fileMap.get(rest.file_id)?.filename ?? "file",
      }));

    return NextResponse.json({ shares: filtered });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to list shares.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const actor = await getActiveActor();
    const db = getServiceDb();
    const body = (await req.json()) as {
      fileId: string;
      versionId?: string | null;
      expiresInHours?: number | null;
      password?: string | null;
      maxDownloads?: number | null;
    };

    const { data: file } = await db
      .from("files")
      .select("file_id, filename, owner_id, is_public_demo")
      .eq("file_id", body.fileId)
      .single();
    if (!file) return NextResponse.json({ error: "File not found." }, { status: 404 });
    if (!file.is_public_demo && file.owner_id !== actor.id) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 403 });
    }

    const token = generateShareToken();
    const expiresAt =
      body.expiresInHours && body.expiresInHours > 0
        ? new Date(Date.now() + Number(body.expiresInHours) * 3600 * 1000).toISOString()
        : null;
    const passwordHash =
      body.password && body.password.trim().length > 0
        ? hashPassword(body.password.trim())
        : null;

    const { data: created, error } = await db
      .from("share_links")
      .insert({
        file_id: body.fileId,
        version_id: body.versionId ?? null,
        token,
        password_hash: passwordHash,
        expires_at: expiresAt,
        max_downloads:
          body.maxDownloads && Number(body.maxDownloads) > 0
            ? Number(body.maxDownloads)
            : null,
        created_by: actor.id,
      })
      .select(
        "share_id, file_id, version_id, token, expires_at, max_downloads, download_count, revoked, created_by, created_at"
      )
      .single();

    if (error || !created) throw new Error(error?.message || "Failed to create share.");

    await logSystemEvent({
      eventType: "SHARE",
      severity: "info",
      fileId: file.file_id,
      message: `Issued ${passwordHash ? "password-protected " : ""}share link for ${file.filename}${expiresAt ? ` (expires in ${body.expiresInHours}h)` : ""}.`,
    });

    return NextResponse.json({
      share: { ...created, has_password: Boolean(passwordHash) },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create share link.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
