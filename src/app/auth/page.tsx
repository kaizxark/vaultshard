"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn, LogOut, ShieldCheck, UserPlus } from "lucide-react";
import { ShellLayout } from "@/components/ShellLayout";
import { useCluster } from "@/lib/use-cluster";

export default function AuthPage() {
  const router = useRouter();
  const { snapshot, refresh } = useCluster();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setOkMsg(null);
    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: mode,
          email,
          password,
          username,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Authentication failed.");
      await refresh();
      setOkMsg(`Authenticated as ${json.email}`);
      router.push("/files");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoOrSignout(action: "demo" | "signout") {
    setBusy(true);
    setError(null);
    setOkMsg(null);
    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Action failed.");
      await refresh();
      setOkMsg(
        action === "demo"
          ? "Switched to shared demo cluster account."
          : "Signed out to guest sandbox mode."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ShellLayout title="Account & Vault Access" snapshot={snapshot} onRefresh={refresh}>
      <div className="max-w-xl space-y-5">
        <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                Current Session Identity
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
                Signed-in users can store private encrypted-access files isolated from the shared demo cluster.
              </p>
            </div>
            <ShieldCheck className="w-4 h-4 text-[var(--ok)] shrink-0" strokeWidth={1.75} />
          </div>

          <div className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-mono text-[var(--ink-primary)]">
              {snapshot?.currentUser.email ?? "demo@vaultshard.vercel.app"}{" "}
              <span className="text-[var(--ink-muted)]">
                ({snapshot?.currentUser.isDemo ? "Shared Demo Cluster" : "Private Account"})
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleDemoOrSignout("demo")}
                className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--accent)]"
              >
                Use Demo Session
              </button>
              {snapshot && !snapshot.currentUser.isDemo && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDemoOrSignout("signout")}
                  className="inline-flex items-center gap-1 rounded border border-[var(--crit-border)] bg-[var(--crit-bg)] px-2.5 py-1 text-xs text-[var(--crit)]"
                >
                  <LogOut className="w-3 h-3" strokeWidth={1.75} />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          </div>
        </section>

        <section className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex">
            <button
              type="button"
              onClick={() => setMode("signin")}
              className={`flex-1 py-2.5 text-xs font-medium border-b-2 ${
                mode === "signin"
                  ? "border-[var(--accent)] text-[var(--accent)] bg-[var(--bg-surface)]"
                  : "border-transparent text-[var(--ink-secondary)]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode("signup")}
              className={`flex-1 py-2.5 text-xs font-medium border-b-2 ${
                mode === "signup"
                  ? "border-[var(--accent)] text-[var(--accent)] bg-[var(--bg-surface)]"
                  : "border-transparent text-[var(--ink-secondary)]"
              }`}
            >
              Create Private Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-4 space-y-3 text-xs">
            {mode === "signup" && (
              <label className="block space-y-1">
                <span className="text-[var(--ink-secondary)] font-medium">Username</span>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. poornesh-ds"
                  className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--ink-primary)]"
                />
              </label>
            )}

            <label className="block space-y-1">
              <span className="text-[var(--ink-secondary)] font-medium">Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@domain.com"
                className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--ink-primary)]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[var(--ink-secondary)] font-medium">Password</span>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--ink-primary)]"
              />
            </label>

            {error && (
              <div className="rounded border border-[var(--crit-border)] bg-[var(--crit-bg)] px-3 py-2 text-[var(--crit)]">
                {error}
              </div>
            )}
            {okMsg && (
              <div className="rounded border border-[var(--ok-border)] bg-[var(--ok-bg)] px-3 py-2 text-[var(--ok)]">
                {okMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {mode === "signin" ? (
                <>
                  <LogIn className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{busy ? "Signing in…" : "Sign In with Supabase Auth"}</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{busy ? "Creating account…" : "Create Account"}</span>
                </>
              )}
            </button>
          </form>
        </section>
      </div>
    </ShellLayout>
  );
}
