import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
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

    const body = (await req.json()) as { email: string; role: ShareRole };
    const email = (body.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Valid email address is required." }, { status: 400 });
    }
    if (!["viewer", "commenter", "editor"].includes(body.role)) {
      return NextResponse.json({ error: "Invalid permission role." }, { status: 400 });
    }

    const db = getServiceDb();
    const { data: userRow } = await db
      .from("users")
      .select("user_id")
      .eq("email", email)
      .maybeSingle();

    const { data: perm, error } = await db
      .from("item_permissions")
      .upsert(
        {
          item_id: id,
          grantee_email: email,
          grantee_user_id: userRow?.user_id ?? null,
          role: body.role,
          granted_by: actor.id,
        },
        { onConflict: "item_id,grantee_email" }
      )
      .select("*")
      .single();

    if (error || !perm) {
      throw new Error(error?.message || "Failed to share item.");
    }

    await recordActivity({
      itemId: id,
      actor,
      action: "shared",
      details: { email, role: body.role },
    });

    return NextResponse.json({ permission: perm }, { status: 201 });
  } catch (err) {
    return apiError(err, "Failed to update permissions.");
  }
}

export async function DELETE(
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

    const url = new URL(req.url);
    const permissionId = url.searchParams.get("permissionId");
    if (!permissionId) {
      return NextResponse.json({ error: "permissionId query parameter required." }, { status: 400 });
    }

    const db = getServiceDb();
    await db
      .from("item_permissions")
      .delete()
      .eq("id", permissionId)
      .eq("item_id", id);

    await recordActivity({
      itemId: id,
      actor,
      action: "unshared",
      details: { permissionId },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err, "Failed to remove permission.");
  }
}
