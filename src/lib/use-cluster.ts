"use client";

import { useCallback, useEffect, useState } from "react";
import type { ClusterSnapshot } from "./types";

export function useCluster() {
  const [snapshot, setSnapshot] = useState<ClusterSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [auditing, setAuditing] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch("/api/cluster", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to fetch cluster state.");
      setSnapshot(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cluster unreachable.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const toggleNodeStatus = useCallback(
    async (nodeId: string, status: "offline" | "healthy") => {
      const res = await fetch(`/api/nodes/${nodeId}/state`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to toggle node.");
      await refresh();
    },
    [refresh]
  );

  const runHealthAudit = useCallback(async () => {
    setAuditing(true);
    try {
      const res = await fetch("/api/cluster/recover", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Recovery failed.");
      await refresh();
      return json as {
        recoveredReplicas: number;
        healedCorrupted: number;
        failedChunks: number;
        durationMs: number;
      };
    } finally {
      setAuditing(false);
    }
  }, [refresh]);

  return {
    snapshot,
    loading,
    error,
    auditing,
    refresh,
    toggleNodeStatus,
    runHealthAudit,
  };
}
