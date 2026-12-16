"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDownUp,
  CheckSquare,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderInput,
  FolderPlus,
  FolderUp,
  HardDrive,
  Home,
  Info,
  LayoutGrid,
  List,
  LogIn,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  SlidersHorizontal,
  Star,
  Sun,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import {
  extractDroppedEntries,
  runUploadBatch,
  type DroppedFileEntry,
} from "@/lib/client-upload";
import {
  getCachedViewPayload,
  invalidateDriveCaches,
  makeViewCacheKey,
  prefetchItemDetails,
  prefetchStorageAnalytics,
  prefetchView,
  setCachedViewPayload,
  type DriveListPayload,
} from "@/lib/client-cache";
import { downloadManifestAsZip } from "@/lib/client-zip";
import { formatBytes } from "@/lib/format";
import { useAnimatedValue, useBooleanPresence } from "@/lib/use-presence";
import type {
  DriveItem,
  DriveView,
  FolderTreeNode,
  UploadQueueTask,
} from "@/lib/types";
import { CommandPalette } from "./CommandPalette";
import { ContextMenu } from "./ContextMenu";
import { DetailsDrawer } from "./DetailsDrawer";
import { FileCard } from "./FileCard";
import { FileRow } from "./FileRow";
import {
  MoveModal,
  NewCloudDocModal,
  NewFolderModal,
  RenameModal,
  ShareModal,
} from "./Modals";
import { PreviewModal } from "./PreviewModal";
import { StorageView } from "./StorageView";
import { DragDropOverlay, UploadManager } from "./UploadManager";

const COLLATOR = new Intl.Collator("en-US", { numeric: true, sensitivity: "base" });

const VIEW_NAV: Array<{ id: DriveView; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "home", label: "Home", icon: Home },
  { id: "my-drive", label: "My Drive", icon: HardDrive },
  { id: "shared", label: "Shared with me", icon: Users },
  { id: "recent", label: "Recent", icon: Clock },
  { id: "starred", label: "Starred", icon: Star },
  { id: "trash", label: "Trash", icon: Trash2 },
  { id: "storage", label: "Storage", icon: HardDrive },
];

export function DriveWorkspace({ initialData }: { initialData?: DriveListPayload | null }) {
  const [view, setView] = useState<DriveView>("my-drive");
  const [parentId, setParentId] = useState<string | null>(null);
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [darkMode, setDarkMode] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [filterOwner, setFilterOwner] = useState("all");
  const [showFilters, setShowFilters] = useState(false);
  const [sortBy, setSortBy] = useState<"name" | "updated_at" | "size_bytes">("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const [data, setData] = useState<DriveListPayload | null>(initialData ?? null);
  const [loading, setLoading] = useState(!initialData);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<{ msg: string; kind?: "ok" | "err" } | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [lastSelectedIdx, setLastSelectedIdx] = useState<number | null>(null);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [mobileFabOpen, setMobileFabOpen] = useState(false);
  const [treeExpanded, setTreeExpanded] = useState(true);
  const [expandedFolderIds, setExpandedFolderIds] = useState<Set<string>>(new Set());

  const [detailsItem, setDetailsItem] = useState<DriveItem | null>(null);
  const [previewItem, setPreviewItem] = useState<DriveItem | null>(null);
  const [shareItem, setShareItem] = useState<DriveItem | null>(null);
  const [renameItem, setRenameItem] = useState<DriveItem | null>(null);
  const [moveItems, setMoveItems] = useState<DriveItem[]>([]);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newDocKind, setNewDocKind] = useState<"doc" | "sheet" | "code" | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    item: DriveItem;
    x: number;
    y: number;
  } | null>(null);

  const [uploadTasks, setUploadTasks] = useState<UploadQueueTask[]>([]);
  const [externalDragOver, setExternalDragOver] = useState(false);
  const [versionTargetId, setVersionTargetId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const versionInputRef = useRef<HTMLInputElement | null>(null);
  const dragCounterRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const mobileNavAsideRef = useRef<HTMLElement | null>(null);
  const mobileDetailsSheetRef = useRef<HTMLDivElement | null>(null);
  const navSwipeRef = useRef<{ x: number; t: number } | null>(null);
  const detailsSwipeRef = useRef<{ x: number; t: number } | null>(null);
  const skippedInitialFetchRef = useRef(Boolean(initialData));

  const newMenuPresence = useBooleanPresence(newMenuOpen, 120);
  const fabMenuPresence = useBooleanPresence(mobileFabOpen, 120);
  const detailsPresence = useAnimatedValue(
    view !== "storage" ? detailsItem : null,
    200
  );
  const toastPresence = useAnimatedValue(toast, 160);

  const notify = useCallback((msg: string, kind: "ok" | "err" = "ok") => {
    setToast({ msg, kind });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3200);
  }, []);

  // Seed cache with SSR initialData & load theme/layout preferences
  useEffect(() => {
    if (initialData) {
      setCachedViewPayload(
        makeViewCacheKey({ view: "my-drive", parentId: null }),
        initialData
      );
    }
    queueMicrotask(() => {
      try {
        const savedTheme = localStorage.getItem("vaultshard_theme");
        const isDark = savedTheme === "dark";
        setDarkMode(isDark);
        document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
        const savedLayout = localStorage.getItem("vaultshard_layout");
        if (savedLayout === "list" || savedLayout === "grid") setLayout(savedLayout);
      } catch {
        // ignore
      }
    });

    // Silently pre-warm top tabs & root folders while idle so switches feel instant
    const warmTimer = setTimeout(() => {
      void prefetchView({ view: "recent" });
      void prefetchView({ view: "starred" });
      void prefetchStorageAnalytics();
      if (initialData?.items) {
        const topFolders = initialData.items.filter((i) => i.item_type === "folder").slice(0, 4);
        for (const f of topFolders) {
          void prefetchView({ view: "my-drive", parentId: f.id });
        }
        const topFile = initialData.items.find((i) => i.item_type !== "folder");
        if (topFile) void prefetchItemDetails(topFile.id);
      }
    }, 550);

    return () => clearTimeout(warmTimer);
  }, [initialData]);

  function toggleTheme() {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.setAttribute("data-theme", next ? "dark" : "light");
      try {
        localStorage.setItem("vaultshard_theme", next ? "dark" : "light");
      } catch {
        // ignore
      }
      return next;
    });
  }

  function toggleLayout() {
    setLayout((prev) => {
      const next = prev === "grid" ? "list" : "grid";
      try {
        localStorage.setItem("vaultshard_layout", next);
      } catch {
        // ignore
      }
      return next;
    });
  }

  // Debounce search query
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery), 220);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const activeCacheKey = useMemo(
    () =>
      makeViewCacheKey({
        view,
        parentId,
        q: debouncedQuery,
        filterType,
        filterOwner,
      }),
    [view, parentId, debouncedQuery, filterType, filterOwner]
  );

  const buildItemsUrl = useCallback(() => {
    const params = new URLSearchParams();
    params.set("view", view);
    if (parentId) params.set("parentId", parentId);
    if (debouncedQuery.trim()) params.set("q", debouncedQuery.trim());
    if (filterType !== "all") params.set("type", filterType);
    if (filterOwner !== "all") params.set("owner", filterOwner);
    return `/api/drive/items?${params.toString()}`;
  }, [view, parentId, debouncedQuery, filterType, filterOwner]);

  const fetchItems = useCallback(
    async (options?: { forceFresh?: boolean }) => {
      if (view === "storage") return;
      if (options?.forceFresh) {
        invalidateDriveCaches();
      }
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const cached = !options?.forceFresh ? getCachedViewPayload(activeCacheKey) : null;
      if (cached) {
        setData(cached);
        setLoading(false);
        setSyncing(true);
      } else {
        setSyncing(true);
        if (!data) setLoading(true);
      }

      try {
        const res = await fetch(buildItemsUrl(), {
          cache: "no-store",
          signal: controller.signal,
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load Drive.");
        const payload = json as DriveListPayload;
        setCachedViewPayload(activeCacheKey, payload);
        setData(payload);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        notify(err instanceof Error ? err.message : "Failed to load Drive.", "err");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setSyncing(false);
        }
      }
    },
    [view, activeCacheKey, buildItemsUrl, data, notify]
  );

  useEffect(() => {
    if (view === "storage") return;
    if (skippedInitialFetchRef.current && activeCacheKey === "my-drive||all|all|") {
      skippedInitialFetchRef.current = false;
      return;
    }
    skippedInitialFetchRef.current = false;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    let settled = false;

    queueMicrotask(() => {
      if (controller.signal.aborted || settled) return;
      const cached = getCachedViewPayload(activeCacheKey);
      if (cached) {
        setData(cached);
        setLoading(false);
        setSyncing(true);
      } else {
        setLoading(true);
      }
    });

    fetch(buildItemsUrl(), { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load Drive.");
        return json as DriveListPayload;
      })
      .then((json) => {
        settled = true;
        setCachedViewPayload(activeCacheKey, json);
        setData(json);
      })
      .catch((err) => {
        settled = true;
        if (err instanceof DOMException && err.name === "AbortError") return;
        notify(err instanceof Error ? err.message : "Failed to load Drive.", "err");
      })
      .finally(() => {
        settled = true;
        if (!controller.signal.aborted) {
          setLoading(false);
          setSyncing(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [view, activeCacheKey, buildItemsUrl, notify]);

  // Client-side instant sort (<0.2ms) with zero network roundtrip
  const items = useMemo(() => {
    const raw = data?.items ?? [];
    if (raw.length <= 1) return raw;
    const copy = [...raw];
    const dirMul = sortDir === "asc" ? 1 : -1;
    copy.sort((a, b) => {
      if (view === "my-drive" || view === "shared") {
        const aF = a.item_type === "folder" ? 0 : 1;
        const bF = b.item_type === "folder" ? 0 : 1;
        if (aF !== bF) return aF - bF;
      }
      if (sortBy === "size_bytes") {
        return (a.size_bytes - b.size_bytes) * dirMul;
      }
      if (sortBy === "updated_at") {
        const at = Date.parse(a.updated_at) || 0;
        const bt = Date.parse(b.updated_at) || 0;
        return (at - bt) * dirMul;
      }
      return COLLATOR.compare(a.name, b.name) * dirMul;
    });
    return copy;
  }, [data?.items, view, sortBy, sortDir]);

  const folders = useMemo(() => items.filter((i) => i.item_type === "folder"), [items]);
  const files = useMemo(() => items.filter((i) => i.item_type !== "folder"), [items]);
  const selectedItems = useMemo(
    () => items.filter((i) => selectedIds.includes(i.id)),
    [items, selectedIds]
  );

  const navigateTo = useCallback((nextView: DriveView, nextParentId: string | null = null) => {
    setView(nextView);
    setParentId(nextParentId);
    setSelectedIds([]);
    setLastSelectedIdx(null);
    setMobileNavOpen(false);
    if (nextParentId) {
      setExpandedFolderIds((prev) => new Set(prev).add(nextParentId));
    }
  }, []);

  const handleSelectItem = useCallback(
    (e: React.MouseEvent, item: DriveItem) => {
      const idx = items.findIndex((i) => i.id === item.id);
      if (e.shiftKey && lastSelectedIdx !== null && idx >= 0) {
        const start = Math.min(lastSelectedIdx, idx);
        const end = Math.max(lastSelectedIdx, idx);
        const rangeIds = items.slice(start, end + 1).map((i) => i.id);
        setSelectedIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        setSelectedIds((prev) =>
          prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id]
        );
        setLastSelectedIdx(idx);
        return;
      }
      setSelectedIds([item.id]);
      setLastSelectedIdx(idx);
    },
    [items, lastSelectedIdx]
  );

  const handleOpenItem = useCallback(
    (item: DriveItem) => {
      if (item.trashed_at) {
        notify("Restore this item from Trash to open it.", "err");
        return;
      }
      if (item.item_type === "folder") {
        navigateTo(view === "shared" ? "shared" : "my-drive", item.id);
      } else {
        setPreviewItem(item);
      }
    },
    [navigateTo, notify, view]
  );

  const handlePrefetchItem = useCallback(
    (item: DriveItem) => {
      if (item.trashed_at) return;
      if (item.item_type === "folder") {
        void prefetchView({
          view: view === "shared" ? "shared" : "my-drive",
          parentId: item.id,
        });
      } else {
        void prefetchItemDetails(item.id);
      }
    },
    [view]
  );

  const handleContextMenuOpen = useCallback((e: React.MouseEvent, item: DriveItem) => {
    setContextMenu({ item, x: e.clientX, y: e.clientY });
  }, []);

  const handleDropOnFolderCard = useCallback(
    (e: React.DragEvent, target: DriveItem) => {
      void handleDropOnFolderId(e, target.id);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, selectedIds]
  );

  async function handleDownloadItems(targets: DriveItem[]) {
    if (targets.length === 0) return;
    try {
      notify(`Preparing download for ${targets.length} item(s)…`);
      const res = await fetch("/api/drive/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "download-urls",
          itemIds: targets.map((t) => t.id),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Download failed.");
      const archiveName =
        targets.length === 1 ? `${targets[0].name}.zip` : "vaultshard-drive-files.zip";
      await downloadManifestAsZip(json.files, archiveName);
      notify("Download started!");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Download failed.", "err");
    }
  }

  const handleBatchAction = useCallback(
    async (
      action: "trash" | "restore" | "delete" | "star" | "unstar" | "move",
      ids: string[],
      targetParentId?: string | null
    ) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const prevData = data;

      // Instant optimistic update so items react at 0ms
      setSelectedIds([]);
      setData((curr) => {
        if (!curr) return curr;
        let nextItems = curr.items;
        if (action === "trash" || action === "restore" || action === "delete" || action === "move") {
          nextItems = curr.items.filter((it) => !idSet.has(it.id));
        } else if (action === "star" || action === "unstar") {
          nextItems = curr.items.map((it) =>
            idSet.has(it.id) ? { ...it, starred: action === "star" } : it
          );
        }
        return { ...curr, items: nextItems };
      });
      if (
        detailsItem &&
        ids.includes(detailsItem.id) &&
        (action === "trash" || action === "delete")
      ) {
        setDetailsItem(null);
      }

      try {
        const res = await fetch("/api/drive/batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, itemIds: ids, targetParentId }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Action failed.");
        const msgMap = {
          trash: `Moved ${ids.length} item(s) to Trash.`,
          restore: `Restored ${ids.length} item(s).`,
          delete: `Permanently deleted ${ids.length} item(s).`,
          star: "Added to Starred.",
          unstar: "Removed from Starred.",
          move: "Moved item(s).",
        };
        notify(msgMap[action]);
        await fetchItems({ forceFresh: true });
      } catch (err) {
        if (prevData) setData(prevData);
        notify(err instanceof Error ? err.message : "Operation failed.", "err");
      }
    },
    [data, detailsItem, fetchItems, notify]
  );

  const handleToggleStar = useCallback(
    async (item: DriveItem) => {
      const nextStarred = !item.starred;
      setData((curr) => {
        if (!curr) return curr;
        const nextItems = curr.items
          .map((it) => (it.id === item.id ? { ...it, starred: nextStarred } : it))
          .filter((it) => !(view === "starred" && !nextStarred && it.id === item.id));
        const nextPayload = { ...curr, items: nextItems };
        setCachedViewPayload(activeCacheKey, nextPayload);
        return nextPayload;
      });
      try {
        const res = await fetch(`/api/drive/items/${item.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ starred: nextStarred }),
        });
        if (!res.ok) throw new Error("Failed");
        invalidateDriveCaches(item.id);
        if (data) {
          setCachedViewPayload(activeCacheKey, {
            ...data,
            items: data.items
              .map((it) => (it.id === item.id ? { ...it, starred: nextStarred } : it))
              .filter((it) => !(view === "starred" && !nextStarred && it.id === item.id)),
          });
        }
      } catch {
        notify("Failed to update star.", "err");
        await fetchItems({ forceFresh: true });
      }
    },
    [activeCacheKey, data, fetchItems, notify, view]
  );

  const handleColorChange = useCallback(
    async (item: DriveItem, folderColor: string) => {
      setData((curr) =>
        curr
          ? {
              ...curr,
              items: curr.items.map((it) =>
                it.id === item.id ? { ...it, folder_color: folderColor } : it
              ),
              foldersTree: curr.foldersTree.map((f) =>
                f.id === item.id ? { ...f, folder_color: folderColor } : f
              ),
            }
          : curr
      );
      await fetch(`/api/drive/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folderColor }),
      });
      await fetchItems({ forceFresh: true });
    },
    [fetchItems]
  );

  async function handleCopyItem(item: DriveItem) {
    try {
      const res = await fetch(`/api/drive/items/${item.id}/copy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parentId: view === "my-drive" ? parentId : null }),
      });
      if (!res.ok) {
        const j = await res.json();
        throw new Error(j.error || "Copy failed.");
      }
      notify(`Created copy of "${item.name}".`);
      await fetchItems({ forceFresh: true });
    } catch (err) {
      notify(err instanceof Error ? err.message : "Copy failed.", "err");
    }
  }

  async function handleEmptyTrash() {
    if (!window.confirm("Permanently delete all items in Trash? This cannot be undone.")) return;
    setData((curr) => (curr ? { ...curr, items: [] } : curr));
    const res = await fetch("/api/drive/trash", { method: "DELETE" });
    if (res.ok) {
      notify("Trash emptied.");
      await fetchItems({ forceFresh: true });
    }
  }

  async function startUploadEntries(
    entries: DroppedFileEntry[],
    existingItemId?: string | null
  ) {
    if (entries.length === 0) return;
    const targetFolder = view === "my-drive" || view === "shared" ? parentId : null;
    await runUploadBatch({
      entries,
      baseParentId: targetFolder,
      existingItemId,
      onTasksChange: setUploadTasks,
      onFileUploaded: () => fetchItems({ forceFresh: true }),
    });
  }

  const handleDragStartItem = useCallback(
    (e: React.DragEvent, item: DriveItem) => {
      const ids = selectedIds.includes(item.id) ? selectedIds : [item.id];
      e.dataTransfer.setData("application/x-vaultshard-ids", JSON.stringify(ids));
      e.dataTransfer.effectAllowed = "move";
    },
    [selectedIds]
  );

  async function handleDropOnFolderId(e: React.DragEvent, targetFolderId: string | null) {
    const internalRaw = e.dataTransfer.getData("application/x-vaultshard-ids");
    if (internalRaw) {
      const ids = JSON.parse(internalRaw) as string[];
      if (targetFolderId && ids.includes(targetFolderId)) return;
      await handleBatchAction("move", ids, targetFolderId);
      return;
    }
    if (e.dataTransfer.files.length > 0 || e.dataTransfer.items.length > 0) {
      const entries = await extractDroppedEntries(e.dataTransfer);
      if (entries.length > 0) {
        await runUploadBatch({
          entries,
          baseParentId: targetFolderId,
          onTasksChange: setUploadTasks,
          onFileUploaded: () => fetchItems({ forceFresh: true }),
        });
      }
    }
  }

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || "").toUpperCase();
      const isTyping =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (document.activeElement as HTMLElement)?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((p) => !p);
        return;
      }

      if (isTyping || previewItem || shareItem || renameItem || newFolderOpen || newDocKind) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setSelectedIds(items.map((i) => i.id));
        return;
      }

      if (e.key === "Escape") {
        setSelectedIds([]);
        setNewMenuOpen(false);
        setMobileFabOpen(false);
        setMobileNavOpen(false);
        return;
      }

      if (e.key === "F2" && selectedItems.length === 1) {
        e.preventDefault();
        setRenameItem(selectedItems[0]);
        return;
      }

      if (e.key === "Enter" && selectedItems.length === 1) {
        e.preventDefault();
        handleOpenItem(selectedItems[0]);
        return;
      }

      if (e.key === "Delete" && selectedItems.length > 0 && view !== "trash") {
        e.preventDefault();
        handleBatchAction("trash", selectedItems.map((i) => i.id));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    items,
    selectedItems,
    view,
    previewItem,
    shareItem,
    renameItem,
    newFolderOpen,
    newDocKind,
    handleBatchAction,
    handleOpenItem,
  ]);

  const storageSummary = data?.storageSummary;
  const quotaPct =
    storageSummary && storageSummary.quotaBytes > 0
      ? Math.min(100, (storageSummary.usedBytes / storageSummary.quotaBytes) * 100)
      : 0;
  const activeBreadcrumbs =
    view === "storage"
      ? [{ id: null, name: "Storage & Multi-Cloud Vault" }]
      : data?.breadcrumbs ?? [{ id: null, name: "My Drive" }];
  const currentFolderName = activeBreadcrumbs[activeBreadcrumbs.length - 1]?.name || "My Drive";

  return (
    <div
      className="h-[100dvh] w-full overflow-hidden flex flex-col bg-[var(--bg-shell)] text-[var(--ink-primary)]"
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        dragCounterRef.current++;
        setExternalDragOver(true);
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
        if (dragCounterRef.current === 0) setExternalDragOver(false);
      }}
      onDrop={async (e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        dragCounterRef.current = 0;
        setExternalDragOver(false);
        const entries = await extractDroppedEntries(e.dataTransfer);
        await startUploadEntries(entries);
      }}
    >
      <DragDropOverlay visible={externalDragOver} folderName={currentFolderName} />

      {/* Hidden File & Folder Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={async (e) => {
          const picked = Array.from(e.target.files || []).map((file) => ({
            file,
            relativePath: file.name,
          }));
          e.target.value = "";
          await startUploadEntries(picked);
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
        multiple
        className="hidden"
        onChange={async (e) => {
          const picked = Array.from(e.target.files || []).map((file) => ({
            file,
            relativePath: file.webkitRelativePath || file.name,
          }));
          e.target.value = "";
          await startUploadEntries(picked);
        }}
      />
      <input
        ref={versionInputRef}
        type="file"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          const targetId = versionTargetId;
          e.target.value = "";
          setVersionTargetId(null);
          if (file && targetId) {
            await startUploadEntries([{ file, relativePath: file.name }], targetId);
          }
        }}
      />

      {/* Top Google Drive Header */}
      <header className="shrink-0 bg-[var(--bg-shell)]">
        <div className="h-14 md:h-16 px-3 sm:px-4 flex items-center justify-between gap-2">
          {/* Brand & Mobile Drawer Trigger */}
          <div className="flex items-center gap-1.5 sm:gap-2 lg:w-[232px] shrink-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-full hover:bg-[var(--bg-hover)] text-[var(--ink-secondary)]"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => navigateTo("my-drive", null)}
              className="vs-pressable flex items-center gap-2 px-1 py-1 rounded-xl hover:bg-[var(--bg-hover)]/60"
            >
              <VaultDriveLogo />
              <span className="text-[18px] sm:text-[19px] font-medium tracking-tight text-[var(--ink-primary)]">
                VaultShard
              </span>
            </button>
          </div>

          {/* Desktop/Tablet Pill Search Bar */}
          <div className="hidden md:block flex-1 min-w-0 max-w-2xl">
            <SearchPillBar
              value={searchQuery}
              onChange={setSearchQuery}
              filtersActive={showFilters || filterType !== "all" || filterOwner !== "all"}
              onToggleFilters={() => setShowFilters((s) => !s)}
            />
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              title="Command Palette (Ctrl+K)"
              className="vs-pressable hidden lg:inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
            >
              <span>Commands</span>
              <kbd className="font-mono text-[10px] text-[var(--ink-muted)]">Ctrl+K</kbd>
            </button>

            <button
              type="button"
              onClick={() => fetchItems({ forceFresh: true })}
              title="Refresh Drive"
              className="vs-pressable p-2 rounded-full hover:bg-[var(--bg-hover)] text-[var(--ink-secondary)]"
            >
              <RefreshCw className={`w-4 h-4 ${loading || syncing ? "animate-spin" : ""}`} />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              title={darkMode ? "Switch to Daylight mode" : "Switch to Obsidian Dark mode"}
              className="vs-pressable p-2 rounded-full hover:bg-[var(--bg-hover)] text-[var(--ink-secondary)]"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <Link
              href="/auth"
              className="vs-pressable ml-0.5 sm:ml-1 inline-flex items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1 xl:pl-1.5 xl:pr-3 text-xs font-medium hover:bg-[var(--bg-hover)]"
              title={data?.currentUser.email || "Account"}
            >
              <span
                className="w-7 h-7 rounded-full text-white text-xs font-semibold flex items-center justify-center shrink-0"
                style={{ backgroundColor: data?.currentUser.avatarColor || "#1a73e8" }}
              >
                {(data?.currentUser.displayName || "D").slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden xl:inline max-w-[110px] truncate">
                {data?.currentUser.isDemo ? "Demo Drive" : data?.currentUser.displayName}
              </span>
              <LogIn className="hidden sm:block xl:hidden w-3.5 h-3.5 text-[var(--ink-muted)] mr-1" />
            </Link>
          </div>
        </div>

        {/* Dedicated Full-Width Mobile Search Row */}
        <div className="px-3 pb-2.5 md:hidden">
          <SearchPillBar
            value={searchQuery}
            onChange={setSearchQuery}
            filtersActive={showFilters || filterType !== "all" || filterOwner !== "all"}
            onToggleFilters={() => setShowFilters((s) => !s)}
          />
        </div>
      </header>

      {/* Body Split: Left Rail + Main Work Surface + Optional Details Drawer */}
      <div className="flex-1 min-h-0 flex px-2 sm:px-3 pb-3 gap-3">
        <div
          className={`fixed inset-0 z-30 bg-black/35 backdrop-blur-[1px] lg:hidden transition-opacity duration-200 ${
            mobileNavOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          }`}
          style={{ transitionTimingFunction: "var(--ease-out)" }}
          onClick={() => setMobileNavOpen(false)}
        />

        {/* Left Navigation Rail (with mobile swipe-left-to-dismiss) */}
        <aside
          ref={mobileNavAsideRef}
          onPointerDown={(e) => {
            if (!mobileNavOpen || e.pointerType === "mouse") return;
            navSwipeRef.current = { x: e.clientX, t: Date.now() };
            mobileNavAsideRef.current?.setAttribute("data-dragging", "true");
          }}
          onPointerMove={(e) => {
            if (!navSwipeRef.current || !mobileNavAsideRef.current) return;
            const dx = Math.min(0, e.clientX - navSwipeRef.current.x);
            mobileNavAsideRef.current.style.transform = `translateX(${dx}px)`;
          }}
          onPointerUp={(e) => {
            if (!navSwipeRef.current || !mobileNavAsideRef.current) return;
            const dx = e.clientX - navSwipeRef.current.x;
            const dt = Math.max(1, Date.now() - navSwipeRef.current.t);
            const vx = dx / dt;
            mobileNavAsideRef.current.removeAttribute("data-dragging");
            mobileNavAsideRef.current.style.transform = "";
            navSwipeRef.current = null;
            if (dx < -64 || vx < -0.35) {
              setMobileNavOpen(false);
            }
          }}
          onPointerCancel={() => {
            if (mobileNavAsideRef.current) {
              mobileNavAsideRef.current.removeAttribute("data-dragging");
              mobileNavAsideRef.current.style.transform = "";
            }
            navSwipeRef.current = null;
          }}
          className={`vs-drawer-left fixed inset-y-0 left-0 z-40 w-[248px] shrink-0 bg-[var(--bg-shell)] p-3 flex flex-col justify-between lg:static lg:translate-x-0 lg:p-1 ${
            mobileNavOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"
          }`}
        >
          <div className="space-y-3 overflow-y-auto overscroll-contain pr-1">
            {/* Mobile Drawer Close Row */}
            <div className="lg:hidden flex items-center justify-between pb-1 border-b border-[var(--border-hairline)]">
              <div className="flex items-center gap-2">
                <VaultDriveLogo />
                <span className="text-base font-semibold">VaultShard</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="vs-pressable p-1.5 rounded-full hover:bg-[var(--bg-hover)] text-[var(--ink-secondary)]"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* + New FAB & Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNewMenuOpen((o) => !o)}
                className="vs-pressable inline-flex items-center gap-3 rounded-2xl bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] border border-[var(--border-hairline)] shadow-[var(--shadow-card)] px-5 py-3.5 text-sm font-medium text-[var(--ink-primary)]"
              >
                <Plus
                  className={`w-5 h-5 text-[var(--accent)] transition-transform duration-200 ${
                    newMenuOpen ? "rotate-45" : ""
                  }`}
                  style={{ transitionTimingFunction: "var(--ease-out)" }}
                  strokeWidth={2.2}
                />
                <span>New</span>
              </button>

              {newMenuPresence.mounted && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setNewMenuOpen(false)}
                  />
                  <div
                    data-state={newMenuPresence.dataState}
                    style={{ "--popover-origin": "top left" } as React.CSSProperties}
                    className="vs-popover absolute left-0 top-14 z-50 w-64 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-2 shadow-[var(--shadow-float)] text-[13px]"
                  >
                    <NewMenuBtn
                      icon={<FolderPlus className="w-4 h-4 text-[var(--ink-secondary)]" />}
                      label="New folder"
                      onClick={() => {
                        setNewMenuOpen(false);
                        setNewFolderOpen(true);
                      }}
                    />
                    <div className="my-1.5 h-px bg-[var(--border-hairline)]" />
                    <NewMenuBtn
                      icon={<Upload className="w-4 h-4 text-[var(--ink-secondary)]" />}
                      label="File upload"
                      onClick={() => {
                        setNewMenuOpen(false);
                        fileInputRef.current?.click();
                      }}
                    />
                    <NewMenuBtn
                      icon={<FolderUp className="w-4 h-4 text-[var(--ink-secondary)]" />}
                      label="Folder upload"
                      onClick={() => {
                        setNewMenuOpen(false);
                        folderInputRef.current?.click();
                      }}
                    />
                    <div className="my-1.5 h-px bg-[var(--border-hairline)]" />
                    <NewMenuBtn
                      icon={<FileText className="w-4 h-4 text-[#1a73e8]" />}
                      label="VaultDoc (Cloud Document)"
                      onClick={() => {
                        setNewMenuOpen(false);
                        setNewDocKind("doc");
                      }}
                    />
                    <NewMenuBtn
                      icon={<FileSpreadsheet className="w-4 h-4 text-[#188038]" />}
                      label="VaultSheet (Formula Sheet)"
                      onClick={() => {
                        setNewMenuOpen(false);
                        setNewDocKind("sheet");
                      }}
                    />
                    <NewMenuBtn
                      icon={<FileCode2 className="w-4 h-4 text-[#8e24aa]" />}
                      label="VaultCode / Markdown"
                      onClick={() => {
                        setNewMenuOpen(false);
                        setNewDocKind("code");
                      }}
                    />
                  </div>
                </>
              )}
            </div>

            {/* Drive Navigation Views */}
            <nav className="space-y-0.5" aria-label="Drive navigation">
              {VIEW_NAV.map((item) => {
                const Icon = item.icon;
                const active = view === item.id && (item.id !== "my-drive" || !parentId);
                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      onPointerEnter={() => {
                        void prefetchView({ view: item.id, parentId: null });
                      }}
                      onClick={() => navigateTo(item.id, null)}
                      onDragOver={
                        item.id === "my-drive"
                          ? (e) => {
                              e.preventDefault();
                            }
                          : undefined
                      }
                      onDrop={
                        item.id === "my-drive"
                          ? (e) => {
                              e.preventDefault();
                              handleDropOnFolderId(e, null);
                            }
                          : undefined
                      }
                      className={`vs-pressable w-full flex items-center justify-between gap-2.5 px-3.5 py-2 rounded-full text-[13.5px] font-medium ${
                        active
                          ? "bg-[var(--nav-active-bg)] text-[var(--nav-active-ink)]"
                          : "text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {item.id === "trash" && (storageSummary?.trashedCount ?? 0) > 0 && (
                        <span className="text-[11px] font-mono px-1.5 rounded-full bg-[var(--bg-surface)]">
                          {storageSummary?.trashedCount}
                        </span>
                      )}
                      {item.id === "my-drive" && (
                        <span
                          onClick={(e) => {
                            e.stopPropagation();
                            setTreeExpanded((t) => !t);
                          }}
                          className="p-0.5 rounded hover:bg-black/10"
                        >
                          <ChevronRight
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${
                              treeExpanded ? "rotate-90" : ""
                            }`}
                            style={{ transitionTimingFunction: "var(--ease-out)" }}
                          />
                        </span>
                      )}
                    </button>

                    {/* Collapsible Folder Tree under My Drive */}
                    {item.id === "my-drive" && data?.foldersTree && (
                      <div className="vs-collapsible pl-4 mt-0.5" data-open={treeExpanded ? "true" : "false"}>
                        <div className="space-y-0.5">
                          <SidebarFolderTree
                            folders={data.foldersTree}
                            parentId={null}
                            activeFolderId={view === "my-drive" ? parentId : null}
                            expandedIds={expandedFolderIds}
                            onToggleExpand={(id) =>
                              setExpandedFolderIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(id)) next.delete(id);
                                else next.add(id);
                                return next;
                              })
                            }
                            onSelectFolder={(id) => navigateTo("my-drive", id)}
                            onPrefetchFolder={(id) => {
                              void prefetchView({ view: "my-drive", parentId: id });
                            }}
                            onDropOnFolder={handleDropOnFolderId}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>
          </div>

          {/* Storage Meter */}
          <button
            type="button"
            onPointerEnter={() => {
              void prefetchStorageAnalytics();
            }}
            onClick={() => navigateTo("storage", null)}
            className="vs-pressable mt-3 p-3 rounded-2xl hover:bg-[var(--bg-hover)] text-left space-y-2"
          >
            <div className="h-1.5 w-full rounded-full bg-[var(--border-hairline)] overflow-hidden">
              <div
                className="h-full w-full origin-left bg-[var(--accent)] rounded-full transition-transform duration-300"
                style={{
                  transform: `scaleX(${Math.max(storageSummary?.usedBytes ? 0.03 : 0, quotaPct / 100)})`,
                  transitionTimingFunction: "var(--ease-out)",
                }}
              />
            </div>
            <div className="text-xs text-[var(--ink-secondary)]">
              <span className="font-medium text-[var(--ink-primary)]">
                {formatBytes(storageSummary?.usedBytes ?? 0)}
              </span>{" "}
              of {formatBytes(storageSummary?.quotaBytes ?? 5368709120)} used
            </div>
          </button>
        </aside>

        {/* Main Rounded Drive Surface */}
        <main className="flex-1 min-w-0 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-col overflow-hidden shadow-[var(--shadow-card)]">
          {/* Smooth Collapsible Search Filter Bar */}
          <div className="vs-collapsible" data-open={showFilters ? "true" : "false"}>
            <div>
              <div className="px-4 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-[var(--ink-secondary)]">Filters:</span>
                <select
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1"
                >
                  <option value="all">Type: All</option>
                  <option value="folder">Folders</option>
                  <option value="doc">Docs &amp; Text</option>
                  <option value="sheet">Sheets &amp; CSV</option>
                  <option value="pdf">PDFs</option>
                  <option value="image">Images</option>
                  <option value="video">Videos</option>
                  <option value="audio">Audio</option>
                  <option value="code">Code &amp; Markdown</option>
                  <option value="archive">Archives</option>
                </select>

                <select
                  value={filterOwner}
                  onChange={(e) => setFilterOwner(e.target.value)}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1"
                >
                  <option value="all">People: Anyone</option>
                  <option value="me">Owned by me</option>
                  <option value="shared">Shared with me</option>
                </select>

                {(filterType !== "all" || filterOwner !== "all" || searchQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilterType("all");
                      setFilterOwner("all");
                      setSearchQuery("");
                    }}
                    className="vs-pressable text-[var(--accent)] hover:underline ml-1"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* View Header + Breadcrumbs / In-Place Selection Toolbar (zero layout shift!) */}
          <div className="px-3 sm:px-6 min-h-[56px] py-2 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 shrink-0">
            {selectedItems.length > 0 && view !== "storage" ? (
              <div className="vs-view-enter flex-1 min-w-0 flex flex-wrap items-center justify-between gap-2 rounded-2xl md:rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-3 py-1.5 text-xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="p-1 rounded-full hover:bg-black/10"
                    aria-label="Clear selection"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <span className="font-semibold whitespace-nowrap">
                    {selectedItems.length} selected
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {view === "trash" ? (
                    <>
                      <ActionPill
                        icon={<RotateCcw className="w-3.5 h-3.5" />}
                        label="Restore"
                        onClick={() => handleBatchAction("restore", selectedIds)}
                      />
                      <ActionPill
                        icon={<Trash2 className="w-3.5 h-3.5 text-[var(--crit)]" />}
                        label="Delete forever"
                        onClick={() => handleBatchAction("delete", selectedIds)}
                      />
                    </>
                  ) : (
                    <>
                      {selectedItems.length === 1 && (
                        <ActionPill
                          icon={<Eye className="w-3.5 h-3.5 text-[var(--accent)]" />}
                          label="Open"
                          onClick={() => handleOpenItem(selectedItems[0])}
                        />
                      )}
                      {selectedItems.length === 1 && (
                        <ActionPill
                          icon={<Share2 className="w-3.5 h-3.5" />}
                          label="Share"
                          onClick={() => setShareItem(selectedItems[0])}
                        />
                      )}
                      <ActionPill
                        icon={<Download className="w-3.5 h-3.5" />}
                        label={selectedItems.length > 1 ? "ZIP" : "Get"}
                        onClick={() => handleDownloadItems(selectedItems)}
                      />
                      <ActionPill
                        icon={<FolderInput className="w-3.5 h-3.5" />}
                        label="Move"
                        onClick={() => setMoveItems(selectedItems)}
                      />
                      <ActionPill
                        icon={<Star className="w-3.5 h-3.5" />}
                        label="Star"
                        onClick={() => handleBatchAction("star", selectedIds)}
                      />
                      <ActionPill
                        icon={<Trash2 className="w-3.5 h-3.5 text-[var(--crit)]" />}
                        label="Trash"
                        onClick={() => handleBatchAction("trash", selectedIds)}
                      />
                    </>
                  )}
                </div>
              </div>
            ) : (
              /* Breadcrumb Trail */
              <div className="flex items-center gap-1 overflow-x-auto min-w-0 flex-1">
                {activeBreadcrumbs.map((crumb, idx) => {
                  const isLast = idx === activeBreadcrumbs.length - 1;
                  return (
                    <React.Fragment key={`${crumb.id ?? "root"}-${idx}`}>
                      {idx > 0 && (
                        <ChevronRight className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          navigateTo(
                            view === "shared" && crumb.id
                              ? "shared"
                              : view === "home" ||
                                  view === "recent" ||
                                  view === "starred" ||
                                  view === "trash" ||
                                  view === "storage"
                                ? view
                                : "my-drive",
                            crumb.id
                          )
                        }
                        onDragOver={(e) => {
                          if (view === "my-drive") e.preventDefault();
                        }}
                        onDrop={(e) => {
                          if (view === "my-drive") {
                            e.preventDefault();
                            handleDropOnFolderId(e, crumb.id);
                          }
                        }}
                        className={`px-2 py-1 rounded-full text-[15px] sm:text-[17px] transition-colors whitespace-nowrap ${
                          activeBreadcrumbs.length === 1
                            ? "truncate max-w-full"
                            : "truncate max-w-[160px] sm:max-w-[240px]"
                        } ${
                          isLast
                            ? "font-semibold text-[var(--ink-primary)]"
                            : "font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                        }`}
                      >
                        {crumb.name}
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
            )}

            {/* View Controls (hidden on mobile while multi-select bar is active to prevent crowding) */}
            {view !== "storage" && (
              <div
                className={`items-center gap-1.5 text-xs shrink-0 ${
                  selectedItems.length > 0 ? "hidden md:flex" : "flex"
                }`}
              >
                {view === "trash" && items.length > 0 && (
                  <button
                    type="button"
                    onClick={handleEmptyTrash}
                    className="rounded-full bg-[var(--crit-bg)] text-[var(--crit)] px-3.5 py-1.5 font-medium hover:opacity-90 mr-1"
                  >
                    Empty Trash
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (selectedIds.length === items.length) setSelectedIds([]);
                    else setSelectedIds(items.map((i) => i.id));
                  }}
                  title="Select all"
                  className="hidden sm:inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] px-2.5 py-1.5 hover:bg-[var(--bg-hover)]"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>{selectedIds.length === items.length && items.length > 0 ? "Deselect" : "Select all"}</span>
                </button>

                <div className="flex items-center rounded-full border border-[var(--border-hairline)] overflow-hidden">
                  <select
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(e.target.value as "name" | "updated_at" | "size_bytes")
                    }
                    className="bg-transparent px-2.5 py-1.5 outline-none text-[var(--ink-primary)]"
                  >
                    <option value="name">Name</option>
                    <option value="updated_at">Modified</option>
                    <option value="size_bytes">Size</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
                    title={`Sort direction: ${sortDir}`}
                    className="px-2 py-1.5 border-l border-[var(--border-hairline)] hover:bg-[var(--bg-hover)]"
                  >
                    <ArrowDownUp className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Animated Segmented List / Grid Pill */}
                <div className="relative inline-grid grid-cols-2 rounded-full border border-[var(--border-hairline)] overflow-hidden p-0.5 bg-[var(--bg-subtle)]">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-full bg-[var(--nav-active-bg)] transition-transform duration-200"
                    style={{
                      transform: `translateX(${layout === "grid" ? "100%" : "0%"})`,
                      transitionTimingFunction: "var(--ease-out)",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => layout !== "list" && toggleLayout()}
                    aria-label="List layout"
                    className={`relative z-10 py-1 px-2.5 rounded-full transition-colors duration-150 ${
                      layout === "list"
                        ? "text-[var(--nav-active-ink)]"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    <List className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => layout !== "grid" && toggleLayout()}
                    aria-label="Grid layout"
                    className={`relative z-10 py-1 px-2.5 rounded-full transition-colors duration-150 ${
                      layout === "grid"
                        ? "text-[var(--nav-active-ink)]"
                        : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    <LayoutGrid className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (detailsItem) setDetailsItem(null);
                    else if (selectedItems[0]) setDetailsItem(selectedItems[0]);
                    else if (items[0]) setDetailsItem(items[0]);
                  }}
                  title="Toggle details panel"
                  aria-label="Toggle details panel"
                  className={`vs-pressable p-2 rounded-full ${
                    detailsItem
                      ? "bg-[var(--nav-active-bg)] text-[var(--nav-active-ink)]"
                      : "hover:bg-[var(--bg-hover)] text-[var(--ink-secondary)]"
                  }`}
                >
                  <Info className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Main Workspace Scrollable Area */}
          <div
            className="flex-1 overflow-y-auto overscroll-contain"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedIds([]);
            }}
          >
            {view === "storage" ? (
              <StorageView
                onOpenItem={(it) => setPreviewItem(it)}
                onRefreshParent={() => fetchItems({ forceFresh: true })}
              />
            ) : loading && items.length === 0 ? (
              <div className="p-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-44 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] animate-pulse"
                  />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div key={`empty-${view}-${parentId ?? "root"}`} className="vs-view-enter h-full">
                <EmptyState
                  view={view}
                  hasSearch={Boolean(debouncedQuery || filterType !== "all")}
                  onNewFolder={() => setNewFolderOpen(true)}
                  onUpload={() => fileInputRef.current?.click()}
                />
              </div>
            ) : layout === "grid" ? (
              <div
                key={`grid-${view}-${parentId ?? "root"}`}
                className="vs-view-enter p-4 sm:p-6 space-y-6"
              >
                {folders.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                      Folders ({folders.length})
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
                      {folders.map((folder) => (
                        <FileCard
                          key={folder.id}
                          item={folder}
                          selected={selectedIds.includes(folder.id)}
                          onSelect={handleSelectItem}
                          onOpen={handleOpenItem}
                          onContextMenu={handleContextMenuOpen}
                          onToggleStar={handleToggleStar}
                          onDragStartItem={handleDragStartItem}
                          onDropOnFolder={handleDropOnFolderCard}
                          onPrefetch={handlePrefetchItem}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {files.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                      Files ({files.length})
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5">
                      {files.map((file) => (
                        <FileCard
                          key={file.id}
                          item={file}
                          selected={selectedIds.includes(file.id)}
                          onSelect={handleSelectItem}
                          onOpen={handleOpenItem}
                          onContextMenu={handleContextMenuOpen}
                          onToggleStar={handleToggleStar}
                          onDragStartItem={handleDragStartItem}
                          onDropOnFolder={handleDropOnFolderCard}
                          onPrefetch={handlePrefetchItem}
                        />
                      ))}
                    </div>
                  </section>
                )}
              </div>
            ) : (
              <div key={`list-${view}-${parentId ?? "root"}`} className="vs-view-enter">
                <table className="w-full table-fixed text-left border-collapse">
                  <thead className="sticky top-0 z-10 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] text-xs font-semibold text-[var(--ink-secondary)]">
                    <tr>
                      <th className="py-2.5 pl-3 sm:pl-4 pr-2 w-auto">Name</th>
                      <th className="hidden md:table-cell py-2.5 px-3 w-40">Owner</th>
                      <th className="hidden sm:table-cell py-2.5 px-3 w-28">Modified</th>
                      <th className="hidden lg:table-cell py-2.5 px-3 w-24">Size</th>
                      <th className="py-2.5 pl-1 pr-2 sm:pr-4 text-right w-11 sm:w-36">
                        <span className="sr-only sm:not-sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <FileRow
                        key={item.id}
                        item={item}
                        selected={selectedIds.includes(item.id)}
                        onSelect={handleSelectItem}
                        onOpen={handleOpenItem}
                        onContextMenu={handleContextMenuOpen}
                        onToggleStar={handleToggleStar}
                        onShare={(it) => setShareItem(it)}
                        onDownload={(it) => handleDownloadItems([it])}
                        onDragStartItem={handleDragStartItem}
                        onDropOnFolder={handleDropOnFolderCard}
                        onPrefetch={handlePrefetchItem}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </main>

        {/* Details / Activity / Comments / Versions Drawer (Animated mobile slide-over with swipe, docked md+ panel) */}
        {detailsPresence.mounted && detailsPresence.item && (
          <div
            data-state={detailsPresence.dataState}
            onClick={() => setDetailsItem(null)}
            className="vs-backdrop fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px] md:static md:inset-auto md:z-auto md:bg-transparent md:backdrop-blur-none md:opacity-100 md:rounded-2xl md:border md:border-[var(--border-hairline)] md:overflow-hidden md:shadow-[var(--shadow-card)]"
          >
            <div
              ref={mobileDetailsSheetRef}
              data-state={detailsPresence.dataState}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => {
                if (window.innerWidth >= 768 || e.pointerType === "mouse") return;
                detailsSwipeRef.current = { x: e.clientX, t: Date.now() };
                mobileDetailsSheetRef.current?.setAttribute("data-dragging", "true");
              }}
              onPointerMove={(e) => {
                if (!detailsSwipeRef.current || !mobileDetailsSheetRef.current) return;
                const dx = Math.max(0, e.clientX - detailsSwipeRef.current.x);
                mobileDetailsSheetRef.current.style.transform = `translateX(${dx}px)`;
              }}
              onPointerUp={(e) => {
                if (!detailsSwipeRef.current || !mobileDetailsSheetRef.current) return;
                const dx = e.clientX - detailsSwipeRef.current.x;
                const dt = Math.max(1, Date.now() - detailsSwipeRef.current.t);
                const vx = dx / dt;
                mobileDetailsSheetRef.current.removeAttribute("data-dragging");
                mobileDetailsSheetRef.current.style.transform = "";
                detailsSwipeRef.current = null;
                if (dx > 64 || vx > 0.35) {
                  setDetailsItem(null);
                }
              }}
              onPointerCancel={() => {
                if (mobileDetailsSheetRef.current) {
                  mobileDetailsSheetRef.current.removeAttribute("data-dragging");
                  mobileDetailsSheetRef.current.style.transform = "";
                }
                detailsSwipeRef.current = null;
              }}
              className="vs-drawer-panel w-full max-w-sm md:w-auto h-full shadow-2xl md:shadow-none"
            >
              <DetailsDrawer
                item={detailsPresence.item}
                onClose={() => setDetailsItem(null)}
                onShare={(it) => setShareItem(it)}
                onRefresh={() => fetchItems({ forceFresh: true })}
              />
            </div>
          </div>
        )}
      </div>

      {/* Mobile Floating "+ New" Action Button */}
      <div className="lg:hidden fixed bottom-5 right-5 z-30">
        {fabMenuPresence.mounted && (
          <>
            <div
              data-state={fabMenuPresence.dataState}
              className="vs-backdrop fixed inset-0 z-30 bg-black/25"
              onClick={() => setMobileFabOpen(false)}
            />
            <div
              data-state={fabMenuPresence.dataState}
              style={{ "--popover-origin": "bottom right" } as React.CSSProperties}
              className="vs-popover absolute right-0 bottom-16 z-40 w-60 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-2 shadow-[var(--shadow-float)] text-[13px]"
            >
              <NewMenuBtn
                icon={<FolderPlus className="w-4 h-4 text-[var(--ink-secondary)]" />}
                label="New folder"
                onClick={() => {
                  setMobileFabOpen(false);
                  setNewFolderOpen(true);
                }}
              />
              <NewMenuBtn
                icon={<Upload className="w-4 h-4 text-[var(--ink-secondary)]" />}
                label="File upload"
                onClick={() => {
                  setMobileFabOpen(false);
                  fileInputRef.current?.click();
                }}
              />
              <NewMenuBtn
                icon={<FolderUp className="w-4 h-4 text-[var(--ink-secondary)]" />}
                label="Folder upload"
                onClick={() => {
                  setMobileFabOpen(false);
                  folderInputRef.current?.click();
                }}
              />
              <div className="my-1.5 h-px bg-[var(--border-hairline)]" />
              <NewMenuBtn
                icon={<FileText className="w-4 h-4 text-[#1a73e8]" />}
                label="VaultDoc"
                onClick={() => {
                  setMobileFabOpen(false);
                  setNewDocKind("doc");
                }}
              />
              <NewMenuBtn
                icon={<FileSpreadsheet className="w-4 h-4 text-[#188038]" />}
                label="VaultSheet"
                onClick={() => {
                  setMobileFabOpen(false);
                  setNewDocKind("sheet");
                }}
              />
              <NewMenuBtn
                icon={<FileCode2 className="w-4 h-4 text-[#8e24aa]" />}
                label="VaultCode / Markdown"
                onClick={() => {
                  setMobileFabOpen(false);
                  setNewDocKind("code");
                }}
              />
            </div>
          </>
        )}
        <button
          type="button"
          onClick={() => setMobileFabOpen((o) => !o)}
          aria-label="Create or upload"
          className="vs-pressable relative z-40 w-14 h-14 rounded-2xl bg-[var(--accent)] text-white shadow-[var(--shadow-float)] flex items-center justify-center hover:bg-[var(--accent-hover)]"
        >
          <Plus
            className={`w-6 h-6 transition-transform duration-200 ${mobileFabOpen ? "rotate-45" : ""}`}
            style={{ transitionTimingFunction: "var(--ease-out)" }}
          />
        </button>
      </div>

      {/* Modals, Preview, Palette, Context Menu, Upload Queue, Toasts */}
      <ContextMenu
        menu={contextMenu}
        isTrashView={view === "trash"}
        onClose={() => setContextMenu(null)}
        onOpen={handleOpenItem}
        onDownload={(it) => handleDownloadItems([it])}
        onShare={(it) => setShareItem(it)}
        onRename={(it) => setRenameItem(it)}
        onMove={(it) => setMoveItems([it])}
        onCopy={handleCopyItem}
        onToggleStar={handleToggleStar}
        onColorChange={handleColorChange}
        onShowDetails={(it) => setDetailsItem(it)}
        onUploadVersion={(it) => {
          setVersionTargetId(it.id);
          versionInputRef.current?.click();
        }}
        onVaultMirror={async (it) => {
          const action = it.mirror_url || it.mirror_path ? "verify" : "mirror";
          notify(
            action === "mirror"
              ? `Mirroring "${it.name}" to Multi-Cloud Vault…`
              : `Verifying SHA-256 integrity for "${it.name}"…`
          );
          const res = await fetch(`/api/drive/items/${it.id}/vault`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action }),
          });
          const json = await res.json();
          if (res.ok) {
            notify(
              action === "mirror"
                ? "Mirrored to Vercel Blob & Supabase secondary bucket!"
                : json.healed
                  ? "Detected bit-rot & healed from Multi-Cloud mirror!"
                  : "SHA-256 integrity verified 100% healthy."
            );
            await fetchItems({ forceFresh: true });
          } else {
            notify(json.error || "Vault check failed.", "err");
          }
        }}
        onTrash={(it) => handleBatchAction("trash", [it.id])}
        onRestore={(it) => handleBatchAction("restore", [it.id])}
        onDeleteForever={(it) => handleBatchAction("delete", [it.id])}
      />

      <NewFolderModal
        open={newFolderOpen}
        onClose={() => setNewFolderOpen(false)}
        onCreate={async (name, folderColor) => {
          const res = await fetch("/api/drive/folders", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name,
              folderColor,
              parentId: view === "my-drive" || view === "shared" ? parentId : null,
            }),
          });
          const json = await res.json();
          if (!res.ok) {
            notify(json.error || "Failed to create folder.", "err");
            return;
          }
          notify(`Folder "${name}" created.`);
          await fetchItems({ forceFresh: true });
        }}
      />

      <NewCloudDocModal
        kind={newDocKind}
        onClose={() => setNewDocKind(null)}
        onCreate={async (kind, name) => {
          const res = await fetch("/api/drive/docs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              itemType: kind,
              name,
              parentId: view === "my-drive" || view === "shared" ? parentId : null,
            }),
          });
          const json = await res.json();
          if (!res.ok) {
            notify(json.error || "Failed to create document.", "err");
            return;
          }
          await fetchItems({ forceFresh: true });
          setPreviewItem(json.item);
        }}
      />

      <RenameModal
        item={renameItem}
        onClose={() => setRenameItem(null)}
        onRename={async (it, newName) => {
          setData((curr) =>
            curr
              ? {
                  ...curr,
                  items: curr.items.map((x) =>
                    x.id === it.id ? { ...x, name: newName } : x
                  ),
                }
              : curr
          );
          const res = await fetch(`/api/drive/items/${it.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: newName }),
          });
          if (res.ok) {
            notify(`Renamed to "${newName}".`);
            await fetchItems({ forceFresh: true });
          }
        }}
      />

      <MoveModal
        itemsToMove={moveItems}
        foldersTree={data?.foldersTree ?? []}
        onClose={() => setMoveItems([])}
        onMove={async (targetParent) => {
          await handleBatchAction(
            "move",
            moveItems.map((m) => m.id),
            targetParent
          );
        }}
      />

      <ShareModal
        item={shareItem}
        onClose={() => setShareItem(null)}
        onUpdated={() => fetchItems({ forceFresh: true })}
      />

      <PreviewModal
        item={previewItem}
        siblings={items}
        onClose={() => setPreviewItem(null)}
        onSelectSibling={(it) => setPreviewItem(it)}
        onShare={(it) => setShareItem(it)}
        onOpenDetails={(it) => setDetailsItem(it)}
        onSaved={() => fetchItems({ forceFresh: true })}
      />

      <CommandPalette
        open={paletteOpen}
        items={items}
        darkMode={darkMode}
        onClose={() => setPaletteOpen(false)}
        onSelectItem={handleOpenItem}
        onNavigateView={(v) => navigateTo(v, null)}
        onCreateAction={(k) => {
          if (k === "folder") setNewFolderOpen(true);
          else setNewDocKind(k);
        }}
        onToggleTheme={toggleTheme}
        onToggleLayout={toggleLayout}
      />

      <UploadManager
        tasks={uploadTasks}
        onClearDone={() =>
          setUploadTasks((prev) =>
            prev.filter((t) => t.status !== "done" && t.status !== "error")
          )
        }
      />

      {toastPresence.mounted && toastPresence.item && (
        <div
          data-state={toastPresence.dataState}
          className={`vs-toast fixed bottom-5 left-1/2 z-50 rounded-full px-5 py-2.5 text-xs font-medium shadow-[var(--shadow-float)] border ${
            toastPresence.item.kind === "err"
              ? "bg-[var(--crit-bg)] text-[var(--crit)] border-[var(--crit)]/30"
              : "bg-slate-900 text-white border-white/10"
          }`}
        >
          {toastPresence.item.msg}
        </div>
      )}
    </div>
  );
}

function VaultDriveLogo() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M11 4H21L29 18L24 27H8L3 18L11 4Z" fill="#E8F0FE" />
      <path d="M11 4L21 4L29 18L24 18L16 4H11Z" fill="#4285F4" />
      <path d="M3 18L11 4L16 13L8 27L3 18Z" fill="#0F9D58" />
      <path d="M8 27L13 18H29L24 27H8Z" fill="#F4B400" />
    </svg>
  );
}

function NewMenuBtn({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="vs-pressable w-full px-4 py-2 flex items-center gap-3 text-left text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function ActionPill({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="vs-pressable inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-3 py-1 font-medium hover:bg-[var(--bg-hover)]"
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function SidebarFolderTree({
  folders,
  parentId,
  activeFolderId,
  expandedIds,
  onToggleExpand,
  onSelectFolder,
  onPrefetchFolder,
  onDropOnFolder,
  depth = 0,
}: {
  folders: FolderTreeNode[];
  parentId: string | null;
  activeFolderId: string | null;
  expandedIds: Set<string>;
  onToggleExpand: (id: string) => void;
  onSelectFolder: (id: string) => void;
  onPrefetchFolder?: (id: string) => void;
  onDropOnFolder: (e: React.DragEvent, targetId: string) => void;
  depth?: number;
}) {
  const levelFolders = folders.filter((f) => f.parent_id === parentId);
  if (levelFolders.length === 0 || depth > 5) return null;

  return (
    <div className="space-y-0.5">
      {levelFolders.map((folder) => {
        const childrenExist = folders.some((f) => f.parent_id === folder.id);
        const isExpanded = expandedIds.has(folder.id);
        const isActive = activeFolderId === folder.id;

        return (
          <div key={folder.id}>
            <button
              type="button"
              onPointerEnter={() => onPrefetchFolder?.(folder.id)}
              onClick={() => onSelectFolder(folder.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                onDropOnFolder(e, folder.id);
              }}
              className={`vs-pressable w-full flex items-center gap-1.5 px-2 py-1.5 rounded-full text-xs font-medium ${
                isActive
                  ? "bg-[var(--nav-active-bg)] text-[var(--nav-active-ink)]"
                  : "text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
              }`}
            >
              {childrenExist ? (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleExpand(folder.id);
                  }}
                  className="p-0.5 rounded hover:bg-black/10"
                >
                  <ChevronRight
                    className={`w-3 h-3 transition-transform duration-200 ${
                      isExpanded ? "rotate-90" : ""
                    }`}
                    style={{ transitionTimingFunction: "var(--ease-out)" }}
                  />
                </span>
              ) : (
                <span className="w-4 shrink-0" />
              )}
              <Folder
                className="w-3.5 h-3.5 shrink-0"
                style={{
                  color: folder.folder_color || "#5f6368",
                  fill: folder.folder_color || "#5f6368",
                }}
              />
              <span className="truncate">{folder.name}</span>
            </button>

            {childrenExist && (
              <div className="vs-collapsible pl-3.5" data-open={isExpanded ? "true" : "false"}>
                <div>
                  <SidebarFolderTree
                    folders={folders}
                    parentId={folder.id}
                    activeFolderId={activeFolderId}
                    expandedIds={expandedIds}
                    onToggleExpand={onToggleExpand}
                    onSelectFolder={onSelectFolder}
                    onPrefetchFolder={onPrefetchFolder}
                    onDropOnFolder={onDropOnFolder}
                    depth={depth + 1}
                  />
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function SearchPillBar({
  value,
  onChange,
  filtersActive,
  onToggleFilters,
}: {
  value: string;
  onChange: (val: string) => void;
  filtersActive: boolean;
  onToggleFilters: () => void;
}) {
  return (
    <div className="flex items-center gap-2 rounded-full bg-[var(--bg-search)] focus-within:bg-[var(--bg-surface)] focus-within:shadow-[var(--shadow-card)] border border-transparent focus-within:border-[var(--border-hairline)] px-3.5 sm:px-4 h-10 sm:h-11 transition-[background-color,box-shadow,border-color] duration-150">
      <Search className="w-4 h-4 text-[var(--ink-secondary)] shrink-0" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search in VaultShard Drive…"
        className="flex-1 min-w-0 bg-transparent text-sm text-[var(--ink-primary)] outline-none placeholder:text-[var(--ink-muted)]"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="vs-pressable p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
        >
          <X className="w-4 h-4 text-[var(--ink-muted)]" />
        </button>
      )}
      <button
        type="button"
        onClick={onToggleFilters}
        title="Search filters"
        className={`vs-pressable p-1.5 rounded-full shrink-0 ${
          filtersActive
            ? "bg-[var(--accent-soft)] text-[var(--accent)]"
            : "hover:bg-black/5 dark:hover:bg-white/10 text-[var(--ink-secondary)]"
        }`}
      >
        <SlidersHorizontal className="w-4 h-4" />
      </button>
    </div>
  );
}

function EmptyState({
  view,
  hasSearch,
  onNewFolder,
  onUpload,
}: {
  view: DriveView;
  hasSearch: boolean;
  onNewFolder: () => void;
  onUpload: () => void;
}) {
  return (
    <div className="h-full min-h-[340px] flex flex-col items-center justify-center p-8 text-center space-y-3">
      <div className="w-16 h-16 rounded-full bg-[var(--bg-subtle)] flex items-center justify-center text-[var(--accent)]">
        <HardDrive className="w-8 h-8" />
      </div>
      <div className="text-base font-semibold text-[var(--ink-primary)]">
        {hasSearch
          ? "No matching files or folders"
          : view === "trash"
            ? "Trash is empty"
            : view === "shared"
              ? "Nothing shared with you yet"
              : view === "starred"
                ? "No starred items yet"
                : "Drop files or folders here"}
      </div>
      <p className="text-xs text-[var(--ink-muted)] max-w-sm">
        {hasSearch
          ? "Try a different search keyword or clear your active filters."
          : view === "my-drive"
            ? "Drag files or entire folders right into this window, or use + New to create a Cloud Document or Spreadsheet."
            : "Items matching this view will appear here automatically."}
      </p>
      {view === "my-drive" && !hasSearch && (
        <div className="flex items-center gap-2 pt-2">
          <button
            type="button"
            onClick={onUpload}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload files</span>
          </button>
          <button
            type="button"
            onClick={onNewFolder}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] px-4 py-2 text-xs font-medium hover:bg-[var(--bg-hover)]"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>New folder</span>
          </button>
        </div>
      )}
    </div>
  );
}
