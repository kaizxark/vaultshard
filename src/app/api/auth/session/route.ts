import { NextResponse } from "next/server";
import { getAuthSessionClient, getServiceDb, getServiceStorage } from "@/lib/supabase";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action: "signin" | "signup" | "demo" | "signout";
      email?: string;
      password?: string;
      username?: string;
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
        return NextResponse.json({ error: "Demo session unconfigured." }, { status: 500 });
      }
      const { data, error } = await supa.auth.signInWithPassword({
        email: demoEmail,
        password: demoPass,
      });
      if (error || !data.user) {
        return NextResponse.json({ error: error?.message || "Demo sign-in failed." }, { status: 400 });
      }
      return NextResponse.json({ ok: true, email: data.user.email });
    }

    if (body.action === "signin") {
      if (!body.email || !body.password) {
        return NextResponse.json({ error: "Email and password required." }, { status: 400 });
      }
      const { data, error } = await supa.auth.signInWithPassword({
        email: body.email.trim(),
        password: body.password,
      });
      if (error || !data.user) {
        return NextResponse.json({ error: error?.message || "Invalid credentials." }, { status: 401 });
      }
      return NextResponse.json({ ok: true, email: data.user.email });
    }

    if (body.action === "signup") {
      if (!body.email || !body.password || body.password.length < 6) {
        return NextResponse.json(
          { error: "Valid email and password (6+ chars) required." },
          { status: 400 }
        );
      }
      const email = body.email.trim().toLowerCase();
      const username = (body.username?.trim() || email.split("@")[0] || "operator").slice(0, 40);

      // Use admin API so email verification doesn't block immediate academic/demo testing
      const admin = getServiceStorage();
      const { data: created, error: cErr } = await admin.auth.admin.createUser({
        email,
        password: body.password,
        email_confirm: true,
        user_metadata: { username },
      });
      if (cErr || !created.user) {
        return NextResponse.json(
          { error: cErr?.message || "Account registration failed." },
          { status: 400 }
        );
      }

      const db = getServiceDb();
      await db.from("users").upsert(
        {
          user_id: created.user.id,
          username,
          email,
          password_hash: "supabase_auth",
          role: "user",
        },
        { onConflict: "user_id" }
      );

      await supa.auth.signInWithPassword({ email, password: body.password });
      return NextResponse.json({ ok: true, email });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Auth request failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
