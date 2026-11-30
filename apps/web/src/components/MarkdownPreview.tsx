import { createElement, type ReactNode } from "react";

// 仅生成 React 节点，不解释 HTML；不加载图片或允许任意 URL 协议。
function safeLink(value: string): string | null {
  try {
    const url = new URL(value);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}
function inline(text: string, depth = 0): ReactNode {
  if (depth > 8) return text;
  // 限制单次内联扫描长度，避免不闭合标记在长正文中造成大量重复匹配。
  if (text.length > 2048) {
    const parts: ReactNode[] = [];
    for (let i = 0; i < text.length; i += 2048) parts.push(<span key={i}>{inline(text.slice(i, i + 2048), depth)}</span>);
    return parts;
  }
  const pattern = /(`[^`\n]+`|!\[[^\]]*\]\([^)]*\)|\[[^\]]+\]\([^)]*\)|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\*[^*\n]+\*|_[^_\n]+_)/g;
  const nodes: ReactNode[] = [];
  let offset = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > offset) nodes.push(text.slice(offset, match.index));
    const token = match[0];
    const key = match.index;
    if (token.startsWith("`")) nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
    else if (token.startsWith("![")) nodes.push(<span key={key}>{token}</span>);
    else if (token.startsWith("[")) {
      const parts = /^\[([^\]]+)\]\(([^)]*)\)$/.exec(token)!;
      const url = safeLink(parts[2]);
      nodes.push(url ? <a key={key} href={url} target="_blank" rel="noopener noreferrer">{parts[1]}</a> : <span key={key}>{parts[1]}</span>);
    } else {
      const double = token.startsWith("**") || token.startsWith("__") || token.startsWith("~~");
      nodes.push(createElement(token.startsWith("~~") ? "del" : double ? "strong" : "em", { key }, inline(token.slice(double ? 2 : 1, double ? -2 : -1), depth + 1)));
    }
    offset = match.index + token.length;
  }
  nodes.push(text.slice(offset));
  return nodes;
}
const cells = (line: string) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(s => s.trim());
const list = /^(\s*)([-+*]|\d+\.)\s+(.+)$/;
const fence = /^\s*(`{3,}|~{3,})(.*)$/;
function blocks(source: string): ReactNode[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const nodes: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const key = i;
    if (!line.trim()) { i++; continue; }
    const startFence = fence.exec(line);
    if (startFence) {
      i++;
      const code: string[] = [];
      while (i < lines.length) {
        const closing = fence.exec(lines[i]);
        if (closing && closing[1][0] === startFence[1][0] && closing[1].length >= startFence[1].length && !closing[2].trim()) break;
        code.push(lines[i++]);
      }
      i++;
      nodes.push(<pre key={key}><code>{code.join("\n")}</code></pre>); continue;
    }
    const heading = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (heading) { nodes.push(createElement(`h${heading[1].length}`, { key }, inline(heading[2]))); i++; continue; }
    if (/^\s*((\*\s*){3,}|(-\s*){3,}|(_\s*){3,})$/.test(line)) { nodes.push(<hr key={key} />); i++; continue; }
    if (line.includes("|") && i + 1 < lines.length && cells(lines[i + 1]).every(c => /^:?-{3,}:?$/.test(c))) {
      const headers = cells(line); i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) rows.push(cells(lines[i++]));
      nodes.push(<div className="md-table-scroll" key={key}><table><thead><tr>{headers.map((h, n) => <th key={n}>{inline(h)}</th>)}</tr></thead><tbody>{rows.map((row, n) => <tr key={n}>{headers.map((_, c) => <td key={c}>{inline(row[c] || "")}</td>)}</tr>)}</tbody></table></div>); continue;
    }
    if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ""));
      // 引用按文本逐行展示，避免深层引用造成递归耗尽。
      nodes.push(<blockquote key={key}>{quote.map((q, n) => <p key={n}>{inline(q)}</p>)}</blockquote>); continue;
    }
    const first = list.exec(line);
    if (first) {
      const ordered = /^\d/.test(first[2]);
      const items: ReactNode[] = [];
      while (i < lines.length) {
        const item = list.exec(lines[i]);
        if (!item || /^\d/.test(item[2]) !== ordered) break;
        const task = /^\[([ xX])\]\s*(.*)$/.exec(item[3]);
        items.push(<li key={i}>{task ? <><input type="checkbox" checked={task[1].toLowerCase() === "x"} readOnly disabled aria-label={task[2]} /> {inline(task[2])}</> : inline(item[3])}</li>); i++;
      }
      nodes.push(createElement(ordered ? "ol" : "ul", { key, ...(ordered ? { start: Number.parseInt(first[2]) } : {}) }, items)); continue;
    }
    const paragraph = [line]; i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,6})\s|^\s*>/.test(lines[i]) && !fence.test(lines[i]) && !list.test(lines[i]) && !(lines[i].includes("|") && i + 1 < lines.length && cells(lines[i + 1]).every(c => /^:?-{3,}:?$/.test(c)))) paragraph.push(lines[i++]);
    nodes.push(<p key={key}>{paragraph.map((p, n) => <span key={n}>{n > 0 && <br />}{inline(p)}</span>)}</p>);
  }
  return nodes;
}
export default function MarkdownPreview({ content }: { content: string }) {
  return <article className="markdown-preview" aria-label="Markdown 预览">{content.trim() ? blocks(content) : <p className="muted">文档还是空白，开始写点内容吧。</p>}</article>;
}
