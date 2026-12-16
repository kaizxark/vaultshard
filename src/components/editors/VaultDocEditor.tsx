"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Bold,
  Code,
  Download,
  Heading1,
  Heading2,
  History,
  Italic,
  List,
  ListOrdered,
  Printer,
  Quote,
  Redo2,
  RemoveFormatting,
  Save,
  Strikethrough,
  Table,
  Underline,
  Undo2,
} from "lucide-react";
import type { VaultDocPayload } from "@/lib/types";

interface VaultDocEditorProps {
  filename: string;
  initialRaw: string;
  readOnly: boolean;
  onSave: (payloadJson: string, plainText: string, createNewVersion: boolean) => Promise<void>;
}

function parseDocPayload(raw: string, filename: string): VaultDocPayload {
  try {
    const parsed = JSON.parse(raw) as Partial<VaultDocPayload>;
    if (typeof parsed.html === "string") {
      return {
        title: parsed.title || filename.replace(/\.vdoc$/i, ""),
        html: parsed.html,
        plainText: parsed.plainText || "",
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        wordCount: parsed.wordCount || 0,
      };
    }
  } catch {
    // Fallback if plain text/HTML
  }
  return {
    title: filename.replace(/\.vdoc$/i, ""),
    html: raw ? `<p>${raw.replace(/\n/g, "</p><p>")}</p>` : "<p></p>",
    plainText: raw || "",
    updatedAt: new Date().toISOString(),
    wordCount: raw ? raw.trim().split(/\s+/).filter(Boolean).length : 0,
  };
}

function htmlToPlain(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

export function VaultDocEditor({
  filename,
  initialRaw,
  readOnly,
  onSave,
}: VaultDocEditorProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const initialDoc = parseDocPayload(initialRaw, filename);
  const initialPlain = htmlToPlain(initialDoc.html) || initialDoc.plainText;
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stats, setStats] = useState({
    words: initialPlain ? initialPlain.split(/\s+/).filter(Boolean).length : 0,
    chars: initialPlain.length,
  });
  const [lastSaved, setLastSaved] = useState<string | null>(null);

  useEffect(() => {
    const parsed = parseDocPayload(initialRaw, filename);
    if (editorRef.current) {
      editorRef.current.innerHTML = parsed.html;
    }
  }, [initialRaw, filename]);

  function exec(cmd: string, value?: string) {
    if (readOnly) return;
    editorRef.current?.focus();
    document.execCommand(cmd, false, value);
    handleInput();
  }

  function insertTable() {
    if (readOnly) return;
    const html =
      `<table><thead><tr><th>Column 1</th><th>Column 2</th><th>Column 3</th></tr></thead>` +
      `<tbody><tr><td>Data</td><td>Data</td><td>Data</td></tr><tr><td>Data</td><td>Data</td><td>Data</td></tr></tbody></table><p></p>`;
    exec("insertHTML", html);
  }

  function handleInput() {
    const text = editorRef.current?.innerText || "";
    setStats({
      words: text.trim() ? text.trim().split(/\s+/).length : 0,
      chars: text.length,
    });
    setDirty(true);
  }

  async function saveDoc(createNewVersion: boolean) {
    if (readOnly || !editorRef.current) return;
    setSaving(true);
    try {
      const html = editorRef.current.innerHTML;
      const plainText = (editorRef.current.innerText || "").trim();
      const wordCount = plainText ? plainText.split(/\s+/).length : 0;
      const payload: VaultDocPayload = {
        title: filename.replace(/\.vdoc$/i, ""),
        html,
        plainText,
        updatedAt: new Date().toISOString(),
        wordCount,
      };
      await onSave(JSON.stringify(payload, null, 2), plainText, createNewVersion);
      setDirty(false);
      setLastSaved(new Date().toLocaleTimeString());
    } finally {
      setSaving(false);
    }
  }

  function exportHtml() {
    const html = editorRef.current?.innerHTML || "";
    const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${filename}</title><style>body{font-family:system-ui,sans-serif;max-width:760px;margin:40px auto;line-height:1.6;padding:0 20px;}table{border-collapse:collapse;width:100%;}th,td{border:1px solid #ddd;padding:8px;}</style></head><body>${html}</body></html>`;
    const blob = new Blob([doc], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filename.replace(/\.vdoc$/i, "")}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  return (
    <div className="flex flex-col h-full bg-[var(--bg-shell)] rounded-xl overflow-hidden border border-[var(--border-hairline)]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)]">
        <div className="flex flex-wrap items-center gap-0.5">
          {!readOnly && (
            <>
              <ToolBtn title="Undo" onClick={() => exec("undo")}>
                <Undo2 className="w-4 h-4" />
              </ToolBtn>
              <ToolBtn title="Redo" onClick={() => exec("redo")}>
                <Redo2 className="w-4 h-4" />
              </ToolBtn>
              <Divider />
              <ToolBtn title="Heading 1" onClick={() => exec("formatBlock", "H1")}>
                <Heading1 className="w-4 h-4" />
              </ToolBtn>
              <ToolBtn title="Heading 2" onClick={() => exec("formatBlock", "H2")}>
                <Heading2 className="w-4 h-4" />
              </ToolBtn>
              <ToolBtn title="Normal paragraph" onClick={() => exec("formatBlock", "P")}>
                <span className="text-xs font-semibold px-1">P</span>
              </ToolBtn>
              <Divider />
              <ToolBtn title="Bold" onClick={() => exec("bold")}>
                <Bold className="w-4 h-4" />
              </ToolBtn>
              <ToolBtn title="Italic" onClick={() => exec("italic")}>
                <Italic className="w-4 h-4" />
              </ToolBtn>
              <ToolBtn title="Underline" onClick={() => exec("underline")}>
                <Underline className="w-4 h-4" />
              </ToolBtn>
              <ToolBtn title="Strikethrough" onClick={() => exec("strikeThrough")}>
                <Strikethrough className="w-4 h-4" />
              </ToolBtn>
              <Divider />
              <ToolBtn title="Bullet list" onClick={() => exec("insertUnorderedList")}>
                <List className="w-4 h-4" />
              </ToolBtn>
              <ToolBtn title="Numbered list" onClick={() => exec("insertOrderedList")}>
                <ListOrdered className="w-4 h-4" />
              </ToolBtn>
              <ToolBtn title="Quote" onClick={() => exec("formatBlock", "BLOCKQUOTE")}>
                <Quote className="w-4 h-4" />
              </ToolBtn>
              <ToolBtn title="Code block" onClick={() => exec("formatBlock", "PRE")}>
                <Code className="w-4 h-4" />
              </ToolBtn>
              <ToolBtn title="Insert 3x3 Table" onClick={insertTable}>
                <Table className="w-4 h-4" />
              </ToolBtn>
              <ToolBtn title="Clear formatting" onClick={() => exec("removeFormat")}>
                <RemoveFormatting className="w-4 h-4" />
              </ToolBtn>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 text-xs flex-wrap">
          <span className="text-[11px] text-[var(--ink-muted)] font-mono">
            {stats.words} words · {stats.chars} chars
          </span>
          {lastSaved && !dirty && (
            <span className="text-[var(--ok)] font-medium">Saved {lastSaved}</span>
          )}
          <button
            type="button"
            onClick={exportHtml}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>HTML</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
          {!readOnly && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveDoc(true)}
                title="Save as a new version snapshot"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
              >
                <History className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Snapshot</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveDoc(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? "Saving…" : dirty ? "Save*" : "Save"}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Document Page Canvas */}
      <div className="flex-1 overflow-y-auto p-2.5 sm:p-8 flex justify-center">
        <div
          ref={editorRef}
          contentEditable={!readOnly}
          suppressContentEditableWarning
          onInput={handleInput}
          className="vdoc-prose w-full max-w-[816px] min-h-[420px] sm:min-h-[680px] rounded-lg bg-[var(--bg-surface)] text-[var(--ink-primary)] border border-[var(--border-hairline)] shadow-[var(--shadow-card)] px-4 py-6 sm:px-14 sm:py-10 outline-none text-[14.5px] sm:text-[15px]"
        />
      </div>
    </div>
  );
}

function ToolBtn({
  title,
  onClick,
  children,
}: {
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      onMouseDown={(e) => {
        e.preventDefault();
        onClick();
      }}
      className="p-1.5 rounded-md text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span className="h-5 w-px bg-[var(--border-hairline)] mx-1" />;
}
