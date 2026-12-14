export type NodeStatus = "healthy" | "degraded" | "offline";
export type StorageDriver = "vercel_blob" | "supabase_storage";
export type ReplicaStatus = "active" | "corrupted" | "orphaned" | "recovering";
export type FileHealthStatus =
  | "healthy"
  | "under_replicated"
  | "degraded"
  | "corrupted"
  | "uploading";

export type EventSeverity = "info" | "success" | "warning" | "critical";

export interface StorageNode {
  node_id: string;
  node_name: string;
  node_address: string;
  storage_driver: StorageDriver;
  bucket_or_store: string;
  region: string;
  capacity_bytes: number;
  used_storage: number;
  status: NodeStatus;
  latency_ms: number;
  weight_score: number;
  last_heartbeat: string;
  created_at: string;
}

export interface NodeScoreBreakdown {
  node_id: string;
  node_name: string;
  status: NodeStatus;
  free_ratio_score: number;
  headroom_score: number;
  health_latency_score: number;
  anti_affinity_score: number;
  total_score: number;
  eligible: boolean;
  reason?: string;
}

export interface VaultFile {
  file_id: string;
  filename: string;
  mime_type: string;
  file_size: number;
  owner_id: string;
  current_version: number;
  replication_factor: number;
  chunk_size_bytes: number;
  is_public_demo: boolean;
  status: FileHealthStatus;
  created_at: string;
  updated_at: string;
}

export interface FileVersion {
  version_id: string;
  file_id: string;
  version_number: number;
  file_size: number;
  file_checksum: string;
  chunk_count: number;
  notes: string | null;
  created_at: string;
}

export interface FileChunk {
  chunk_id: string;
  file_id: string;
  version_id: string;
  chunk_index: number;
  chunk_size: number;
  checksum: string;
  created_at: string;
}

export interface ChunkReplica {
  replica_id: string;
  chunk_id: string;
  node_id: string;
  storage_key: string;
  replica_role: "primary" | "replica";
  replica_status: ReplicaStatus;
  last_verified_at: string;
  created_at: string;
}

export interface ShareLink {
  share_id: string;
  file_id: string;
  version_id: string | null;
  token: string;
  has_password?: boolean;
  expires_at: string | null;
  max_downloads: number | null;
  download_count: number;
  revoked: boolean;
  created_by: string;
  created_at: string;
}

export interface SystemEvent {
  event_id: string;
  event_type: string;
  severity: EventSeverity;
  node_id: string | null;
  file_id: string | null;
  duration_ms: number | null;
  message: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface RetrievalSample {
  sample_id: string;
  operation: "upload" | "download" | "recovery";
  file_id: string | null;
  bytes_transferred: number;
  duration_ms: number;
  throughput_kbps: number;
  chunks_verified: number;
  created_at: string;
}

export interface EnrichedFile extends VaultFile {
  versions?: FileVersion[];
  chunk_count?: number;
  active_replicas?: number;
  expected_replicas?: number;
  corrupted_replicas?: number;
  orphaned_replicas?: number;
  share_count?: number;
  latest_checksum?: string;
}

export interface ClusterSnapshot {
  nodes: StorageNode[];
  files: EnrichedFile[];
  events: SystemEvent[];
  samples: RetrievalSample[];
  scoreBoard: NodeScoreBreakdown[];
  summary: {
    totalFiles: number;
    totalVersions: number;
    totalChunks: number;
    totalActiveReplicas: number;
    totalCorruptedReplicas: number;
    totalOrphanedReplicas: number;
    underReplicatedChunks: number;
    logicalBytes: number;
    physicalBytes: number;
    replicationOverheadRatio: number;
    activeNodes: number;
    offlineNodes: number;
    avgRetrievalMs: number;
    avgThroughputKbps: number;
    integrityRatePct: number;
  };
  currentUser: {
    id: string;
    email: string;
    username: string;
    isDemo: boolean;
  };
}
