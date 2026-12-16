"use client";

import React, { useState } from "react";
import {
  ArrowDownAZ,
  ArrowUpZA,
  Columns,
  Download,
  History,
  Plus,
  Rows,
  Save,
  Trash2,
} from "lucide-react";
import {
  colIndexToLetter,
  evaluateSheetCell,
  parseCsvToSheetRows,
  sheetRowsToCsv,
} from "@/lib/sheet-engine";
import type { VaultSheetPayload, VaultSheetTab } from "@/lib/types";

interface VaultSheetEditorProps {
  filename: string;
  initialRaw: string;
  readOnly: boolean;
  isCsv?: boolean;
  onSave: (payloadText: string, plainText: string, createNewVersion: boolean) => Promise<void>;
}

function parseSheet(raw: string, filename: string, isCsv?: boolean): VaultSheetPayload {
  if (isCsv || filename.toLowerCase().endsWith(".csv")) {
    const { columns, rows } = parseCsvToSheetRows(raw);
    return {
      title: filename,
      activeTab: 0,
      updatedAt: new Date().toISOString(),
      tabs: [{ name: "CSV Data", columns, rows }],
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<VaultSheetPayload>;
    if (Array.isArray(parsed.tabs) && parsed.tabs.length > 0) {
      return {
        title: parsed.title || filename.replace(/\.vsheet$/i, ""),
        activeTab: parsed.activeTab ?? 0,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        tabs: parsed.tabs,
      };
    }
  } catch {
    // Fallback
  }
  return {
    title: filename.replace(/\.vsheet$/i, ""),
    activeTab: 0,
    updatedAt: new Date().toISOString(),
    tabs: [
      {
        name: "Sheet 1",
        columns: ["A", "B", "C", "D", "E"],
        rows: Array.from({ length: 8 }, () => ["", "", "", "", ""]),
      },
    ],
  };
}

export function VaultSheetEditor({
  filename,
  initialRaw,
  readOnly,
  isCsv,
  onSave,
}: VaultSheetEditorProps) {
  const [sheet, setSheet] = useState<VaultSheetPayload>(() =>
    parseSheet(initialRaw, filename, isCsv)
  );
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number }>({
    row: 0,
    col: 0,
  });
  const [editingCell, setEditingCell] = useState<{ row: number; col: number } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const activeTab: VaultSheetTab = sheet.tabs[sheet.activeTab] || sheet.tabs[0];
  const rawFormulaValue = activeTab.rows[selectedCell.row]?.[selectedCell.col] ?? "";
  const activeCellRef = `${colIndexToLetter(selectedCell.col)}${selectedCell.row + 1}`;

  function updateTab(updater: (tab: VaultSheetTab) => VaultSheetTab) {
    setSheet((prev) => {
      const tabs = prev.tabs.map((t, idx) =>
        idx === prev.activeTab ? updater(t) : t
      );
      return { ...prev, tabs, updatedAt: new Date().toISOString() };
    });
    setDirty(true);
  }

  function setCellValue(row: number, col: number, value: string) {
    if (readOnly) return;
    updateTab((tab) => {
      const nextRows = tab.rows.map((r, rIdx) => {
        if (rIdx !== row) return r;
        const copy = [...r];
        copy[col] = value;
        return copy;
      });
      return { ...tab, rows: nextRows };
    });
  }

  function addRow() {
    updateTab((tab) => ({
      ...tab,
      rows: [...tab.rows, Array(tab.columns.length).fill("")],
    }));
  }

  function addColumn() {
    updateTab((tab) => {
      const nextLetter = colIndexToLetter(tab.columns.length);
      return {
        ...tab,
        columns: [...tab.columns, nextLetter],
        rows: tab.rows.map((r) => [...r, ""]),
      };
    });
  }

  function removeSelectedRow() {
    if (activeTab.rows.length <= 1) return;
    updateTab((tab) => ({
      ...tab,
      rows: tab.rows.filter((_, idx) => idx !== selectedCell.row),
    }));
    setSelectedCell((c) => ({ ...c, row: Math.max(0, c.row - 1) }));
  }

  function sortBySelectedColumn(dir: "asc" | "desc") {
    updateTab((tab) => {
      const header = tab.rows[0];
      const body = [...tab.rows.slice(1)];
      body.sort((a, b) => {
        const av = a[selectedCell.col] ?? "";
        const bv = b[selectedCell.col] ?? "";
        const an = Number(av);
        const bn = Number(bv);
        const cmp =
          !Number.isNaN(an) && !Number.isNaN(bn) && av !== "" && bv !== ""
            ? an - bn
            : av.localeCompare(bv);
        return dir === "asc" ? cmp : -cmp;
      });
      return { ...tab, rows: header ? [header, ...body] : body };
    });
  }

  function addSheetTab() {
    setSheet((prev) => ({
      ...prev,
      activeTab: prev.tabs.length,
      tabs: [
        ...prev.tabs,
        {
          name: `Sheet ${prev.tabs.length + 1}`,
          columns: ["A", "B", "C", "D", "E"],
          rows: Array.from({ length: 6 }, () => ["", "", "", "", ""]),
        },
      ],
    }));
    setDirty(true);
  }

  function exportCsv() {
    const evaluatedRows = activeTab.rows.map((r, rIdx) =>
      r.map((_, cIdx) => evaluateSheetCell(activeTab.rows, rIdx, cIdx))
    );
    const csv = sheetRowsToCsv(evaluatedRows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filename.replace(/\.(vsheet|csv)$/i, "")}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function saveSheet(createNewVersion: boolean) {
    if (readOnly) return;
    setSaving(true);
    try {
      const plainText = sheet.tabs
        .map((t) => `${t.name} ${t.rows.flat().join(" ")}`)
        .join(" ");
      const out = isCsv
        ? sheetRowsToCsv(activeTab.rows)
        : JSON.stringify(sheet, null, 2);
      await onSave(out, plainText, createNewVersion);
      setDirty(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col h-full bg-[var(--bg-surface)] rounded-xl overflow-hidden border border-[var(--border-hairline)]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {!readOnly && (
            <>
              <button
                type="button"
                onClick={addRow}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 font-medium hover:bg-[var(--bg-hover)]"
              >
                <Rows className="w-3.5 h-3.5 text-[#188038]" />
                <span>+ Row</span>
              </button>
              <button
                type="button"
                onClick={addColumn}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 font-medium hover:bg-[var(--bg-hover)]"
              >
                <Columns className="w-3.5 h-3.5 text-[#188038]" />
                <span>+ Col</span>
              </button>
              <button
                type="button"
                onClick={removeSelectedRow}
                title="Delete selected row"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2 py-1.5 text-[var(--ink-secondary)] hover:bg-[var(--crit-bg)] hover:text-[var(--crit)]"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => sortBySelectedColumn("asc")}
                title="Sort column A-Z"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2 py-1.5 hover:bg-[var(--bg-hover)]"
              >
                <ArrowDownAZ className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => sortBySelectedColumn("desc")}
                title="Sort column Z-A"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2 py-1.5 hover:bg-[var(--bg-hover)]"
              >
                <ArrowUpZA className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <span className="hidden md:inline text-[11px] text-[var(--ink-muted)] ml-1">
            Formulas: <code>=SUM(E2:E5)</code>, <code>=AVERAGE()</code>, <code>=MAX()</code>, <code>=C2*D2</code>
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 font-medium hover:bg-[var(--bg-hover)]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          {!readOnly && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveSheet(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 font-medium hover:bg-[var(--bg-hover)] disabled:opacity-50"
              >
                <History className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Snapshot</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveSheet(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#188038] px-3 py-1.5 font-medium text-white hover:bg-[#137333] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? "Saving…" : dirty ? "Save*" : "Save"}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Formula Bar */}
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs">
        <span className="font-mono font-semibold text-[var(--ink-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded px-2 py-1 min-w-[46px] text-center">
          {activeCellRef}
        </span>
        <span className="font-mono italic font-bold text-[var(--ink-muted)] px-1">fx</span>
        <input
          type="text"
          readOnly={readOnly}
          value={rawFormulaValue}
          onChange={(e) => setCellValue(selectedCell.row, selectedCell.col, e.target.value)}
          placeholder="Enter value or formula (e.g. =SUM(B2:B5))"
          className="flex-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-xs text-[var(--ink-primary)] outline-none focus:border-[var(--accent)]"
        />
      </div>

      {/* Grid Table */}
      <div className="flex-1 overflow-auto">
        <table className="border-collapse text-xs min-w-full">
          <thead className="sticky top-0 z-10 bg-[var(--bg-subtle)]">
            <tr>
              <th className="w-10 min-w-[40px] border border-[var(--border-hairline)] py-1.5 text-center font-mono text-[11px] text-[var(--ink-muted)]" />
              {activeTab.columns.map((col, cIdx) => (
                <th
                  key={col}
                  className={`min-w-[125px] border border-[var(--border-hairline)] py-1.5 px-2 text-center font-semibold ${
                    selectedCell.col === cIdx
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "text-[var(--ink-secondary)]"
                  }`}
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {activeTab.rows.map((row, rIdx) => (
              <tr key={rIdx}>
                <td
                  className={`border border-[var(--border-hairline)] text-center font-mono text-[11px] select-none ${
                    selectedCell.row === rIdx
                      ? "bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
                      : "bg-[var(--bg-subtle)] text-[var(--ink-muted)]"
                  }`}
                >
                  {rIdx + 1}
                </td>
                {activeTab.columns.map((_, cIdx) => {
                  const isSelected =
                    selectedCell.row === rIdx && selectedCell.col === cIdx;
                  const isEditing =
                    !readOnly &&
                    editingCell?.row === rIdx &&
                    editingCell?.col === cIdx;
                  const raw = row[cIdx] ?? "";
                  const evaluated = evaluateSheetCell(activeTab.rows, rIdx, cIdx);
                  const isHeaderRow = rIdx === 0;
                  const isNumeric =
                    evaluated !== "" && !Number.isNaN(Number(evaluated.replace(/[$,]/g, "")));

                  return (
                    <td
                      key={cIdx}
                      onClick={() => {
                        setSelectedCell({ row: rIdx, col: cIdx });
                        if (editingCell && (editingCell.row !== rIdx || editingCell.col !== cIdx)) {
                          setEditingCell(null);
                        }
                      }}
                      onDoubleClick={() => {
                        if (!readOnly) setEditingCell({ row: rIdx, col: cIdx });
                      }}
                      className={`border border-[var(--border-hairline)] p-0 relative ${
                        isSelected
                          ? "ring-2 ring-inset ring-[#188038] bg-[var(--bg-surface)]"
                          : isHeaderRow
                            ? "bg-[var(--bg-subtle)]/70 font-semibold"
                            : "bg-[var(--bg-surface)]"
                      }`}
                    >
                      {isEditing ? (
                        <input
                          autoFocus
                          value={raw}
                          onChange={(e) => setCellValue(rIdx, cIdx, e.target.value)}
                          onBlur={() => setEditingCell(null)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              setEditingCell(null);
                              setSelectedCell({
                                row: Math.min(activeTab.rows.length - 1, rIdx + 1),
                                col: cIdx,
                              });
                            } else if (e.key === "Escape") {
                              setEditingCell(null);
                            }
                          }}
                          className="w-full h-full px-2 py-1.5 bg-[var(--bg-surface)] text-[var(--ink-primary)] outline-none font-mono text-xs"
                        />
                      ) : (
                        <div
                          className={`px-2 py-1.5 min-h-[28px] truncate ${
                            isNumeric ? "text-right font-mono" : "text-left"
                          } ${raw.startsWith("=") ? "text-[var(--ink-primary)] font-medium" : ""}`}
                        >
                          {evaluated}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Sheet Tabs Bar */}
      {!isCsv && (
        <div className="flex items-center gap-1 px-3 py-1.5 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs overflow-x-auto">
          {!readOnly && (
            <button
              type="button"
              onClick={addSheetTab}
              title="Add sheet tab"
              className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--ink-secondary)]"
            >
              <Plus className="w-4 h-4" />
            </button>
          )}
          {sheet.tabs.map((tab, idx) => (
            <button
              key={tab.name + idx}
              type="button"
              onClick={() => {
                setSheet((prev) => ({ ...prev, activeTab: idx }));
                setSelectedCell({ row: 0, col: 0 });
              }}
              className={`px-3 py-1 rounded-md font-medium whitespace-nowrap ${
                idx === sheet.activeTab
                  ? "bg-[var(--bg-surface)] text-[#188038] border border-[var(--border-hairline)] shadow-xs"
                  : "text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
              }`}
            >
              {tab.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
