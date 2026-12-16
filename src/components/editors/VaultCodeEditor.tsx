"use client";

import React, { useMemo, useState } from "react";
import { Check, Copy, Eye, History, Save, Search } from "lucide-react";

interface VaultCodeEditorProps {
  filename: string;
  extension: string;
  initialRaw: string;
  readOnly: boolean;
  onSave: (content: string, plainText: string, createNewVersion: boolean) => Promise<void>;
}

export function VaultCodeEditor({
  filename,
  extension,
  initialRaw,
  readOnly,
  onSave,
}: VaultCodeEditorProps) {
  const [content, setContent] = useState(initialRaw);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [findText, setFindText] = useState("");
  const isMarkdown = ["md", "markdown"].includes(extension.toLowerCase()) || filename.endsWith(".md");
  const [showPreview, setShowPreview] = useState(isMarkdown);

  const lines = useMemo(() => content.split("\n"), [content]);
  const matchCount = useMemo(() => {
    if (!findText.trim()) return 0;
    const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return (content.match(new RegExp(escaped, "gi")) || []).length;
  }, [content, findText]);

  async function handleSave(createNewVersion: boolean) {
    if (readOnly) return;
    setSaving(true);
    try {
      await onSave(content, content, createNewVersion);
      setDirty(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="flex flex-col h-full bg-[var(--bg-surface)] rounded-xl overflow-hidden border border-[var(--border-hairline)]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-2 py-1 font-mono text-[11px] font-semibold uppercase text-[var(--ink-secondary)]">
            {extension || "txt"}
          </span>
          <span className="text-[var(--ink-muted)] font-mono">
            {lines.length} lines · {content.length} chars
          </span>
          <div className="relative hidden sm:flex items-center">
            <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-2" />
            <input
              type="text"
              value={findText}
              onChange={(e) => setFindText(e.target.value)}
              placeholder="Find in file…"
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] pl-7 pr-2 py-1 text-xs outline-none focus:border-[var(--accent)] w-36"
            />
            {findText && (
              <span className="ml-1.5 font-mono text-[11px] text-[var(--ink-muted)]">
                {matchCount} hits
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isMarkdown && (
            <button
              type="button"
              onClick={() => setShowPreview((p) => !p)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium ${
                showPreview
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--border-hairline)] text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Preview</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 font-medium hover:bg-[var(--bg-hover)]"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[var(--ok)]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
          {!readOnly && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 font-medium hover:bg-[var(--bg-hover)] disabled:opacity-50"
              >
                <History className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Snapshot</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? "Saving…" : dirty ? "Save*" : "Save"}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Split Code + Optional Markdown Preview */}
      <div className={`flex-1 min-h-0 grid ${showPreview ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"}`}>
        <div className="flex min-h-0 overflow-auto bg-[var(--bg-shell)] border-r border-[var(--border-hairline)]">
          <div
            aria-hidden="true"
            className="py-4 px-3 text-right font-mono text-[12px] leading-[1.6] text-[var(--ink-muted)] select-none border-r border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
          >
            {lines.map((_, idx) => (
              <div key={idx}>{idx + 1}</div>
            ))}
          </div>
          <textarea
            value={content}
            readOnly={readOnly}
            spellCheck={false}
            onChange={(e) => {
              setContent(e.target.value);
              setDirty(true);
            }}
            className="flex-1 min-h-[220px] sm:min-h-[400px] p-4 font-mono text-[12.5px] leading-[1.6] bg-transparent text-[var(--ink-primary)] resize-none outline-none"
          />
        </div>

        {showPreview && (
          <div className="overflow-y-auto p-6 bg-[var(--bg-surface)] vdoc-prose text-sm">
            <MarkdownRenderer text={content} />
          </div>
        )}
      </div>
    </div>
  );
}

function MarkdownRenderer({ text }: { text: string }) {
  const blocks = text.split("\n");
  return (
    <div className="space-y-1.5">
      {blocks.map((line, i) => {
        if (line.startsWith("# ")) return <h1 key={i}>{line.slice(2)}</h1>;
        if (line.startsWith("## ")) return <h2 key={i}>{line.slice(3)}</h2>;
        if (line.startsWith("### ")) return <h3 key={i}>{line.slice(4)}</h3>;
        if (line.startsWith("- [x] ")) {
          return (
            <div key={i} className="flex items-center gap-2 text-[var(--ok)]">
              <input type="checkbox" checked readOnly />
              <span className="line-through opacity-80">{line.slice(6)}</span>
            </div>
          );
        }
        if (line.startsWith("- [ ] ")) {
          return (
            <div key={i} className="flex items-center gap-2">
              <input type="checkbox" readOnly />
              <span>{line.slice(6)}</span>
            </div>
          );
        }
        if (line.startsWith("- ")) {
          return (
            <li key={i} className="ml-5 list-disc">
              {line.slice(2)}
            </li>
          );
        }
        if (!line.trim()) return <div key={i} className="h-2" />;
        return <p key={i}>{line}</p>;
      })}
    </div>
  );
}
