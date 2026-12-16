import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { DriveActor } from "./types";

function getEnv(name: string): string {
  const val = process.env[name]?.trim();
  if (!val) throw new Error(`Missing required environment variable: ${name}`);
  return val;
}

export function getServiceDb(): SupabaseClient<any, "vaultshard", any> {
  return createClient(
    getEnv("NEXT_PUBLIC_SUPABASE_URL"),
    getEnv("SUPABASE_SERVICE_ROLE_KEY"),
    {
      db: { schema: "vaultshard" },
      auth: { persistSession: false, autoRefreshToken: false },
    }
  );
}

export function getServiceStorage(): SupabaseClient {
  return createClient(
    getEnv("NEXT_PUBLIC_SUPABASE_URL"),
    getEnv("SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: { persistSession: false, autoRefreshToken: false },
    }
  );
}

export async function getAuthSessionClient() {
  const cookieStore = await cookies();
  return createServerClient(
    getEnv("NEXT_PUBLIC_SUPABASE_URL"),
    getEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Safe no-op in read-only Server Components
          }
        },
      },
    }
  );
}

const AVATAR_COLORS = [
  "#1a73e8",
  "#188038",
  "#d93025",
  "#8e24aa",
  "#039be5",
  "#e37400",
];

function pickColorForEmail(email: string): string {
  let hash = 0;
  for (let i = 0; i < email.length; i++) {
    hash = (hash * 31 + email.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export async function getActiveActor(): Promise<DriveActor> {
  const demoId = getEnv("VAULTSHARD_DEMO_USER_ID");
  const demoEmail =
    process.env.VAULTSHARD_DEMO_EMAIL?.trim() || "demo@vaultshard.vercel.app";

  try {
    const supa = await getAuthSessionClient();
    const {
      data: { user },
    } = await supa.auth.getUser();

    if (user && user.email) {
      const normalizedEmail = user.email.trim().toLowerCase();
      const username =
        (user.user_metadata?.username as string | undefined) ||
        normalizedEmail.split("@")[0] ||
        "drive-user";
      const displayName =
        (user.user_metadata?.display_name as string | undefined) ||
        (user.user_metadata?.name as string | undefined) ||
        username;

      const db = getServiceDb();
      const { data: existingUser } = await db
        .from("users")
        .select("user_id, display_name, avatar_color, quota_bytes")
        .eq("user_id", user.id)
        .maybeSingle();

      const avatarColor = existingUser?.avatar_color || pickColorForEmail(normalizedEmail);
      const quotaBytes = Number(existingUser?.quota_bytes || 5368709120);

      if (!existingUser) {
        await db.from("users").upsert(
          {
            user_id: user.id,
            username,
            display_name: displayName,
            email: normalizedEmail,
            password_hash: "supabase_auth",
            role: user.id === demoId ? "demo" : "user",
            avatar_color: avatarColor,
            quota_bytes: quotaBytes,
          },
          { onConflict: "user_id" }
        );
      }

      // Automatically claim any pending shares sent to this email
      await db
        .from("item_permissions")
        .update({ grantee_user_id: user.id })
        .eq("grantee_email", normalizedEmail)
        .is("grantee_user_id", null);

      return {
        id: user.id,
        email: normalizedEmail,
        username,
        displayName: existingUser?.display_name || displayName,
        avatarColor,
        quotaBytes,
        isDemo: user.id === demoId,
      };
    }
  } catch {
    // Fallback to Demo Drive workspace when unauthenticated
  }

  return {
    id: demoId,
    email: demoEmail,
    username: "demo-workspace",
    displayName: "Demo Workspace",
    avatarColor: "#1a73e8",
    quotaBytes: 5368709120,
    isDemo: true,
  };
}
