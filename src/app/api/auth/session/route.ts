import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-utils";
import { getActiveActor, getAuthSessionClient, getServiceDb, getServiceStorage } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await getActiveActor();
    return NextResponse.json({ user: actor });
  } catch (err) {
    return apiError(err, "Failed to read session.", 500);
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action: "signin" | "signup" | "demo" | "signout";
      email?: string;
      password?: string;
      username?: string;
      displayName?: string;
    };

    const supa = await getAuthSessionClient();

    if (body.action === "signout") {
      await supa.auth.signOut();
      return NextResponse.json({ ok: true });
    }

    if (body.action === "demo") {
      const demoEmail = process.env.VAULTSHARD_DEMO_EMAIL?.trim();
      const demoPass = process.env.VAULTSHARD_DEMO_PASSWORD?.trim();
      if (!demoEmail || !demoPass) {
        return NextResponse.json({ error: "Demo workspace is not configured." }, { status: 500 });
      }
      const { data, error } = await supa.auth.signInWithPassword({
        email: demoEmail,
        password: demoPass,
      });
      if (error || !data.user) {
        return NextResponse.json(
          { error: error?.message || "Demo sign-in failed." },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true, email: data.user.email });
    }

    if (body.action === "signin") {
      if (!body.email || !body.password) {
        return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
      }
      const { data, error } = await supa.auth.signInWithPassword({
        email: body.email.trim().toLowerCase(),
        password: body.password,
      });
      if (error || !data.user) {
        return NextResponse.json(
          { error: error?.message || "Invalid email or password." },
          { status: 401 }
        );
      }
      return NextResponse.json({ ok: true, email: data.user.email });
    }

    if (body.action === "signup") {
      if (!body.email || !body.password || body.password.length < 6) {
        return NextResponse.json(
          { error: "Valid email and password (at least 6 characters) are required." },
          { status: 400 }
        );
      }
      const email = body.email.trim().toLowerCase();
      const username = (body.username?.trim() || email.split("@")[0] || "user").slice(0, 40);
      const displayName = (body.displayName?.trim() || username).slice(0, 60);

      const admin = getServiceStorage();
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password: body.password,
        email_confirm: true,
        user_metadata: { username, display_name: displayName },
      });

      if (createErr || !created.user) {
        return NextResponse.json(
          { error: createErr?.message || "Account creation failed." },
          { status: 400 }
        );
      }

      const db = getServiceDb();
      await db.from("users").upsert(
        {
          user_id: created.user.id,
          username,
          display_name: displayName,
          email,
          password_hash: "supabase_auth",
          role: "user",
        },
        { onConflict: "user_id" }
      );

      await db
        .from("item_permissions")
        .update({ grantee_user_id: created.user.id })
        .eq("grantee_email", email)
        .is("grantee_user_id", null);

      await supa.auth.signInWithPassword({ email, password: body.password });
      return NextResponse.json({ ok: true, email });
    }

    return NextResponse.json({ error: "Unsupported auth action." }, { status: 400 });
  } catch (err) {
    return apiError(err, "Authentication failed.", 500);
  }
}
