import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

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

export interface ActiveActor {
  id: string;
  email: string;
  username: string;
  isDemo: boolean;
}

export async function getActiveActor(): Promise<ActiveActor> {
  const demoId = getEnv("VAULTSHARD_DEMO_USER_ID");
  const demoEmail = process.env.VAULTSHARD_DEMO_EMAIL?.trim() || "demo@vaultshard.vercel.app";

  try {
    const supa = await getAuthSessionClient();
    const {
      data: { user },
    } = await supa.auth.getUser();
    if (user && user.email) {
      const username =
        (user.user_metadata?.username as string | undefined) ||
        user.email.split("@")[0] ||
        "operator";
      const db = getServiceDb();
      await db.from("users").upsert(
        {
          user_id: user.id,
          username,
          email: user.email,
          password_hash: "supabase_auth",
          role: user.id === demoId ? "demo" : "user",
        },
        { onConflict: "user_id" }
      );
      return {
        id: user.id,
        email: user.email,
        username,
        isDemo: user.id === demoId,
      };
    }
  } catch {
    // Fallback to demo cluster identity when no auth cookies exist
  }

  return {
    id: demoId,
    email: demoEmail,
    username: "demo-cluster",
    isDemo: true,
  };
}
