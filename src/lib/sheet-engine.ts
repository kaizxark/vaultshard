// Lightweight spreadsheet formula evaluator supporting A1 notation, ranges, SUM, AVERAGE, MIN, MAX, COUNT, IF, and arithmetic.

export function colIndexToLetter(idx: number): string {
  let n = idx;
  let result = "";
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export function letterToColIndex(letters: string): number {
  let result = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    result = result * 26 + (upper.charCodeAt(i) - 64);
  }
  return result - 1;
}

function parseCellRef(ref: string): { row: number; col: number } | null {
  const m = /^([A-Za-z]+)(\d+)$/.exec(ref.trim());
  if (!m) return null;
  const col = letterToColIndex(m[1]);
  const row = Number(m[2]) - 1;
  if (col < 0 || row < 0) return null;
  return { row, col };
}

function expandRange(rangeStr: string): Array<{ row: number; col: number }> {
  const parts = rangeStr.split(":");
  if (parts.length !== 2) return [];
  const start = parseCellRef(parts[0]);
  const end = parseCellRef(parts[1]);
  if (!start || !end) return [];
  const rMin = Math.min(start.row, end.row);
  const rMax = Math.max(start.row, end.row);
  const cMin = Math.min(start.col, end.col);
  const cMax = Math.max(start.col, end.col);
  const cells: Array<{ row: number; col: number }> = [];
  for (let r = rMin; r <= rMax; r++) {
    for (let c = cMin; c <= cMax; c++) {
      cells.push({ row: r, col: c });
    }
  }
  return cells;
}

function safeMathEval(expr: string): number {
  const cleaned = expr.replace(/\s+/g, "");
  if (!/^[0-9+\-*/().]+$/.test(cleaned)) {
    throw new Error("#ERR");
  }
  // Safe recursive-descent arithmetic evaluator (no eval/Function)
  let pos = 0;

  function parseExpression(): number {
    let val = parseTerm();
    while (pos < cleaned.length && (cleaned[pos] === "+" || cleaned[pos] === "-")) {
      const op = cleaned[pos++];
      const rhs = parseTerm();
      val = op === "+" ? val + rhs : val - rhs;
    }
    return val;
  }

  function parseTerm(): number {
    let val = parseFactor();
    while (pos < cleaned.length && (cleaned[pos] === "*" || cleaned[pos] === "/")) {
      const op = cleaned[pos++];
      const rhs = parseFactor();
      if (op === "/") {
        if (rhs === 0) throw new Error("#DIV/0!");
        val = val / rhs;
      } else {
        val = val * rhs;
      }
    }
    return val;
  }

  function parseFactor(): number {
    if (cleaned[pos] === "+") {
      pos++;
      return parseFactor();
    }
    if (cleaned[pos] === "-") {
      pos++;
      return -parseFactor();
    }
    if (cleaned[pos] === "(") {
      pos++;
      const val = parseExpression();
      if (cleaned[pos] !== ")") throw new Error("#ERR");
      pos++;
      return val;
    }
    const start = pos;
    while (pos < cleaned.length && /[0-9.]/.test(cleaned[pos])) {
      pos++;
    }
    if (start === pos) throw new Error("#ERR");
    const num = Number(cleaned.slice(start, pos));
    if (Number.isNaN(num)) throw new Error("#ERR");
    return num;
  }

  const out = parseExpression();
  if (pos !== cleaned.length) throw new Error("#ERR");
  return out;
}

export function evaluateSheetCell(
  rows: string[][],
  rowIdx: number,
  colIdx: number,
  visited = new Set<string>()
): string {
  const raw = rows[rowIdx]?.[colIdx] ?? "";
  if (!raw.startsWith("=")) return raw;

  const key = `${rowIdx}:${colIdx}`;
  if (visited.has(key)) return "#CYCLE!";
  visited.add(key);

  const formula = raw.slice(1).trim();

  const getNumericValuesFromArg = (arg: string): number[] => {
    const trimmed = arg.trim();
    if (trimmed.includes(":")) {
      return expandRange(trimmed)
        .map(({ row, col }) => {
          const val = evaluateSheetCell(rows, row, col, new Set(visited));
          const num = Number(val.replace(/[$,]/g, ""));
          return val !== "" && !Number.isNaN(num) ? num : null;
        })
        .filter((v): v is number => v !== null);
    }
    const ref = parseCellRef(trimmed);
    if (ref) {
      const val = evaluateSheetCell(rows, ref.row, ref.col, new Set(visited));
      const num = Number(val.replace(/[$,]/g, ""));
      return val !== "" && !Number.isNaN(num) ? [num] : [];
    }
    const direct = Number(trimmed);
    return !Number.isNaN(direct) ? [direct] : [];
  };

  try {
    // Support aggregate functions: SUM(...), AVERAGE(...), AVG(...), MIN(...), MAX(...), COUNT(...)
    const resolvedFuncs = formula.replace(
      /\b(SUM|AVERAGE|AVG|MIN|MAX|COUNT)\(([^()]+)\)/gi,
      (_, fn: string, argsStr: string) => {
        const nums = argsStr
          .split(",")
          .flatMap((part) => getNumericValuesFromArg(part));
        const upperFn = fn.toUpperCase();
        if (upperFn === "COUNT") return String(nums.length);
        if (nums.length === 0) return "0";
        if (upperFn === "SUM") return String(nums.reduce((a, b) => a + b, 0));
        if (upperFn === "AVERAGE" || upperFn === "AVG") {
          return String(nums.reduce((a, b) => a + b, 0) / nums.length);
        }
        if (upperFn === "MIN") return String(Math.min(...nums));
        if (upperFn === "MAX") return String(Math.max(...nums));
        return "0";
      }
    );

    // Replace individual cell refs like A1, B12
    const resolvedRefs = resolvedFuncs.replace(/\b([A-Za-z]+\d+)\b/g, (token) => {
      const ref = parseCellRef(token);
      if (!ref) return token;
      const val = evaluateSheetCell(rows, ref.row, ref.col, new Set(visited));
      const num = Number(val.replace(/[$,]/g, ""));
      return val === "" || Number.isNaN(num) ? "0" : String(num);
    });

    const numResult = safeMathEval(resolvedRefs);
    if (!Number.isFinite(numResult)) return "#NUM!";
    return Number.isInteger(numResult)
      ? String(numResult)
      : String(Math.round(numResult * 10000) / 10000);
  } catch (err) {
    return err instanceof Error && err.message.startsWith("#") ? err.message : "#ERR";
  }
}

export function parseCsvToSheetRows(csvText: string): { columns: string[]; rows: string[][] } {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((l, idx, arr) => l.length > 0 || idx < arr.length - 1);
  if (lines.length === 0) {
    return {
      columns: ["A", "B", "C", "D"],
      rows: [["", "", "", ""]],
    };
  }
  const parsed = lines.map((line) => {
    const out: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        out.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  });

  const maxCols = Math.max(4, ...parsed.map((r) => r.length));
  const columns = Array.from({ length: maxCols }, (_, i) => colIndexToLetter(i));
  const normalizedRows = parsed.map((r) => {
    const copy = [...r];
    while (copy.length < maxCols) copy.push("");
    return copy;
  });
  return { columns, rows: normalizedRows };
}

export function sheetRowsToCsv(rows: string[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const val = String(cell ?? "");
          if (val.includes(",") || val.includes('"') || val.includes("\n")) {
            return `"${val.replace(/"/g, '""')}"`;
          }
          return val;
        })
        .join(",")
    )
    .join("\n");
}
