"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  LogIn,
  LogOut,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { formatBytes } from "@/lib/format";
import type { DriveActor } from "@/lib/types";

export default function AuthPage() {
  const router = useRouter();
  const [user, setUser] = useState<DriveActor | null>(null);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  async function loadUser() {
    const res = await fetch("/api/auth/session", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setUser(json.user);
    }
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/session", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json) setUser(json.user);
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
          displayName: username,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Authentication failed.");
      await loadUser();
      setOkMsg(`Signed in as ${json.email}`);
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickAction(action: "demo" | "signout") {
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
      await loadUser();
      setOkMsg(
        action === "demo"
          ? "Switched to Demo Workspace."
          : "Signed out to Guest Demo Workspace."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-shell)] text-[var(--ink-primary)] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] hover:underline"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to VaultShard Drive</span>
          </Link>
          <span className="text-xs font-semibold text-[var(--ink-secondary)]">
            VaultShard Account
          </span>
        </div>

        {/* Active Session Card */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-full text-white font-semibold flex items-center justify-center shrink-0"
                style={{ backgroundColor: user?.avatarColor || "#1a73e8" }}
              >
                {(user?.displayName || "D").slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">
                  {user?.displayName || "Demo Workspace"}
                </div>
                <div className="text-xs text-[var(--ink-muted)] truncate">
                  {user?.email || "demo@vaultshard.vercel.app"}
                </div>
              </div>
            </div>
            <ShieldCheck className="w-5 h-5 text-[var(--ok)] shrink-0" />
          </div>

          <div className="rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-[var(--ink-secondary)]">
              {user?.isDemo ? "Shared Demo Drive" : "Private Encrypted Drive"}
            </span>
            <span className="font-mono text-[var(--ink-muted)]">
              {formatBytes(user?.quotaBytes ?? 5368709120)} quota
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleQuickAction("demo")}
              className="flex-1 rounded-full border border-[var(--border-hairline)] py-2 text-xs font-medium hover:bg-[var(--bg-hover)]"
            >
              Use Demo Drive
            </button>
            {user && !user.isDemo && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleQuickAction("signout")}
                className="inline-flex items-center justify-center gap-1 rounded-full bg-[var(--crit-bg)] text-[var(--crit)] px-4 py-2 text-xs font-medium hover:opacity-90"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </section>

        {/* Sign In / Sign Up Card */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden shadow-[var(--shadow-card)]">
          <div className="grid grid-cols-2 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMode("signin")}
              className={`py-3 border-b-2 ${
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
              className={`py-3 border-b-2 ${
                mode === "signup"
                  ? "border-[var(--accent)] text-[var(--accent)] bg-[var(--bg-surface)]"
                  : "border-transparent text-[var(--ink-secondary)]"
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs">
            {mode === "signup" && (
              <label className="block space-y-1">
                <span className="font-medium text-[var(--ink-secondary)]">Display name</span>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. Alex Rivera"
                  className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
                />
              </label>
            )}

            <label className="block space-y-1">
              <span className="font-medium text-[var(--ink-secondary)]">Email address</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-medium text-[var(--ink-secondary)]">Password</span>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
              />
            </label>

            {error && (
              <div className="rounded-lg bg-[var(--crit-bg)] text-[var(--crit)] px-3 py-2">
                {error}
              </div>
            )}

            {okMsg && (
              <div className="rounded-lg bg-[var(--ok-bg)] text-[var(--ok)] px-3 py-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{okMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[var(--accent)] py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {mode === "signin" ? (
                <LogIn className="w-4 h-4" />
              ) : (
                <UserPlus className="w-4 h-4" />
              )}
              <span>
                {busy
                  ? "Authenticating…"
                  : mode === "signin"
                    ? "Sign in to Drive"
                    : "Create Private Drive"}
              </span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
