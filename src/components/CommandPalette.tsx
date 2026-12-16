"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Clock,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  HardDrive,
  Home,
  LayoutGrid,
  Moon,
  Search,
  Star,
  Sun,
  Trash2,
  Users,
} from "lucide-react";
import type { DriveItem, DriveView } from "@/lib/types";
import { ItemIcon } from "./ItemIcon";

interface CommandPaletteProps {
  open: boolean;
  items: DriveItem[];
  darkMode: boolean;
  onClose: () => void;
  onSelectItem: (item: DriveItem) => void;
  onNavigateView: (view: DriveView) => void;
  onCreateAction: (kind: "folder" | "doc" | "sheet" | "code") => void;
  onToggleTheme: () => void;
  onToggleLayout: () => void;
}

export function CommandPalette(props: CommandPaletteProps) {
  if (!props.open) return null;
  return <CommandPaletteDialog {...props} />;
}

function CommandPaletteDialog({
  items,
  darkMode,
  onClose,
  onSelectItem,
  onNavigateView,
  onCreateAction,
  onToggleTheme,
  onToggleLayout,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const actions = useMemo(
    () => [
      {
        id: "new-folder",
        label: "Create New Folder",
        hint: "New",
        icon: <FolderPlus className="w-4 h-4 text-[var(--ink-secondary)]" />,
        run: () => onCreateAction("folder"),
      },
      {
        id: "new-doc",
        label: "Create New VaultDoc (Cloud Document)",
        hint: "Docs",
        icon: <FileText className="w-4 h-4 text-[#1a73e8]" />,
        run: () => onCreateAction("doc"),
      },
      {
        id: "new-sheet",
        label: "Create New VaultSheet (Spreadsheet)",
        hint: "Sheets",
        icon: <FileSpreadsheet className="w-4 h-4 text-[#188038]" />,
        run: () => onCreateAction("sheet"),
      },
      {
        id: "new-code",
        label: "Create New Code / Markdown Note",
        hint: "Code",
        icon: <FileCode2 className="w-4 h-4 text-[#8e24aa]" />,
        run: () => onCreateAction("code"),
      },
      {
        id: "nav-home",
        label: "Go to Home",
        hint: "View",
        icon: <Home className="w-4 h-4" />,
        run: () => onNavigateView("home"),
      },
      {
        id: "nav-drive",
        label: "Go to My Drive",
        hint: "View",
        icon: <HardDrive className="w-4 h-4" />,
        run: () => onNavigateView("my-drive"),
      },
      {
        id: "nav-shared",
        label: "Go to Shared with me",
        hint: "View",
        icon: <Users className="w-4 h-4" />,
        run: () => onNavigateView("shared"),
      },
      {
        id: "nav-recent",
        label: "Go to Recent",
        hint: "View",
        icon: <Clock className="w-4 h-4" />,
        run: () => onNavigateView("recent"),
      },
      {
        id: "nav-starred",
        label: "Go to Starred",
        hint: "View",
        icon: <Star className="w-4 h-4" />,
        run: () => onNavigateView("starred"),
      },
      {
        id: "nav-trash",
        label: "Go to Trash",
        hint: "View",
        icon: <Trash2 className="w-4 h-4" />,
        run: () => onNavigateView("trash"),
      },
      {
        id: "toggle-layout",
        label: "Toggle Grid / List Layout",
        hint: "Layout",
        icon: <LayoutGrid className="w-4 h-4" />,
        run: onToggleLayout,
      },
      {
        id: "toggle-theme",
        label: darkMode ? "Switch to Daylight Mode" : "Switch to Obsidian Dark Mode",
        hint: "Theme",
        icon: darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />,
        run: onToggleTheme,
      },
    ],
    [darkMode, onCreateAction, onNavigateView, onToggleLayout, onToggleTheme]
  );

  const q = query.trim().toLowerCase();
  const matchedActions = actions.filter(
    (a) => !q || a.label.toLowerCase().includes(q)
  );
  const matchedItems = items
    .filter((it) => !q || it.name.toLowerCase().includes(q))
    .slice(0, 8);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-start justify-center pt-[12vh] px-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[var(--shadow-float)] overflow-hidden"
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border-hairline)]">
          <Search className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command or search files & folders…"
            className="flex-1 bg-transparent text-sm text-[var(--ink-primary)] outline-none"
          />
          <kbd className="rounded border border-[var(--border-hairline)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--ink-muted)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-3">
          {matchedItems.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Files &amp; Folders
              </div>
              {matchedItems.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => {
                    onSelectItem(it);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left text-[13px] hover:bg-[var(--bg-hover)]"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ItemIcon item={it} size="sm" />
                    <span className="truncate font-medium text-[var(--ink-primary)]">
                      {it.name}
                    </span>
                  </span>
                  <span className="text-[11px] text-[var(--ink-muted)] shrink-0">
                    {it.item_type === "folder" ? "Folder" : it.extension.toUpperCase() || "File"}
                  </span>
                </button>
              ))}
            </div>
          )}

          {matchedActions.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Quick Commands
              </div>
              {matchedActions.map((act) => (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => {
                    act.run();
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left text-[13px] hover:bg-[var(--bg-hover)]"
                >
                  <span className="flex items-center gap-2.5">
                    {act.icon}
                    <span className="text-[var(--ink-primary)]">{act.label}</span>
                  </span>
                  <span className="text-[11px] text-[var(--ink-muted)]">{act.hint}</span>
                </button>
              ))}
            </div>
          )}

          {matchedActions.length === 0 && matchedItems.length === 0 && (
            <div className="py-8 text-center text-xs text-[var(--ink-muted)]">
              No matching files or commands found.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
