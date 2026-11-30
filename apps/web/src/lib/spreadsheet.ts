import { DOCUMENT_CONTENT_MAX } from "@teamsync/shared";

/**
 * RESOURCE-2：表格数据模型与 CSV 转换（纯函数，便于单测）。
 * 与 server/app/services/documents.py 的限制一致：≤ 20 列、≤ 200 行、≤ 100 KB。
 */
export const MAX_COLUMNS = 20;
export const MAX_ROWS = 200;
export const MAX_BYTES = DOCUMENT_CONTENT_MAX;

export interface SheetColumn { id: string; title: string }
export interface SheetRow { id: string; cells: Record<string, string> }
export interface Sheet { columns: SheetColumn[]; rows: SheetRow[] }

let counter = 0;
export function newId(prefix: string): string {
  counter += 1;
  return `${prefix}${Date.now().toString(36)}${counter}`;
}

export function emptySheet(): Sheet {
  return {
    columns: [0, 1, 2].map(() => ({ id: newId("c"), title: "" })),
    rows: [0, 1, 2].map(() => ({ id: newId("r"), cells: {} })),
  };
}

/** 解析服务端保存的 JSON；损坏时回退到空表，保证界面可用。 */
export function parseSheet(content: string): Sheet {
  try {
    const parsed = JSON.parse(content || "{}") as Partial<Sheet>;
    if (!Array.isArray(parsed.columns) || !Array.isArray(parsed.rows)) return emptySheet();
    return {
      columns: parsed.columns.map(column => ({ id: String(column.id), title: String(column.title ?? "") })),
      rows: parsed.rows.map(row => ({ id: String(row.id), cells: normalizeCells(row.cells) })),
    };
  } catch {
    return emptySheet();
  }
}

function normalizeCells(cells: unknown): Record<string, string> {
  if (!cells || typeof cells !== "object") return {};
  return Object.fromEntries(Object.entries(cells as Record<string, unknown>).map(([key, value]) => [key, String(value ?? "")]));
}

export function addColumn(sheet: Sheet): Sheet {
  if (sheet.columns.length >= MAX_COLUMNS) return sheet;
  const column = { id: newId("c"), title: "" };
  return { ...sheet, columns: [...sheet.columns, column] };
}

export function addRow(sheet: Sheet): Sheet {
  if (sheet.rows.length >= MAX_ROWS) return sheet;
  return { ...sheet, rows: [...sheet.rows, { id: newId("r"), cells: {} }] };
}

export function removeColumn(sheet: Sheet, columnId: string): Sheet {
  if (sheet.columns.length <= 1) return sheet;
  return {
    columns: sheet.columns.filter(column => column.id !== columnId),
    rows: sheet.rows.map(row => {
      const cells = { ...row.cells };
      delete cells[columnId];
      return { ...row, cells };
    }),
  };
}

export function removeRow(sheet: Sheet, rowId: string): Sheet {
  if (sheet.rows.length <= 1) return sheet;
  return { ...sheet, rows: sheet.rows.filter(row => row.id !== rowId) };
}

export function setColumnTitle(sheet: Sheet, columnId: string, title: string): Sheet {
  return { ...sheet, columns: sheet.columns.map(column => (column.id === columnId ? { ...column, title } : column)) };
}

export function setCell(sheet: Sheet, rowId: string, columnId: string, value: string): Sheet {
  return {
    ...sheet,
    rows: sheet.rows.map(row =>
      row.id === rowId ? { ...row, cells: { ...row.cells, [columnId]: value } } : row,
    ),
  };
}

/** 序列化成服务端 content 字段；超出限制返回错误文案。 */
export function serializeSheet(sheet: Sheet): { content: string; error?: string } {
  if (sheet.columns.length > MAX_COLUMNS) return { content: "", error: `表格最多 ${MAX_COLUMNS} 列` };
  if (sheet.rows.length > MAX_ROWS) return { content: "", error: `表格最多 ${MAX_ROWS} 行` };
  const content = JSON.stringify(sheet);
  if (new TextEncoder().encode(content).length > MAX_BYTES) {
    return { content: "", error: "表格数据超过 100 KB，请精简内容" };
  }
  return { content };
}

function escapeCsv(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function toCsv(sheet: Sheet): string {
  const header = sheet.columns.map(column => escapeCsv(column.title)).join(",");
  const lines = sheet.rows.map(row =>
    sheet.columns.map(column => escapeCsv(row.cells[column.id] ?? "")).join(","),
  );
  return [header, ...lines].join("\r\n");
}

/** 解析 CSV（支持引号转义与 CRLF）；首行作为列标题。 */
export function parseCsv(text: string): Sheet {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (char !== "\r") field += char;
  }
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
  if (rows.length === 0) return emptySheet();
  const width = Math.min(MAX_COLUMNS, Math.max(...rows.map(item => item.length), 1));
  const columns = Array.from({ length: width }, (_, index) => ({
    id: newId("c"),
    title: rows[0][index] ?? "",
  }));
  const body = rows.slice(1, MAX_ROWS + 1).map(cells => ({
    id: newId("r"),
    cells: Object.fromEntries(columns.map((column, index) => [column.id, cells[index] ?? ""])),
  }));
  return { columns, rows: body.length > 0 ? body : [{ id: newId("r"), cells: {} }] };
}
