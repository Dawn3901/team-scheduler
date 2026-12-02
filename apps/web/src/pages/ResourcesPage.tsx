import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, createDocument, deleteDocument, formatTime, getDocument, listDocuments, updateDocument, type TeamDocument, DOCUMENT_CONTENT_MAX, DOCUMENT_TITLE_MAX, SEARCH_MAX } from "@teamsync/shared";
import { useEffect, useRef, useState } from "react";
import { Link, useBlocker, useNavigate, useParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { useConfirm } from "../components/ConfirmDialog";
import FileResourceCard from "../components/FileResourceCard";
import MarkdownPreview from "../components/MarkdownPreview";
import SpreadsheetEditor from "../components/SpreadsheetEditor";
import UploadFileDialog from "../components/UploadFileDialog";
import { useFileDrop } from "../hooks/useFileDrop";
import { useTeam } from "../hooks/useSession";
import { friendlyMessage } from "../lib/errors";
import { countChars, exceedsCharLimit } from "../lib/text";
import { UPLOAD_FORMATS_TEXT, UPLOAD_MAX_MB } from "../lib/uploads";
import "./ResourcesPage.css";

const emptyDocument: TeamDocument = { id: 0, team_id: 0, kind: "markdown", title: "", content: "", excerpt: "", version: 0, created_by: 0, updated_by: 0, creator_name: "", editor_name: "", created_at: "", updated_at: "", can_delete: false, file: null };

const kindLabel: Record<string, string> = { markdown: "MD", spreadsheet: "表", file: "文件" };

function DocumentEditor({ teamId, doc, isNew, zone }: { teamId: number; doc: TeamDocument; isNew: boolean; zone: string }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const base = `/app/teams/${teamId}/resources`;
  const [editing, setEditing] = useState(isNew);
  const [baseline, setBaseline] = useState(doc);
  const [title, setTitle] = useState(doc.title);
  const [content, setContent] = useState(doc.content);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const { confirm, confirmDialog } = useConfirm();
  const dirty = editing && (title !== baseline.title || content !== baseline.content);
  const dirtyRef = useRef(dirty);
  useEffect(() => { dirtyRef.current = dirty; }, [dirty]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    dirtyRef.current && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search));
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    void confirm({
      title: "离开文档",
      message: "文档尚未保存，确定离开并丢弃修改？",
      confirmLabel: "离开",
      tone: "danger",
    }).then(ok => {
      if (ok) { dirtyRef.current = false; blocker.proceed(); }
      else blocker.reset();
    });
  }, [blocker, confirm]);
  useEffect(() => {
    const unload = (e: BeforeUnloadEvent) => { if (dirtyRef.current) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, []);
  const refresh = () => client.invalidateQueries({ queryKey: ["team-documents", teamId] });
  const save = useMutation({
    mutationFn: () => isNew ? createDocument(teamId, { title, content, kind: "markdown" }) : updateDocument(teamId, doc.id, { title, content, version: baseline.version }),
    onSuccess: async result => {
      dirtyRef.current = false;
      client.setQueryData(["team-documents", teamId, "detail", result.id], result);
      setBaseline(result); setTitle(result.title); setContent(result.content); setEditing(false); setError(""); setConflict(false);
      if (isNew) navigate(`${base}/${result.id}`, { replace: true });
      await refresh();
    },
    onError: err => { setError(friendlyMessage(err)); setConflict(err instanceof ApiError && err.code === "CONFLICT"); },
  });
  const remove = useMutation({
    mutationFn: () => deleteDocument(teamId, doc.id, doc.version),
    onSuccess: async () => { dirtyRef.current = false; navigate(base, { replace: true }); await refresh(); },
    onError: err => setError(friendlyMessage(err)),
  });
  const pending = save.isPending || remove.isPending;
  const contentLength = countChars(content);
  const contentOverLimit = exceedsCharLimit(content, DOCUMENT_CONTENT_MAX);
  const reset = () => { setBaseline(doc); setTitle(doc.title); setContent(doc.content); setError(""); setConflict(false); setPreview(false); };
  return <section className="resource-document">
    <div className="resource-document-bar"><span className="resource-type"><Icon name="document" /> MARKDOWN</span><span className="resource-status">{dirty ? "● 有未保存的修改" : isNew ? "新文档" : `版本 ${doc.version} · 已保存`}</span></div>
    {error && <div className="resource-error" role="alert"><p>{error}</p>{conflict && <><p>你的草稿已保留。建议先复制正文，再重新加载，合并后保存。</p><button className="btn btn-secondary" disabled={pending} onClick={async () => { if (!(await confirm({ title: "重新加载", message: "重新加载将丢弃当前未保存修改，确定继续？", confirmLabel: "重新加载", tone: "danger" }))) return; try { const latest = await getDocument(teamId, doc.id); client.setQueryData(["team-documents", teamId, "detail", doc.id], latest); setBaseline(latest); setTitle(latest.title); setContent(latest.content); setError(""); setConflict(false); } catch (err) { setError(friendlyMessage(err)); } }}>重新加载最新版本</button></>}</div>}
    {editing ? <form onSubmit={e => {
      e.preventDefault(); setError("");
      if (contentOverLimit) { setError(`正文最多 ${DOCUMENT_CONTENT_MAX.toLocaleString("zh-CN")} 字符，当前 ${contentLength.toLocaleString("zh-CN")}`); return; }
      save.mutate();
    }}>
      <label className="resource-title-label">文档标题<input aria-label="文档标题" placeholder="给这份文档起个名字" value={title} maxLength={DOCUMENT_TITLE_MAX} onChange={e => setTitle(e.target.value)} required disabled={pending} /></label>
      <div className="resource-editor-toolbar"><div role="group" aria-label="文档显示模式"><button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>编辑</button><button type="button" aria-pressed={preview} onClick={() => setPreview(true)}>预览</button></div><span className={contentOverLimit ? "danger-text" : undefined} aria-live="polite">{contentLength.toLocaleString("zh-CN")} / {DOCUMENT_CONTENT_MAX.toLocaleString("zh-CN")} 字符</span>{contentOverLimit && <span className="danger-text" role="alert">正文超出上限，无法保存</span>}</div>
      <div className="resource-editor-body">{preview ? <MarkdownPreview content={content} /> : <label className="resource-content-label"><span className="sr-only">Markdown 正文</span><textarea aria-label="Markdown 正文" placeholder={'# 从一个想法开始\n\n记录团队的共识、计划和灵感…\n\n- 支持 Markdown 语法\n- 点击预览查看效果'} value={content} onChange={e => setContent(e.target.value)} aria-invalid={contentOverLimit || undefined} disabled={pending} spellCheck={false} /></label>}</div>
      <div className="resource-savebar"><p>团队成员可共同编辑，保存后对团队可见。</p><div><button className="btn btn-secondary" type="button" disabled={pending} onClick={async () => { if (dirty && !(await confirm({ title: "丢弃修改", message: "确定丢弃未保存的修改？", confirmLabel: "丢弃", tone: "danger" }))) return; dirtyRef.current = false; if (isNew) navigate(base); else { reset(); setEditing(false); } }}>取消</button><button className="btn btn-primary" disabled={pending || !title.trim() || contentOverLimit}>{save.isPending ? "保存中…" : "保存文档"}</button></div></div>
    </form> : <>
      <div className="resource-reading-head"><h2>{doc.title}</h2><div className="resource-meta">{doc.creator_name} 创建 · {doc.editor_name} 更新于 {formatTime(doc.updated_at, zone)}</div><div className="resource-read-actions"><button className="btn btn-primary" onClick={() => { reset(); setEditing(true); }}>编辑文档</button>{doc.can_delete && <button className="btn btn-ghost" disabled={pending} onClick={async () => { if (await confirm({ title: "删除文档", message: `确定删除「${doc.title}」？删除后将无法在资源空间查看。`, confirmLabel: "删除", tone: "danger" })) remove.mutate(); }}>删除文档</button>}</div></div>
      <MarkdownPreview content={doc.content} />
    </>}
    {confirmDialog}
  </section>;
}
export default function ResourcesPage() {
  const client = useQueryClient();
  const { teamId: rawTeamId, documentId } = useParams();
  const teamId = Number(rawTeamId);
  const team = useTeam(teamId).data;
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const [upload, setUpload] = useState<{ file: File | null; error: string } | null>(null);
  const pageDrop = useFileDrop(files => {
    if (files.length > 1) {
      setUpload({ file: null, error: "一次只能上传一个文件，请逐个拖入。" });
      return;
    }
    if (files.length === 1) setUpload({ file: files[0], error: "" });
  }, !upload);
  const navigate = useNavigate();
  const isNew = documentId === "new";
  const isNewSheet = documentId === "new-sheet";
  const id = Number(documentId);
  const base = `/app/teams/${teamId}/resources`;
  const documents = useQuery({ queryKey: ["team-documents", teamId, "list", q, offset], queryFn: () => listDocuments(teamId, q, offset) });
  const readOnlyRoute = isNew || isNewSheet;
  const detail = useQuery({ queryKey: ["team-documents", teamId, "detail", id], queryFn: () => getDocument(teamId, id), enabled: !readOnlyRoute && Number.isInteger(id) && id > 0 });
  return <section className="resource-space" {...pageDrop.handlers}>
    <header className="resource-page-head"><div><p className="eyebrow">TEAM KNOWLEDGE</p><h1>资源空间</h1><p>把团队的想法与共识，写在一起。也可以把文件拖到这里上传。</p></div><div className="resource-head-actions"><Link className="btn btn-primary" to={`${base}/new`}><Icon name="plus" />新建文档</Link><Link className="btn btn-secondary" to={`${base}/new-sheet`}>新建表格</Link><button className="btn btn-secondary" type="button" onClick={() => setUpload({ file: null, error: "" })}>上传文件</button></div></header>
    <div className="resource-layout">
      <aside className="resource-library" aria-label="团队文档列表"><div className="resource-library-head"><strong>全部文档</strong><span>{documents.data?.total ?? 0}</span></div>
        <form className="resource-search" onSubmit={e => { e.preventDefault(); setQ(search.trim()); setOffset(0); }}><input aria-label="搜索文档标题" placeholder="搜索文档标题…" value={search} maxLength={SEARCH_MAX} onChange={e => { setSearch(e.target.value); if (!e.target.value) { setQ(""); setOffset(0); } }} /><button type="submit" aria-label="搜索文档">搜索</button></form>
        {documents.isPending && <p className="resource-list-note">文档加载中…</p>}
        {documents.isError && <div className="resource-list-note" role="alert">{friendlyMessage(documents.error)}<button className="link-btn" onClick={() => void documents.refetch()}>重试</button></div>}
        {documents.data?.items.length === 0 && <p className="resource-list-note">{q ? "没有找到匹配文档，试试其他标题。" : "还没有文档，创建第一份团队文档吧。"}</p>}
        <nav>{documents.data?.items.map(doc => <Link key={doc.id} className={`resource-list-item${doc.id === id ? " selected" : ""}`} to={`${base}/${doc.id}`}><span className="resource-file-icon">{kindLabel[doc.kind] ?? "MD"}</span><span><strong>{doc.title}</strong><small>{doc.editor_name} · {formatTime(doc.updated_at, team?.timezone || "Asia/Shanghai")}{doc.kind === "file" && doc.file ? ` · ${(doc.file.size / 1024).toFixed(1)} KB` : ""}</small></span></Link>)}</nav>
        {(offset > 0 || (documents.data?.total ?? 0) > 20) && <div className="resource-pagination"><button disabled={offset === 0} onClick={() => setOffset(n => Math.max(0, n - 20))}>上一页</button><span>{Math.floor(offset / 20) + 1}</span><button disabled={offset + 20 >= (documents.data?.total ?? 0)} onClick={() => setOffset(n => n + 20)}>下一页</button></div>}
        <div className="resource-library-foot">Markdown 文档 · 团队内共享</div>
      </aside>
      <div className="resource-main">
        {isNewSheet ? <SpreadsheetEditor key={`${teamId}-new-sheet`} teamId={teamId} doc={null} isNew onSaved={async saved => { navigate(`${base}/${saved.id}`, { replace: true }); await documents.refetch(); }} /> : isNew ? <DocumentEditor key={`${teamId}-new`} teamId={teamId} doc={emptyDocument} isNew zone={team?.timezone || "Asia/Shanghai"} /> : !documentId ? <div className="resource-empty"><span><Icon name="document" /></span><p className="eyebrow">A PLACE FOR YOUR IDEAS</p><h2>让知识留在团队里</h2><p>会议纪要、项目说明、协作约定…<br />从一份 Markdown 文档开始，把经验变成共识。</p><Link className="btn btn-primary" to={`${base}/new`}>创建第一份文档</Link><small>支持标题、列表、代码块、表格与安全链接预览</small></div> : detail.isPending && Number.isInteger(id) && id > 0 ? <p className="resource-list-note">正在打开文档…</p> : detail.data ? (detail.data.kind === "spreadsheet" ? <SpreadsheetEditor key={`${teamId}-${id}`} teamId={teamId} doc={detail.data} isNew={false} onSaved={async saved => { client.setQueryData(["team-documents", teamId, "detail", saved.id], saved); await documents.refetch(); }} /> : detail.data.kind === "file" ? <FileResourceCard key={`${teamId}-${id}`} teamId={teamId} doc={detail.data} onDeleted={async () => { navigate(base, { replace: true }); await documents.refetch(); }} /> : <DocumentEditor key={`${teamId}-${id}`} teamId={teamId} doc={detail.data} isNew={false} zone={team?.timezone || "Asia/Shanghai"} />) : <div className="resource-empty" role="alert"><h2>文档无法打开</h2><p>{detail.error ? friendlyMessage(detail.error) : "文档地址无效"}</p><Link to={base}>返回资源空间</Link>{detail.isError && <button className="btn btn-secondary" onClick={() => void detail.refetch()}>重试</button>}</div>}
      </div>
    </div>
    {pageDrop.dragging && (
      <div className="resource-drop-overlay" role="status">
        <strong>释放以上传文件</strong>
        <span>支持 {UPLOAD_FORMATS_TEXT}，单个文件不超过 {UPLOAD_MAX_MB} MB</span>
      </div>
    )}
    {upload && (
      <UploadFileDialog
        teamId={teamId}
        initialFile={upload.file}
        initialError={upload.error}
        onClose={() => setUpload(null)}
        onUploaded={async saved => {
          setUpload(null);
          client.setQueryData(["team-documents", teamId, "detail", saved.id], saved);
          navigate(`${base}/${saved.id}`, { replace: true });
          await documents.refetch();
        }}
      />
    )}
  </section>;
}
