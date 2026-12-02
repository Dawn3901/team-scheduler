import { useEffect, useRef, useState, type DragEvent } from "react";

type DragLike = { dataTransfer: DataTransfer | null };

function hasFiles(dataTransfer: DataTransfer | null | undefined) {
  return Array.from(dataTransfer?.types ?? []).includes("Files");
}

/** 只接管文件拖拽，不干扰文本框里拖选文字等原生行为。 */
export function isFileDrag(event: DragLike) {
  return hasFiles(event.dataTransfer);
}

/**
 * 资源空间的文件拖拽区。
 * 子元素之间移动会成对触发 dragenter/dragleave，用计数避免高亮闪烁；
 * enabled=false（如上传弹窗已打开）时忽略拖拽；高亮由 derived 值关闭，避免在 effect 里改 state。
 */
export function useFileDrop(onFiles: (files: File[]) => void, enabled = true) {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  const onFilesRef = useRef(onFiles);

  useEffect(() => {
    onFilesRef.current = onFiles;
  }, [onFiles]);

  // 拖歪时浏览器默认会打开该文件；整个页面挂载期间统一拦掉文件拖放的默认行为。
  useEffect(() => {
    const preventFileDrop = (event: globalThis.DragEvent) => {
      if (hasFiles(event.dataTransfer)) event.preventDefault();
    };
    window.addEventListener("dragover", preventFileDrop);
    window.addEventListener("drop", preventFileDrop);
    return () => {
      window.removeEventListener("dragover", preventFileDrop);
      window.removeEventListener("drop", preventFileDrop);
    };
  }, []);

  return {
    dragging: enabled && dragging,
    handlers: {
      onDragEnter: (event: DragEvent<HTMLElement>) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        if (!enabled) return;
        depth.current += 1;
        setDragging(true);
      },
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        if (!enabled) return;
        if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      },
      onDragLeave: (event: DragEvent<HTMLElement>) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setDragging(false);
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        depth.current = 0;
        setDragging(false);
        if (!enabled) return;
        onFilesRef.current(Array.from(event.dataTransfer.files));
      },
    },
  };
}
