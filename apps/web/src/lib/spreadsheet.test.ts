import { describe, expect, it } from "vitest";

import {
  addColumn,
  addRow,
  emptySheet,
  MAX_COLUMNS,
  parseCsv,
  parseSheet,
  removeColumn,
  serializeSheet,
  setCell,
  toCsv,
} from "./spreadsheet";

describe("表格模型", () => {
  it("创建、增删行列并限制上限", () => {
    let sheet = emptySheet();
    expect(sheet.columns).toHaveLength(3);
    sheet = addRow(sheet);
    expect(sheet.rows).toHaveLength(4);
    const columnId = sheet.columns[0].id;
    sheet = setCell(sheet, sheet.rows[0].id, columnId, "写文档");
    expect(sheet.rows[0].cells[columnId]).toBe("写文档");
    sheet = removeColumn(sheet, columnId);
    expect(sheet.columns.map(c => c.id)).not.toContain(columnId);
    expect(sheet.rows[0].cells[columnId]).toBeUndefined();
    let wide = emptySheet();
    for (let i = 0; i < MAX_COLUMNS + 5; i += 1) wide = addColumn(wide);
    expect(wide.columns).toHaveLength(MAX_COLUMNS);
  });

  it("序列化与解析往返", () => {
    const sheet = setCell(emptySheet(), emptySheet().rows[0].id, "x", "y");
    const { content, error } = serializeSheet(sheet);
    expect(error).toBeUndefined();
    expect(parseSheet(content).columns).toHaveLength(3);
  });

  it("损坏的 JSON 回退为空表", () => {
    expect(parseSheet("{oops").rows).toHaveLength(3);
  });
});

describe("CSV", () => {
  it("导出时转义逗号、引号与换行", () => {
    const sheet = emptySheet();
    const columnId = sheet.columns[0].id;
    const withCell = setCell(sheet, sheet.rows[0].id, columnId, 'a,b\n"c"');
    // 3 列：首列含逗号/引号/换行，其余两列为空。
    expect(toCsv(withCell).split("\r\n")[1]).toBe('"a,b\n""c""",,');
  });

  it("导入首行作为列标题", () => {
    const sheet = parseCsv("任务,负责人\r\n写文档,林\r\n");
    expect(sheet.columns.map(c => c.title)).toEqual(["任务", "负责人"]);
    expect(Object.values(sheet.rows[0].cells)).toEqual(["写文档", "林"]);
  });
});
