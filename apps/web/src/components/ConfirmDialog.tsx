import { useCallback, useRef, useState, type ReactNode } from "react";

import { Modal } from "./Modal";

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
  const cancelRef = useRef<HTMLButtonElement>(null);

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

  const confirmDialog = request ? (
    <Modal
      title={request.title ?? "确认操作"}
      ariaLabel={request.title ?? "确认操作"}
      onClose={() => settle(false)}
      className="confirm-dialog"
      initialFocusRef={cancelRef}
    >
      <p>{request.message}</p>
      <div className="panel-actions">
        <button
          type="button"
          className={request.tone === "danger" ? "btn btn-danger" : "btn btn-primary"}
          onClick={() => settle(true)}
        >
          {request.confirmLabel ?? "确定"}
        </button>
        <button ref={cancelRef} type="button" className="btn btn-secondary" onClick={() => settle(false)}>
          {request.cancelLabel ?? "取消"}
        </button>
      </div>
    </Modal>
  ) : null;

  return { confirm, confirmDialog };
}
