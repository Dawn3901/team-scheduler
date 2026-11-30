import { createDocument, DOCUMENT_TITLE_MAX, SHEET_COLUMN_TITLE_MAX, updateDocument, type TeamDocument } from "@teamsync/shared";
import { useMemo, useState } from "react";

import { friendlyMessage } from "../lib/errors";

import {
  addColumn,
  addRow,
  emptySheet,
  MAX_COLUMNS,
  MAX_ROWS,
  parseCsv,
  parseSheet,
  removeColumn,
  removeRow,
  serializeSheet,
  setCell,
  setColumnTitle,
  toCsv,
  type Sheet,
} from "../lib/spreadsheet";

/**
 * RESOURCE-2：A 档表格——网格编辑 + 手动保存 + 乐观锁（过期 409 保留本地草稿）。
 * 不做实时协同与单元格级合并，冲突需重新加载或复制内容。
 */
export default function SpreadsheetEditor({
  teamId,
  doc,
  isNew,
  onSaved,
}: {
  teamId: number;
  doc: TeamDocument | null;
  isNew: boolean;
  onSaved: (saved: TeamDocument) => void;
}) {
  const initial = useMemo(() => (doc ? parseSheet(doc.content) : emptySheet()), [doc]);
  const [sheet, setSheet] = useState<Sheet>(initial);
  const [baseline, setBaseline] = useState<Sheet>(initial);
  const [title, setTitle] = useState(doc?.title ?? "");
  const [version, setVersion] = useState(doc?.version ?? 0);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [pending, setPending] = useState(false);

  const dirty = JSON.stringify(sheet) !== JSON.stringify(baseline) || title !== (doc?.title ?? title);
  const update = (next: Sheet) => { setSheet(next); setSaved(""); };

  const save = async () => {
    const { content, error: invalid } = serializeSheet(sheet);
    if (invalid) { setError(invalid); return; }
    if (!title.trim()) { setError("请填写表格标题"); return; }
    setPending(true);
    setError("");
    try {
      const result = isNew
        ? await createDocument(teamId, { title: title.trim(), content, kind: "spreadsheet" })
        : await updateDocument(teamId, doc!.id, { title: title.trim(), content, kind: "spreadsheet", version });
      setVersion(result.version);
      setBaseline(sheet);
      setSaved(`已保存 · 版本 ${result.version}`);
      onSaved(result);
    } catch (err) {
      setError(friendlyMessage(err));
    } finally {
      setPending(false);
    }
  };

  const exportCsv = () => {
    const blob = new Blob([`\ufeff${toCsv(sheet)}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${title.trim() || "表格"}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const importCsv = async (file: File) => {
    const text = await file.text();
    setSheet(parseCsv(text));
    setSaved("");
  };

  return (
    <section className="resource-document">
      <div className="resource-document-bar">
        <span className="resource-type">SPREADSHEET</span>
        <span className="resource-status">{dirty ? "● 有未保存的修改" : saved || `版本 ${version} · 已保存`}</span>
      </div>
      {error && <div className="resource-error" role="alert"><p>{error}</p></div>}
      <label className="resource-title-label">
        表格标题
        <input
          aria-label="表格标题"
          placeholder="例如：第 6 周任务分工"
          value={title}
          maxLength={DOCUMENT_TITLE_MAX}
          onChange={event => setTitle(event.target.value)}
          disabled={pending}
        />
      </label>
      <div className="resource-editor-toolbar">
        <div role="group" aria-label="表格操作">
          <button type="button" onClick={() => update(addColumn(sheet))} disabled={sheet.columns.length >= MAX_COLUMNS}>加列</button>
          <button type="button" onClick={() => update(addRow(sheet))} disabled={sheet.rows.length >= MAX_ROWS}>加行</button>
          <button type="button" onClick={exportCsv}>导出 CSV</button>
        </div>
        <label className="resource-import">
          导入 CSV
          <input
            type="file"
            accept=".csv,text/csv"
            aria-label="导入 CSV"
            onChange={event => { const file = event.target.files?.[0]; if (file) void importCsv(file); event.target.value = ""; }}
          />
        </label>
        <span>{sheet.rows.length} 行 × {sheet.columns.length} 列</span>
      </div>
      <div className="sheet-scroll">
        <table className="resource-sheet" aria-label="表格">
          <thead>
            <tr>
              <th scope="col" aria-label="行号" />
              {sheet.columns.map(column => (
                <th scope="col" key={column.id}>
                  <div className="sheet-head">
                    <input
                      aria-label="列标题"
                      value={column.title}
                      maxLength={SHEET_COLUMN_TITLE_MAX}
                      onChange={event => update(setColumnTitle(sheet, column.id, event.target.value))}
                    />
                    <button type="button" aria-label="删除此列" onClick={() => update(removeColumn(sheet, column.id))} disabled={sheet.columns.length <= 1}>×</button>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row, index) => (
              <tr key={row.id}>
                <th scope="row">
                  <span>{index + 1}</span>
                  <button type="button" aria-label={`删除第 ${index + 1} 行`} onClick={() => update(removeRow(sheet, row.id))} disabled={sheet.rows.length <= 1}>×</button>
                </th>
                {sheet.columns.map(column => (
                  <td key={column.id}>
                    <input
                      aria-label={`第 ${index + 1} 行 ${column.title || "未命名列"}`}
                      value={row.cells[column.id] ?? ""}
                      onChange={event => update(setCell(sheet, row.id, column.id, event.target.value))}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="resource-savebar">
        <p>团队内可共同编辑；保存时若他人已更新，会提示冲突并保留你的内容。</p>
        <div>
          <button className="btn btn-primary" type="button" onClick={() => void save()} disabled={pending}>
            {pending ? "保存中…" : "保存表格"}
          </button>
        </div>
      </div>
    </section>
  );
}
