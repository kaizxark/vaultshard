import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { generateShareToken, hashPassword } from "@/lib/crypto";
import { hasRole, recordActivity, resolveItemAccess } from "@/lib/permissions";
import { getActiveActor, getServiceDb } from "@/lib/supabase";
import type { ShareRole } from "@/lib/types";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const actor = await getActiveActor();
    const access = await resolveItemAccess(id, actor);
    if (!access || !hasRole(access.role, "editor")) {
      return NextResponse.json({ error: "Permission denied." }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      accessRole?: ShareRole;
      allowDownload?: boolean;
      password?: string | null;
      expiresAt?: string | null;
      maxDownloads?: number | null;
    };

    const accessRole: ShareRole =
      body.accessRole && ["viewer", "commenter", "editor"].includes(body.accessRole)
        ? body.accessRole
        : "viewer";

    const token = generateShareToken();
    const passwordHash = body.password?.trim() ? hashPassword(body.password.trim()) : null;

    const db = getServiceDb();
    const { data: link, error } = await db
      .from("share_links")
      .insert({
        item_id: id,
        token,
        access_role: accessRole,
        allow_download: body.allowDownload ?? true,
        password_hash: passwordHash,
        expires_at: body.expiresAt || null,
        max_downloads:
          body.maxDownloads && Number(body.maxDownloads) > 0
            ? Number(body.maxDownloads)
            : null,
        created_by: actor.id,
      })
      .select("*")
      .single();

    if (error || !link) {
      throw new Error(error?.message || "Failed to create share link.");
    }

    await recordActivity({
      itemId: id,
      actor,
      action: "shared",
      details: { linkCreated: true, accessRole, passwordProtected: Boolean(passwordHash) },
    });

    return NextResponse.json(
      {
        shareLink: {
          ...link,
          has_password: Boolean(link.password_hash),
          password_hash: undefined,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return apiError(err, "Failed to create share link.");
  }
}
