import type {
  BreadcrumbNode,
  DriveActor,
  DriveItem,
  DriveView,
  FolderTreeNode,
  ItemDetailsResponse,
  StorageAnalyticsResponse,
  StorageSummary,
} from "./types";

export interface DriveListPayload {
  items: DriveItem[];
  breadcrumbs: BreadcrumbNode[];
  foldersTree: FolderTreeNode[];
  storageSummary: StorageSummary;
  currentUser: DriveActor;
}

interface CacheEntry<T> {
  value: T;
  ts: number;
}

const VIEW_CACHE = new Map<string, CacheEntry<DriveListPayload>>();
const DETAILS_CACHE = new Map<string, CacheEntry<ItemDetailsResponse>>();
let storageCache: CacheEntry<StorageAnalyticsResponse> | null = null;

const IN_FLIGHT_VIEWS = new Map<string, Promise<DriveListPayload | null>>();
const IN_FLIGHT_DETAILS = new Map<string, Promise<ItemDetailsResponse | null>>();
let inFlightStorage: Promise<StorageAnalyticsResponse | null> | null = null;

const CACHE_TTL_MS = 90_000;

export function makeViewCacheKey(params: {
  view: DriveView;
  parentId: string | null;
  q?: string;
  filterType?: string;
  filterOwner?: string;
}): string {
  return [
    params.view,
    params.parentId ?? "",
    (params.q ?? "").trim(),
    params.filterType ?? "all",
    params.filterOwner ?? "all",
  ].join("|");
}

export function getCachedViewPayload(key: string): DriveListPayload | null {
  const hit = VIEW_CACHE.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > CACHE_TTL_MS) {
    VIEW_CACHE.delete(key);
    return null;
  }
  return hit.value;
}

export function setCachedViewPayload(key: string, payload: DriveListPayload): void {
  if (VIEW_CACHE.size > 48) {
    const oldest = VIEW_CACHE.keys().next().value;
    if (oldest !== undefined) VIEW_CACHE.delete(oldest);
  }
  VIEW_CACHE.set(key, { value: payload, ts: Date.now() });
}

export function getCachedItemDetails(itemId: string): ItemDetailsResponse | null {
  const hit = DETAILS_CACHE.get(itemId);
  if (!hit) return null;
  if (Date.now() - hit.ts > CACHE_TTL_MS) {
    DETAILS_CACHE.delete(itemId);
    return null;
  }
  return hit.value;
}

export function setCachedItemDetails(itemId: string, details: ItemDetailsResponse): void {
  if (DETAILS_CACHE.size > 60) {
    const oldest = DETAILS_CACHE.keys().next().value;
    if (oldest !== undefined) DETAILS_CACHE.delete(oldest);
  }
  DETAILS_CACHE.set(itemId, { value: details, ts: Date.now() });
}

export function getCachedStorageAnalytics(): StorageAnalyticsResponse | null {
  if (!storageCache) return null;
  if (Date.now() - storageCache.ts > CACHE_TTL_MS) {
    storageCache = null;
    return null;
  }
  return storageCache.value;
}

export function setCachedStorageAnalytics(data: StorageAnalyticsResponse): void {
  storageCache = { value: data, ts: Date.now() };
}

export function invalidateDriveCaches(itemId?: string): void {
  VIEW_CACHE.clear();
  storageCache = null;
  if (itemId) {
    DETAILS_CACHE.delete(itemId);
  } else {
    DETAILS_CACHE.clear();
  }
}

export async function prefetchView(params: {
  view: DriveView;
  parentId?: string | null;
}): Promise<DriveListPayload | null> {
  const view = params.view;
  const parentId = params.parentId ?? null;
  if (view === "storage") {
    void prefetchStorageAnalytics();
    return null;
  }
  const key = makeViewCacheKey({ view, parentId });
  if (getCachedViewPayload(key)) return getCachedViewPayload(key);
  const existing = IN_FLIGHT_VIEWS.get(key);
  if (existing) return existing;

  const qs = new URLSearchParams({ view });
  if (parentId) qs.set("parentId", parentId);

  const req = fetch(`/api/drive/items?${qs.toString()}`)
    .then(async (res) => {
      if (!res.ok) return null;
      const json = (await res.json()) as DriveListPayload;
      setCachedViewPayload(key, json);
      return json;
    })
    .catch(() => null)
    .finally(() => {
      IN_FLIGHT_VIEWS.delete(key);
    });

  IN_FLIGHT_VIEWS.set(key, req);
  return req;
}

export async function prefetchItemDetails(itemId: string): Promise<ItemDetailsResponse | null> {
  const cached = getCachedItemDetails(itemId);
  if (cached) return cached;
  const existing = IN_FLIGHT_DETAILS.get(itemId);
  if (existing) return existing;

  const req = fetch(`/api/drive/items/${itemId}`)
    .then(async (res) => {
      if (!res.ok) return null;
      const json = (await res.json()) as ItemDetailsResponse;
      setCachedItemDetails(itemId, json);
      return json;
    })
    .catch(() => null)
    .finally(() => {
      IN_FLIGHT_DETAILS.delete(itemId);
    });

  IN_FLIGHT_DETAILS.set(itemId, req);
  return req;
}

export async function prefetchStorageAnalytics(): Promise<StorageAnalyticsResponse | null> {
  if (storageCache && Date.now() - storageCache.ts <= CACHE_TTL_MS) {
    return storageCache.value;
  }
  if (inFlightStorage) return inFlightStorage;

  inFlightStorage = fetch("/api/drive/storage")
    .then(async (res) => {
      if (!res.ok) return null;
      const json = (await res.json()) as StorageAnalyticsResponse;
      setCachedStorageAnalytics(json);
      return json;
    })
    .catch(() => null)
    .finally(() => {
      inFlightStorage = null;
    });

  return inFlightStorage;
}
