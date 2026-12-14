import { NextResponse } from "next/server";
import { verifyPassword } from "@/lib/crypto";
import { reconstructFileVersion } from "@/lib/orchestrator";
import { getServiceDb } from "@/lib/supabase";

function validateShareStatus(share: {
  revoked: boolean;
  expires_at: string | null;
  max_downloads: number | null;
  download_count: number;
}): { ok: true } | { ok: false; reason: string; status: number } {
  if (share.revoked) {
    return { ok: false, reason: "This share link has been revoked by the owner.", status: 410 };
  }
  if (share.expires_at && new Date(share.expires_at).getTime() <= Date.now()) {
    return { ok: false, reason: "This share link has expired.", status: 410 };
  }
  if (
    share.max_downloads !== null &&
    Number(share.download_count) >= Number(share.max_downloads)
  ) {
    return {
      ok: false,
      reason: "Maximum download limit for this share link has been reached.",
      status: 410,
    };
  }
  return { ok: true };
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const db = getServiceDb();

    const { data: share } = await db
      .from("share_links")
      .select("*")
      .eq("token", token)
      .single();
    if (!share) {
      return NextResponse.json({ error: "Share link not found." }, { status: 404 });
    }

    const check = validateShareStatus(share);
    const { data: file } = await db
      .from("files")
      .select("file_id, filename, mime_type, file_size, current_version, status")
      .eq("file_id", share.file_id)
      .single();

    let versionNumber = file?.current_version ?? 1;
    let fileChecksum = "";
    if (share.version_id) {
      const { data: ver } = await db
        .from("file_versions")
        .select("version_number, file_checksum, file_size")
        .eq("version_id", share.version_id)
        .single();
      if (ver) {
        versionNumber = ver.version_number;
        fileChecksum = ver.file_checksum;
      }
    } else if (file) {
      const { data: ver } = await db
        .from("file_versions")
        .select("file_checksum")
        .eq("file_id", file.file_id)
        .eq("version_number", file.current_version)
        .single();
      fileChecksum = ver?.file_checksum ?? "";
    }

    return NextResponse.json({
      active: check.ok,
      unavailableReason: check.ok ? null : check.reason,
      requiresPassword: Boolean(share.password_hash),
      expiresAt: share.expires_at,
      maxDownloads: share.max_downloads,
      downloadCount: share.download_count,
      file: file
        ? {
            filename: file.filename,
            mime_type: file.mime_type,
            file_size: file.file_size,
            version_number: versionNumber,
            file_checksum: fileChecksum,
            status: file.status,
          }
        : null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Share lookup failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const db = getServiceDb();

    const { data: share } = await db
      .from("share_links")
      .select("*")
      .eq("token", token)
      .single();
    if (!share) {
      return NextResponse.json({ error: "Share link not found." }, { status: 404 });
    }

    const check = validateShareStatus(share);
    if (!check.ok) {
      return NextResponse.json({ error: check.reason }, { status: check.status });
    }

    const body = (await req.json().catch(() => ({}))) as { password?: string };
    if (share.password_hash) {
      if (!body.password || !verifyPassword(body.password, share.password_hash)) {
        return NextResponse.json(
          { error: "Incorrect share password." },
          { status: 401 }
        );
      }
    }

    let targetVersion: number | undefined;
    if (share.version_id) {
      const { data: ver } = await db
        .from("file_versions")
        .select("version_number")
        .eq("version_id", share.version_id)
        .single();
      targetVersion = ver?.version_number;
    }

    const result = await reconstructFileVersion({
      fileId: share.file_id,
      versionNumber: targetVersion,
      recordTelemetry: true,
    });

    await db
      .from("share_links")
      .update({ download_count: Number(share.download_count) + 1 })
      .eq("share_id", share.share_id);

    return new NextResponse(new Uint8Array(result.bytes), {
      headers: {
        "Content-Type": result.file.mime_type || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(result.file.filename)}"`,
        "X-VaultShard-SHA256": result.version.file_checksum,
        "X-VaultShard-Retrieval-Ms": String(result.durationMs),
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Share download failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
