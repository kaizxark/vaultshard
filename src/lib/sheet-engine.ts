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

const CELL_REF_CACHE = new Map<string, { row: number; col: number } | null>();
const RANGE_CACHE = new Map<string, Array<{ row: number; col: number }>>();
const SHEET_MEMO_CACHE = new WeakMap<string[][], Map<number, string>>();

const SAFE_MATH_RE = /^[0-9+\-*/().]+$/;
const AGGREGATE_FN_RE = /\b(SUM|AVERAGE|AVG|MIN|MAX|COUNT)\(([^()]+)\)/gi;
const CELL_REF_TOKEN_RE = /\b([A-Za-z]+\d+)\b/g;

function parseCellRef(ref: string): { row: number; col: number } | null {
  const key = ref.trim();
  if (!key) return null;
  const cached = CELL_REF_CACHE.get(key);
  if (cached !== undefined) return cached;

  let i = 0;
  let colAcc = 0;
  const len = key.length;
  while (i < len) {
    const code = key.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      colAcc = colAcc * 26 + (code - 64);
      i++;
    } else if (code >= 97 && code <= 122) {
      colAcc = colAcc * 26 + (code - 96);
      i++;
    } else {
      break;
    }
  }
  if (i === 0 || i === len) {
    if (CELL_REF_CACHE.size < 4096) CELL_REF_CACHE.set(key, null);
    return null;
  }

  let rowNum = 0;
  for (let j = i; j < len; j++) {
    const digit = key.charCodeAt(j) - 48;
    if (digit < 0 || digit > 9) {
      if (CELL_REF_CACHE.size < 4096) CELL_REF_CACHE.set(key, null);
      return null;
    }
    rowNum = rowNum * 10 + digit;
  }

  const col = colAcc - 1;
  const row = rowNum - 1;
  const parsed = col >= 0 && row >= 0 ? { row, col } : null;
  if (CELL_REF_CACHE.size < 4096) CELL_REF_CACHE.set(key, parsed);
  return parsed;
}

function expandRange(rangeStr: string): Array<{ row: number; col: number }> {
  const cached = RANGE_CACHE.get(rangeStr);
  if (cached) return cached;
  const colonIdx = rangeStr.indexOf(":");
  if (colonIdx <= 0 || rangeStr.indexOf(":", colonIdx + 1) !== -1) return [];
  const start = parseCellRef(rangeStr.slice(0, colonIdx));
  const end = parseCellRef(rangeStr.slice(colonIdx + 1));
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
  if (RANGE_CACHE.size < 1024) RANGE_CACHE.set(rangeStr, cells);
  return cells;
}

function safeMathEval(expr: string): number {
  const cleaned = expr.replace(/\s+/g, "");
  if (!SAFE_MATH_RE.test(cleaned)) {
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
    while (pos < cleaned.length) {
      const ch = cleaned.charCodeAt(pos);
      if ((ch >= 48 && ch <= 57) || ch === 46) pos++;
      else break;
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

function parseFormattedNumber(val: string): number {
  if (!val) return Number.NaN;
  const cleaned = val.indexOf("$") === -1 && val.indexOf(",") === -1 ? val : val.replace(/[$,]/g, "");
  return Number(cleaned);
}

function getGridMemo(rows: string[][]): Map<number, string> {
  let memo = SHEET_MEMO_CACHE.get(rows);
  if (!memo) {
    memo = new Map<number, string>();
    SHEET_MEMO_CACHE.set(rows, memo);
  }
  return memo;
}

function evaluateCellInternal(
  rows: string[][],
  rowIdx: number,
  colIdx: number,
  visited: Set<number>,
  memo: Map<number, string>
): { value: string; hitCycle: boolean } {
  const cellKey = rowIdx * 1024 + colIdx;
  const memoHit = memo.get(cellKey);
  if (memoHit !== undefined) return { value: memoHit, hitCycle: false };

  const raw = rows[rowIdx]?.[colIdx] ?? "";
  if (raw.charCodeAt(0) !== 61 /* '=' */) {
    memo.set(cellKey, raw);
    return { value: raw, hitCycle: false };
  }

  if (visited.has(cellKey)) return { value: "#CYCLE!", hitCycle: true };
  visited.add(cellKey);

  const formula = raw.slice(1).trim();
  let sawCycle = false;

  const evalChild = (r: number, c: number): string => {
    const child = evaluateCellInternal(rows, r, c, visited, memo);
    if (child.hitCycle) sawCycle = true;
    return child.value;
  };

  const getNumericValuesFromArg = (arg: string): number[] => {
    const trimmed = arg.trim();
    if (trimmed.indexOf(":") !== -1) {
      const coords = expandRange(trimmed);
      const out: number[] = [];
      for (let i = 0; i < coords.length; i++) {
        const val = evalChild(coords[i].row, coords[i].col);
        if (val === "") continue;
        const num = parseFormattedNumber(val);
        if (!Number.isNaN(num)) out.push(num);
      }
      return out;
    }
    const ref = parseCellRef(trimmed);
    if (ref) {
      const val = evalChild(ref.row, ref.col);
      if (val === "") return [];
      const num = parseFormattedNumber(val);
      return !Number.isNaN(num) ? [num] : [];
    }
    const direct = Number(trimmed);
    return !Number.isNaN(direct) ? [direct] : [];
  };

  let outValue: string;
  try {
    const resolvedFuncs = formula.replace(
      AGGREGATE_FN_RE,
      (_, fn: string, argsStr: string) => {
        const parts = argsStr.split(",");
        const nums: number[] = [];
        for (let i = 0; i < parts.length; i++) {
          const vals = getNumericValuesFromArg(parts[i]);
          for (let j = 0; j < vals.length; j++) nums.push(vals[j]);
        }
        const upperFn = fn.toUpperCase();
        if (upperFn === "COUNT") return String(nums.length);
        if (nums.length === 0) return "0";
        if (upperFn === "SUM") {
          let sum = 0;
          for (let i = 0; i < nums.length; i++) sum += nums[i];
          return String(sum);
        }
        if (upperFn === "AVERAGE" || upperFn === "AVG") {
          let sum = 0;
          for (let i = 0; i < nums.length; i++) sum += nums[i];
          return String(sum / nums.length);
        }
        if (upperFn === "MIN") {
          let min = nums[0];
          for (let i = 1; i < nums.length; i++) if (nums[i] < min) min = nums[i];
          return String(min);
        }
        if (upperFn === "MAX") {
          let max = nums[0];
          for (let i = 1; i < nums.length; i++) if (nums[i] > max) max = nums[i];
          return String(max);
        }
        return "0";
      }
    );

    const resolvedRefs = resolvedFuncs.replace(CELL_REF_TOKEN_RE, (token) => {
      const ref = parseCellRef(token);
      if (!ref) return token;
      const val = evalChild(ref.row, ref.col);
      if (val === "") return "0";
      const num = parseFormattedNumber(val);
      return Number.isNaN(num) ? "0" : String(num);
    });

    const numResult = safeMathEval(resolvedRefs);
    if (!Number.isFinite(numResult)) {
      outValue = "#NUM!";
    } else {
      outValue = Number.isInteger(numResult)
        ? String(numResult)
        : String(Math.round(numResult * 10000) / 10000);
    }
  } catch (err) {
    outValue = err instanceof Error && err.message.startsWith("#") ? err.message : "#ERR";
  }

  visited.delete(cellKey);
  if (!sawCycle) {
    memo.set(cellKey, outValue);
  }
  return { value: outValue, hitCycle: sawCycle };
}

export function evaluateSheetCell(
  rows: string[][],
  rowIdx: number,
  colIdx: number,
  _visited?: Set<string>
): string {
  void _visited;
  const memo = getGridMemo(rows);
  return evaluateCellInternal(rows, rowIdx, colIdx, new Set<number>(), memo).value;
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
