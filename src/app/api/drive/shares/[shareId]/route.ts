import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { hashPassword } from "@/lib/crypto";
import { hasRole, resolveItemAccess } from "@/lib/permissions";
import { getActiveActor, getServiceDb } from "@/lib/supabase";
import type { ShareRole } from "@/lib/types";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ shareId: string }> }
) {
  try {
    const { shareId } = await context.params;
    const actor = await getActiveActor();
    const db = getServiceDb();

    const { data: existing } = await db
      .from("share_links")
      .select("*")
      .eq("id", shareId)
      .single();

    if (!existing) {
      return NextResponse.json({ error: "Share link not found." }, { status: 404 });
    }

    const access = await resolveItemAccess(existing.item_id, actor);
    if (!access || !hasRole(access.role, "editor")) {
      return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    }

    const body = (await req.json()) as {
      accessRole?: ShareRole;
      allowDownload?: boolean;
      password?: string | null;
      expiresAt?: string | null;
      maxDownloads?: number | null;
      revoked?: boolean;
    };

    const patch: Record<string, unknown> = {};
    if (body.accessRole && ["viewer", "commenter", "editor"].includes(body.accessRole)) {
      patch.access_role = body.accessRole;
    }
    if (typeof body.allowDownload === "boolean") {
      patch.allow_download = body.allowDownload;
    }
    if (Object.prototype.hasOwnProperty.call(body, "password")) {
      patch.password_hash = body.password?.trim() ? hashPassword(body.password.trim()) : null;
    }
    if (Object.prototype.hasOwnProperty.call(body, "expiresAt")) {
      patch.expires_at = body.expiresAt || null;
    }
    if (Object.prototype.hasOwnProperty.call(body, "maxDownloads")) {
      patch.max_downloads =
        body.maxDownloads && Number(body.maxDownloads) > 0 ? Number(body.maxDownloads) : null;
    }
    if (typeof body.revoked === "boolean") {
      patch.revoked = body.revoked;
    }

    const { data: updated, error } = await db
      .from("share_links")
      .update(patch)
      .eq("id", shareId)
      .select("*")
      .single();

    if (error || !updated) throw new Error(error?.message || "Update failed.");

    return NextResponse.json({
      shareLink: {
        ...updated,
        has_password: Boolean(updated.password_hash),
        password_hash: undefined,
      },
    });
  } catch (err) {
    return apiError(err, "Failed to update share link.");
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ shareId: string }> }
) {
  try {
    const { shareId } = await context.params;
    const actor = await getActiveActor();
    const db = getServiceDb();

    const { data: existing } = await db
      .from("share_links")
      .select("id, item_id")
      .eq("id", shareId)
      .single();

    if (!existing) {
      return NextResponse.json({ error: "Share link not found." }, { status: 404 });
    }

    const access = await resolveItemAccess(existing.item_id, actor);
    if (!access || !hasRole(access.role, "editor")) {
      return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    }

    await db.from("share_links").update({ revoked: true }).eq("id", shareId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err, "Failed to revoke share link.");
  }
}
