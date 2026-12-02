import { uploadDocumentFile, type TeamDocument } from "@teamsync/shared";
import { useState } from "react";

import { useFileDrop } from "../hooks/useFileDrop";
import { friendlyMessage } from "../lib/errors";
import { UPLOAD_ACCEPT, UPLOAD_FORMATS_TEXT, UPLOAD_MAX_MB, validateUploadFile } from "../lib/uploads";
import { Modal } from "./Modal";

export default function UploadFileDialog({
  teamId,
  initialFile = null,
  initialError = "",
  onClose,
  onUploaded,
}: {
  teamId: number;
  /** 资源空间拖入的文件：直接带入弹窗，仍需用户确认后上传。 */
  initialFile?: File | null;
  initialError?: string;
  onClose: () => void;
  onUploaded: (doc: TeamDocument) => void;
}) {
  const [file, setFile] = useState<File | null>(initialFile);
  const [error, setError] = useState(initialError);
  const [pending, setPending] = useState(false);

  const pick = (next: File | null) => {
    setFile(next);
    setError(next ? validateUploadFile(next) ?? "" : "");
  };
  const { dragging, handlers } = useFileDrop(files => {
    if (files.length !== 1) {
      setFile(null);
      setError("一次只能上传一个文件，请逐个上传。");
      return;
    }
    pick(files[0]);
  }, !pending);

  const validationError = file ? validateUploadFile(file) : null;

  const submit = async () => {
    if (!file) { setError("请选择要上传的文件"); return; }
    const invalid = validateUploadFile(file);
    if (invalid) { setError(invalid); return; }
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
    <Modal title="上传文件" onClose={onClose}>
        <p className="muted">支持 {UPLOAD_FORMATS_TEXT}；单个文件最大 {UPLOAD_MAX_MB} MB。</p>
        <div className={`resource-dropzone${dragging ? " is-dragging" : ""}`} {...handlers}>
          <p className="resource-dropzone-hint">
            {dragging ? "松开即可选择这个文件" : "把文件拖到这里"}
          </p>
          <label className="resource-import">
            选择文件
            <input
              type="file"
              aria-label="选择文件"
              accept={UPLOAD_ACCEPT}
              disabled={pending}
              onChange={event => pick(event.target.files?.[0] ?? null)}
            />
          </label>
        </div>
        {file && <p className="muted">{file.name} · {(file.size / 1024).toFixed(1)} KB</p>}
        {(error || validationError) && <p className="resource-error" role="alert">{error || validationError}</p>}
        <div className="panel-actions">
          <button className="btn btn-primary" type="button" onClick={() => void submit()} disabled={pending || !file || Boolean(validationError)}>
            {pending ? "上传中…" : "上传"}
          </button>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={pending}>取消</button>
        </div>
    </Modal>
  );
}
