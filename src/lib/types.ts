export type DriveItemType = "folder" | "file" | "doc" | "sheet" | "code";
export type PermissionRole = "owner" | "editor" | "commenter" | "viewer";
export type ShareRole = "viewer" | "commenter" | "editor";
export type DriveView =
  | "home"
  | "my-drive"
  | "shared"
  | "recent"
  | "starred"
  | "trash"
  | "storage";

export type UploadStatus = "pending" | "ready" | "error";

export interface DriveActor {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarColor: string;
  quotaBytes: number;
  isDemo: boolean;
}

export interface BreadcrumbNode {
  id: string | null;
  name: string;
}

export interface FolderTreeNode {
  id: string;
  name: string;
  parent_id: string | null;
  folder_color: string | null;
  has_children?: boolean;
}

export interface DriveItem {
  id: string;
  owner_id: string;
  parent_id: string | null;
  name: string;
  item_type: DriveItemType;
  mime_type: string;
  extension: string;
  size_bytes: number;
  storage_bucket: string | null;
  storage_path: string | null;
  mirror_url: string | null;
  mirror_bucket: string | null;
  mirror_path: string | null;
  checksum_sha256: string | null;
  current_version: number;
  folder_color: string | null;
  tags: string[];
  description: string;
  content_text: string;
  metadata: Record<string, unknown>;
  upload_status: UploadStatus;
  is_demo: boolean;
  trashed_at: string | null;
  original_parent_id: string | null;
  last_opened_at: string;
  created_at: string;
  updated_at: string;
  // Computed fields returned by API
  starred: boolean;
  role: PermissionRole;
  owner_name: string;
  owner_email: string;
  owner_color: string;
  child_count?: number;
  share_count?: number;
  is_shared?: boolean;
  thumbnail_url?: string | null;
}

export interface ItemVersion {
  id: string;
  item_id: string;
  version_number: number;
  size_bytes: number;
  storage_bucket: string | null;
  storage_path: string | null;
  mirror_url: string | null;
  checksum_sha256: string;
  created_by: string | null;
  created_by_name?: string;
  note: string | null;
  created_at: string;
}

export interface ItemPermission {
  id: string;
  item_id: string;
  grantee_email: string;
  grantee_user_id: string | null;
  grantee_name?: string;
  role: ShareRole;
  granted_by: string | null;
  created_at: string;
}

export interface ShareLinkInfo {
  id: string;
  item_id: string;
  token: string;
  access_role: ShareRole;
  allow_download: boolean;
  has_password: boolean;
  expires_at: string | null;
  max_downloads: number | null;
  download_count: number;
  revoked: boolean;
  created_by: string | null;
  created_at: string;
}

export interface ItemComment {
  id: string;
  item_id: string;
  author_id: string | null;
  author_name: string;
  author_email: string;
  body: string;
  resolved: boolean;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  item_id: string | null;
  actor_id: string | null;
  actor_name: string;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface ItemDetailsResponse {
  item: DriveItem;
  breadcrumbs: BreadcrumbNode[];
  versions: ItemVersion[];
  permissions: ItemPermission[];
  shareLinks: ShareLinkInfo[];
  comments: ItemComment[];
  activity: ActivityLog[];
  previewUrl: string | null;
  downloadUrl: string | null;
  inlineContent: string | null;
}

export interface StorageSummary {
  usedBytes: number;
  quotaBytes: number;
  fileCount: number;
  folderCount: number;
  trashedCount: number;
  mirroredCount: number;
}

export interface StorageCategoryStat {
  key: string;
  label: string;
  bytes: number;
  count: number;
  color: string;
}

export interface DuplicateGroup {
  checksum: string;
  fileSize: number;
  reclaimableBytes: number;
  items: DriveItem[];
}

export interface StorageAnalyticsResponse {
  summary: StorageSummary;
  categories: StorageCategoryStat[];
  largestItems: DriveItem[];
  duplicateGroups: DuplicateGroup[];
  vaultProtectedItems: DriveItem[];
}

export interface VaultDocPayload {
  title: string;
  html: string;
  plainText: string;
  updatedAt: string;
  wordCount: number;
}

export interface VaultSheetTab {
  name: string;
  columns: string[];
  rows: string[][];
}

export interface VaultSheetPayload {
  title: string;
  activeTab: number;
  tabs: VaultSheetTab[];
  updatedAt: string;
}

export interface VaultCodePayload {
  language: string;
  content: string;
  updatedAt: string;
}

export interface UploadQueueTask {
  id: string;
  fileName: string;
  fileSize: number;
  parentId: string | null;
  progress: number;
  status: "queued" | "hashing" | "uploading" | "finalizing" | "done" | "error";
  error?: string;
}
