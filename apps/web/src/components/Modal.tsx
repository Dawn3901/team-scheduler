import { useEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

const FOCUSABLE =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

// 同一时刻可能叠着“活动编辑 + 覆盖确认”两层弹窗；Esc 只关最上层。
const modalStack: Array<() => void> = [];

function onDocumentEscape(event: globalThis.KeyboardEvent) {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  const top = modalStack[modalStack.length - 1];
  if (!top) return;
  event.preventDefault();
  top();
}

interface ModalProps {
  open?: boolean;
  title: ReactNode;
  ariaLabel?: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
}

/**
 * 统一弹窗：Portal 到 body、Esc 关闭、焦点陷阱、关闭后焦点归还。
 * 各业务弹窗只提供标题、内容与关闭回调，不再各写一套 backdrop/section。
 */
export function Modal({ open = true, title, ariaLabel, onClose, children, className, initialFocusRef }: ModalProps) {
  const dialogRef = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const closeTop = () => onCloseRef.current();
    modalStack.push(closeTop);
    if (modalStack.length === 1) {
      document.addEventListener("keydown", onDocumentEscape);
    }
    return () => {
      const index = modalStack.lastIndexOf(closeTop);
      if (index >= 0) modalStack.splice(index, 1);
      if (modalStack.length === 0) {
        document.removeEventListener("keydown", onDocumentEscape);
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const target = initialFocusRef?.current ?? dialog.querySelector<HTMLElement>(FOCUSABLE);
    target?.focus();
    return () => {
      const previous = previousFocus.current;
      if (previous?.isConnected) previous.focus();
    };
  }, [open, initialFocusRef]);

  if (!open) return null;

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Tab") return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (focusable.length === 0) {
      event.preventDefault();
      dialog.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <div className="modal-backdrop" role="presentation">
      <section
        ref={dialogRef}
        className={`work-dialog${className ? ` ${className}` : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel ?? (typeof title === "string" ? title : undefined)}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <h3>{title}</h3>
        {children}
      </section>
    </div>,
    document.body,
  );
}
