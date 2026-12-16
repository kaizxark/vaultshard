import { NextResponse } from "next/server";

export function apiError(err: unknown, fallback = "Request failed.", defaultStatus = 400) {
  const message = err instanceof Error ? err.message : fallback;
  const lower = message.toLowerCase();
  const status =
    lower.includes("not found")
      ? 404
      : lower.includes("unauthorized") ||
          lower.includes("permission") ||
          lower.includes("access denied") ||
          lower.includes("only the item owner")
        ? 403
        : defaultStatus;
  return NextResponse.json({ error: message }, { status });
}
