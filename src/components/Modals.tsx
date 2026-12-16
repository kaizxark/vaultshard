"use client";

import React, { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Check,
  Copy,
  Folder,
  Globe,
  Link2,
  Lock,
  QrCode,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { DRIVE_FOLDER_COLORS } from "@/lib/format";
import {
  getCachedItemDetails,
  invalidateDriveCaches,
  setCachedItemDetails,
} from "@/lib/client-cache";
import { useAnimatedValue, useBooleanPresence } from "@/lib/use-presence";
import type {
  DriveItem,
  FolderTreeNode,
  ItemPermission,
  ShareLinkInfo,
  ShareRole,
} from "@/lib/types";

function ModalFrame({
  open = true,
  title,
  onClose,
  maxWidth = "max-w-md",
  children,
}: {
  open?: boolean;
  title: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  const { mounted, dataState } = useBooleanPresence(open, 150);

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [open, onClose]);

  if (!mounted) return null;

  return (
    <div
      data-state={dataState}
      className="vs-backdrop fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        data-state={dataState}
        onClick={(e) => e.stopPropagation()}
        className={`vs-modal-panel w-full ${maxWidth} rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[var(--shadow-float)] overflow-hidden`}
      >
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-[var(--ink-primary)] truncate">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="vs-pressable p-1.5 rounded-full hover:bg-[var(--bg-hover)] text-[var(--ink-secondary)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 max-h-[82dvh] overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>
  );
}

export function NewFolderModal({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, color: string) => Promise<void>;
}) {
  const { mounted, dataState } = useBooleanPresence(open, 150);
  if (!mounted) return null;
  return (
    <NewFolderForm
      open={dataState === "open"}
      onClose={onClose}
      onCreate={onCreate}
    />
  );
}

function NewFolderForm({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, color: string) => Promise<void>;
}) {
  const [name, setName] = useState("Untitled folder");
  const [color, setColor] = useState<string>(DRIVE_FOLDER_COLORS[1].value);
  const [busy, setBusy] = useState(false);

  return (
    <ModalFrame open={open} title="New folder" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          setBusy(true);
          try {
            await onCreate(name.trim(), color);
            onClose();
          } finally {
            setBusy(false);
          }
        }}
        className="space-y-4"
      >
        <input
          autoFocus
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onFocus={(e) => e.target.select()}
          className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--accent)]"
        />

        <div>
          <div className="text-xs font-medium text-[var(--ink-secondary)] mb-2">
            Folder color
          </div>
          <div className="flex flex-wrap gap-2">
            {DRIVE_FOLDER_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                title={c.name}
                onClick={() => setColor(c.value)}
                className={`w-6 h-6 rounded-full border border-black/15 transition-transform hover:scale-110 ${
                  color === c.value ? "ring-2 ring-offset-2 ring-[var(--accent)]" : ""
                }`}
                style={{ backgroundColor: c.value }}
              />
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-4 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="rounded-full bg-[var(--accent)] px-5 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {busy ? "Creating…" : "Create"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function NewCloudDocModal({
  kind,
  onClose,
  onCreate,
}: {
  kind: "doc" | "sheet" | "code" | null;
  onClose: () => void;
  onCreate: (kind: "doc" | "sheet" | "code", name: string) => Promise<void>;
}) {
  const { item: activeKind, mounted, dataState } = useAnimatedValue(kind, 150);
  if (!mounted || !activeKind) return null;
  return (
    <NewCloudDocForm
      key={activeKind}
      open={dataState === "open"}
      kind={activeKind}
      onClose={onClose}
      onCreate={onCreate}
    />
  );
}

function NewCloudDocForm({
  open,
  kind,
  onClose,
  onCreate,
}: {
  open: boolean;
  kind: "doc" | "sheet" | "code";
  onClose: () => void;
  onCreate: (kind: "doc" | "sheet" | "code", name: string) => Promise<void>;
}) {
  const defaultTitle =
    kind === "doc"
      ? "Untitled Document"
      : kind === "sheet"
        ? "Untitled Spreadsheet"
        : "notes.md";
  const [name, setName] = useState(defaultTitle);
  const [busy, setBusy] = useState(false);

  const heading =
    kind === "doc"
      ? "New VaultDoc"
      : kind === "sheet"
        ? "New VaultSheet"
        : "New Code / Markdown File";

  return (
    <ModalFrame open={open} title={heading} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          setBusy(true);
          try {
            await onCreate(kind, name.trim());
            onClose();
          } finally {
            setBusy(false);
          }
        }}
        className="space-y-4"
      >
        <label className="block space-y-1.5 text-xs">
          <span className="font-medium text-[var(--ink-secondary)]">File name</span>
          <input
            autoFocus
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onFocus={(e) => e.target.select()}
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--accent)]"
          />
        </label>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-4 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="rounded-full bg-[var(--accent)] px-5 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {busy ? "Creating…" : "Create & Open"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function RenameModal({
  item,
  onClose,
  onRename,
}: {
  item: DriveItem | null;
  onClose: () => void;
  onRename: (item: DriveItem, newName: string) => Promise<void>;
}) {
  const { item: activeItem, mounted, dataState } = useAnimatedValue(item, 150);
  if (!mounted || !activeItem) return null;
  return (
    <RenameForm
      key={activeItem.id}
      open={dataState === "open"}
      item={activeItem}
      onClose={onClose}
      onRename={onRename}
    />
  );
}

function RenameForm({
  open,
  item,
  onClose,
  onRename,
}: {
  open: boolean;
  item: DriveItem;
  onClose: () => void;
  onRename: (item: DriveItem, newName: string) => Promise<void>;
}) {
  const [name, setName] = useState(item.name);
  const [busy, setBusy] = useState(false);

  return (
    <ModalFrame open={open} title="Rename" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          setBusy(true);
          try {
            await onRename(item, name.trim());
            onClose();
          } finally {
            setBusy(false);
          }
        }}
        className="space-y-4"
      >
        <input
          autoFocus
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onFocus={(e) => e.target.select()}
          className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink-primary)] outline-none focus:border-[var(--accent)]"
        />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-4 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="rounded-full bg-[var(--accent)] px-5 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {busy ? "Saving…" : "OK"}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function MoveModal({
  itemsToMove,
  foldersTree,
  onClose,
  onMove,
}: {
  itemsToMove: DriveItem[];
  foldersTree: FolderTreeNode[];
  onClose: () => void;
  onMove: (targetParentId: string | null) => Promise<void>;
}) {
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const hasItems = itemsToMove.length > 0;
  const { item: activeItems, mounted, dataState } = useAnimatedValue(
    hasItems ? itemsToMove : null,
    150
  );

  if (!mounted || !activeItems) return null;
  const movingIds = new Set(activeItems.map((i) => i.id));

  return (
    <ModalFrame
      open={dataState === "open"}
      title={`Move ${activeItems.length === 1 ? `"${activeItems[0].name}"` : `${activeItems.length} items`}`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="max-h-64 overflow-y-auto rounded-xl border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => setSelectedFolder(null)}
            className={`w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-xs font-medium ${
              selectedFolder === null
                ? "bg-[var(--bg-selected)] text-[var(--nav-active-ink)]"
                : "hover:bg-[var(--bg-hover)] text-[var(--ink-primary)]"
            }`}
          >
            <Folder className="w-4 h-4 text-[var(--accent)]" />
            <span>My Drive (Root)</span>
          </button>

          {foldersTree
            .filter((f) => !movingIds.has(f.id))
            .map((folder) => (
              <button
                key={folder.id}
                type="button"
                onClick={() => setSelectedFolder(folder.id)}
                className={`w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-xs font-medium ${
                  selectedFolder === folder.id
                    ? "bg-[var(--bg-selected)] text-[var(--nav-active-ink)]"
                    : "hover:bg-[var(--bg-hover)] text-[var(--ink-primary)]"
                }`}
              >
                <Folder
                  className="w-4 h-4 shrink-0"
                  style={{
                    color: folder.folder_color || "#5f6368",
                    fill: folder.folder_color || "#5f6368",
                  }}
                />
                <span className="truncate">{folder.name}</span>
              </button>
            ))}
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-4 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onMove(selectedFolder);
                onClose();
              } finally {
                setBusy(false);
              }
            }}
            className="rounded-full bg-[var(--accent)] px-5 py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {busy ? "Moving…" : "Move here"}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

export function ShareModal({
  item,
  onClose,
  onUpdated,
}: {
  item: DriveItem | null;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
}) {
  const { item: activeItem, mounted, dataState } = useAnimatedValue(item, 150);
  if (!mounted || !activeItem) return null;
  return (
    <ShareModalBody
      key={activeItem.id}
      open={dataState === "open"}
      item={activeItem}
      onClose={onClose}
      onUpdated={onUpdated}
    />
  );
}

function ShareModalBody({
  open,
  item,
  onClose,
  onUpdated,
}: {
  open: boolean;
  item: DriveItem;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
}) {
  const cached = getCachedItemDetails(item.id);
  const [permissions, setPermissions] = useState<ItemPermission[]>(cached?.permissions ?? []);
  const [shareLinks, setShareLinks] = useState<ShareLinkInfo[]>(cached?.shareLinks ?? []);
  const [loading, setLoading] = useState(!cached);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareRole>("viewer");
  const [linkRole, setLinkRole] = useState<ShareRole>("viewer");
  const [linkPassword, setLinkPassword] = useState("");
  const [expiresHours, setExpiresHours] = useState<string>("");
  const [maxDownloads, setMaxDownloads] = useState<string>("");
  const [allowDownload, setAllowDownload] = useState(true);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [qrToken, setQrToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/drive/items/${item.id}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        setCachedItemDetails(item.id, data);
        setPermissions(data.permissions ?? []);
        setShareLinks(data.shareLinks ?? []);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load shares.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item.id]);

  async function addCollaborator(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setError(null);
    const res = await fetch(`/api/drive/items/${item.id}/permissions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim(), role }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Failed to share.");
      return;
    }
    invalidateDriveCaches(item.id);
    setEmail("");
    setPermissions((prev) => {
      const others = prev.filter((p) => p.id !== json.permission.id);
      return [...others, json.permission];
    });
    await onUpdated();
  }

  async function removeCollaborator(permissionId: string) {
    await fetch(
      `/api/drive/items/${item.id}/permissions?permissionId=${encodeURIComponent(permissionId)}`,
      { method: "DELETE" }
    );
    setPermissions((prev) => prev.filter((p) => p.id !== permissionId));
    await onUpdated();
  }

  async function createPublicLink() {
    setError(null);
    const expiresAt =
      expiresHours && Number(expiresHours) > 0
        ? new Date(Date.now() + Number(expiresHours) * 3600 * 1000).toISOString()
        : null;

    const res = await fetch(`/api/drive/items/${item.id}/shares`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accessRole: linkRole,
        allowDownload,
        password: linkPassword.trim() || null,
        expiresAt,
        maxDownloads: maxDownloads ? Number(maxDownloads) : null,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Failed to create link.");
      return;
    }
    setShareLinks((prev) => [json.shareLink, ...prev]);
    setLinkPassword("");
    setMaxDownloads("");
    await onUpdated();
  }

  async function revokeLink(shareId: string) {
    await fetch(`/api/drive/shares/${shareId}`, { method: "DELETE" });
    setShareLinks((prev) => prev.filter((s) => s.id !== shareId));
    await onUpdated();
  }

  function copyUrl(token: string) {
    const full = `${window.location.origin}/s/${token}`;
    navigator.clipboard.writeText(full);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 1800);
  }

  return (
    <ModalFrame open={open} title={`Share "${item.name}"`} onClose={onClose} maxWidth="max-w-lg">
      <div className="space-y-5 text-xs">
        {error && (
          <div className="rounded-lg bg-[var(--crit-bg)] text-[var(--crit)] px-3 py-2">
            {error}
          </div>
        )}

        <form onSubmit={addCollaborator} className="space-y-2">
          <div className="font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
            <UserPlus className="w-4 h-4 text-[var(--accent)]" />
            <span>Add people</span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter email address (e.g. teammate@domain.com)"
              className="flex-1 min-w-0 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--accent)]"
            />
            <div className="flex gap-2">
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as ShareRole)}
                className="flex-1 sm:flex-initial rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs text-[var(--ink-primary)]"
              >
                <option value="viewer">Viewer</option>
                <option value="commenter">Commenter</option>
                <option value="editor">Editor</option>
              </select>
              <button
                type="submit"
                className="rounded-lg bg-[var(--accent)] px-4 py-2 font-medium text-white hover:bg-[var(--accent-hover)] shrink-0"
              >
                Send
              </button>
            </div>
          </div>
        </form>

        <div className="space-y-1.5">
          <div className="font-semibold text-[var(--ink-secondary)]">People with access</div>
          <div className="rounded-xl border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] max-h-36 overflow-y-auto">
            <div className="px-3 py-2 flex items-center justify-between">
              <div>
                <div className="font-medium text-[var(--ink-primary)]">{item.owner_name}</div>
                <div className="text-[11px] text-[var(--ink-muted)]">{item.owner_email}</div>
              </div>
              <span className="text-[11px] font-medium text-[var(--ink-muted)]">Owner</span>
            </div>
            {loading ? (
              <div className="px-3 py-2 text-[var(--ink-muted)]">Loading collaborators…</div>
            ) : (
              permissions.map((perm) => (
                <div key={perm.id} className="px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium truncate text-[var(--ink-primary)]">
                      {perm.grantee_email}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] capitalize text-[var(--ink-secondary)]">
                      {perm.role}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeCollaborator(perm.id)}
                      className="text-[var(--ink-muted)] hover:text-[var(--crit)]"
                      title="Remove access"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-[var(--border-hairline)]">
          <div className="font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
            <Globe className="w-4 h-4 text-[var(--accent)]" />
            <span>General access links</span>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <select
                value={linkRole}
                onChange={(e) => setLinkRole(e.target.value as ShareRole)}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1.5"
              >
                <option value="viewer">Anyone: Viewer</option>
                <option value="commenter">Anyone: Commenter</option>
                <option value="editor">Anyone: Editor</option>
              </select>
              <select
                value={expiresHours}
                onChange={(e) => setExpiresHours(e.target.value)}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-1.5"
              >
                <option value="">Never expires</option>
                <option value="1">Expires in 1h</option>
                <option value="24">Expires in 24h</option>
                <option value="168">Expires in 7d</option>
              </select>
              <input
                type="password"
                value={linkPassword}
                onChange={(e) => setLinkPassword(e.target.value)}
                placeholder="Optional password"
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5"
              />
              <input
                type="number"
                min={1}
                value={maxDownloads}
                onChange={(e) => setMaxDownloads(e.target.value)}
                placeholder="Max downloads"
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--ink-secondary)]">
                <input
                  type="checkbox"
                  checked={allowDownload}
                  onChange={(e) => setAllowDownload(e.target.checked)}
                />
                <span>Allow viewers to download / print</span>
              </label>
              <button
                type="button"
                onClick={createPublicLink}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-1.5 font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Create link</span>
              </button>
            </div>
          </div>

          {shareLinks.length > 0 && (
            <div className="space-y-2 max-h-44 overflow-y-auto">
              {shareLinks.map((link) => (
                <div
                  key={link.id}
                  className="rounded-xl border border-[var(--border-hairline)] p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-1.5">
                      {link.has_password ? (
                        <Lock className="w-3.5 h-3.5 text-[var(--warn)] shrink-0" />
                      ) : (
                        <Globe className="w-3.5 h-3.5 text-[var(--ok)] shrink-0" />
                      )}
                      <span className="font-mono text-[11px] truncate text-[var(--ink-primary)]">
                        /s/{link.token}
                      </span>
                      <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] capitalize">
                        {link.access_role}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => copyUrl(link.token)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2 py-1 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                      >
                        {copiedToken === link.token ? (
                          <Check className="w-3 h-3 text-[var(--ok)]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedToken === link.token ? "Copied" : "Copy"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setQrToken((prev) => (prev === link.token ? null : link.token))}
                        title="Show QR Code"
                        className="p-1.5 rounded-lg border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)]"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => revokeLink(link.id)}
                        title="Revoke link"
                        className="p-1.5 rounded-lg text-[var(--crit)] hover:bg-[var(--crit-bg)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 text-[10.5px] text-[var(--ink-muted)]">
                    <span>Downloads: {link.download_count}{link.max_downloads ? `/${link.max_downloads}` : ""}</span>
                    <span>{link.expires_at ? `Expires ${new Date(link.expires_at).toLocaleDateString()}` : "No expiry"}</span>
                    <span>{link.allow_download ? "Downloads allowed" : "View-only"}</span>
                  </div>
                  {qrToken === link.token && (
                    <div className="pt-2 flex justify-center bg-white rounded-lg p-3">
                      <QRCodeSVG
                        value={`${typeof window !== "undefined" ? window.location.origin : "https://vaultshard.vercel.app"}/s/${link.token}`}
                        size={132}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </ModalFrame>
  );
}
