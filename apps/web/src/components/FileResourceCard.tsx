import { deleteDocument, documentFileUrl, getToken, type TeamDocument } from "@teamsync/shared";
import { useState } from "react";

import { useConfirm } from "./ConfirmDialog";

function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** RESOURCE-2：文件资源详情——图片/PDF 内联预览，其他强制下载。 */
export default function FileResourceCard({
  teamId,
  doc,
  onDeleted,
}: {
  teamId: number;
  doc: TeamDocument;
  onDeleted: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const { confirm, confirmDialog } = useConfirm();
  const file = doc.file;
  // 预览/下载链接把令牌放查询参数：<img>/<object>/<a download> 都带不了 Authorization 头。
  const token = getToken();
  const download = documentFileUrl(teamId, doc.id, false, doc.version, token);
  const preview = file?.inline ? documentFileUrl(teamId, doc.id, true, doc.version, token) : null;
  const isImage = file?.mime.startsWith("image/") ?? false;

  return (
    <section className="resource-document">
      <div className="resource-document-bar">
        <span className="resource-type">FILE</span>
        <span className="resource-status">版本 {doc.version}</span>
      </div>
      <div className="resource-reading-head">
        <h2>{doc.title}</h2>
        <div className="resource-meta">
          {doc.creator_name} 上传 · {doc.editor_name} 更新 · {file ? sizeLabel(file.size) : "—"}
        </div>
        <div className="resource-read-actions">
          <a className="btn btn-primary" href={download} download={doc.title}>下载</a>
          {doc.can_delete && (
            <button
              className="btn btn-ghost"
              onClick={async () => {
                if (!(await confirm({
                  title: "删除文件",
                  message: `确定删除「${doc.title}」？删除后文件将无法恢复。`,
                  confirmLabel: "删除",
                  tone: "danger",
                }))) return;
                await deleteDocument(teamId, doc.id, doc.version);
                onDeleted();
              }}
            >
              删除文件
            </button>
          )}
        </div>
      </div>
      {preview ? (
        isImage ? (
          failed ? (
            <p className="resource-error" role="alert">
              图片无法显示，可能文件不是有效图片或浏览器拦截了预览。请
              <a href={download}>下载查看</a>；若是原始图片，请重新上传正确格式的文件。
            </p>
          ) : (
            <img
              className="resource-file-preview"
              src={preview}
              alt={doc.title}
              // 浏览器不可用的判定只代表“渲染失败”，把状态与实际原因写进日志便于排查。
              onError={event => {
                console.error("资源图片预览失败", preview, event);
                setFailed(true);
              }}
            />
          )
        ) : (
          <object className="resource-file-preview" data={preview} type="application/pdf" aria-label={doc.title}>
            <p>当前浏览器无法内联预览 PDF，请<a href={download}>下载查看</a>。</p>
          </object>
        )
      ) : (
        <p className="resource-file-note">
          该类型不支持在线预览，请下载后在本地打开。
        </p>
      )}
    {confirmDialog}
    </section>
  );
}
