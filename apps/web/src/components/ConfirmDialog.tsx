import { useCallback, useState, type ReactNode } from "react";

import { useEscapeKey } from "../hooks/useEscapeKey";

export interface ConfirmOptions {
  title?: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
}

interface ConfirmRequest extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

/**
 * 统一的确认弹窗：替换原生 window.confirm，保证危险操作有一致的样式、Esc 与键盘默认。
 * 用法：const { confirm, confirmDialog } = useConfirm(); 页面末尾渲染 {confirmDialog}。
 */
export function useConfirm() {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>(resolve => {
        setRequest({ ...options, resolve });
      }),
    [],
  );

  const settle = useCallback(
    (confirmed: boolean) => {
      if (!request) return;
      request.resolve(confirmed);
      setRequest(null);
    },
    [request],
  );

  useEscapeKey(Boolean(request), () => settle(false));

  const confirmDialog = request ? (
    <div className="modal-backdrop">
      <section
        className="work-dialog confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={request.title ?? "确认操作"}
      >
        <h3>{request.title ?? "确认操作"}</h3>
        <p>{request.message}</p>
        <div className="panel-actions">
          <button
            type="button"
            className={request.tone === "danger" ? "btn btn-danger" : "btn btn-primary"}
            onClick={() => settle(true)}
          >
            {request.confirmLabel ?? "确定"}
          </button>
          <button type="button" className="btn btn-secondary" autoFocus onClick={() => settle(false)}>
            {request.cancelLabel ?? "取消"}
          </button>
        </div>
      </section>
    </div>
  ) : null;

  return { confirm, confirmDialog };
}
