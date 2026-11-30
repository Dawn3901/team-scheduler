import { UPLOAD_MAX_BYTES, uploadDocumentFile, type TeamDocument } from "@teamsync/shared";
import { useState } from "react";

import { friendlyMessage } from "../lib/errors";

/** 与服务端白名单保持一致：扩展名 + 20 MB 上限（ADR-008）。 */
const ACCEPT = ".pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.gif,.webp,.txt,.md,.csv";
const UPLOAD_MAX_MB = UPLOAD_MAX_BYTES / (1024 * 1024);

export default function UploadFileDialog({
  teamId,
  onClose,
  onUploaded,
}: {
  teamId: number;
  onClose: () => void;
  onUploaded: (doc: TeamDocument) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const submit = async () => {
    if (!file) { setError("请选择要上传的文件"); return; }
    if (file.size > UPLOAD_MAX_BYTES) { setError(`单个文件不能超过 ${UPLOAD_MAX_MB} MB`); return; }
    setPending(true);
    setError("");
    try {
      onUploaded(await uploadDocumentFile(teamId, file));
    } catch (err) {
      setError(friendlyMessage(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation">
      <section className="work-dialog" role="dialog" aria-modal="true" aria-label="上传文件">
        <h3>上传文件</h3>
        <p className="muted">支持 PDF、Word/Excel/PPT（新格式）、图片与文本；单个文件最大 {UPLOAD_MAX_MB} MB。</p>
        <label className="resource-import">
          选择文件
          <input
            type="file"
            aria-label="选择文件"
            accept={ACCEPT}
            onChange={event => { setFile(event.target.files?.[0] ?? null); setError(""); }}
          />
        </label>
        {file && <p className="muted">{file.name} · {(file.size / 1024).toFixed(1)} KB</p>}
        {error && <p className="resource-error" role="alert">{error}</p>}
        <div className="panel-actions">
          <button className="btn btn-primary" type="button" onClick={() => void submit()} disabled={pending || !file}>
            {pending ? "上传中…" : "上传"}
          </button>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={pending}>取消</button>
        </div>
      </section>
    </div>
  );
}
