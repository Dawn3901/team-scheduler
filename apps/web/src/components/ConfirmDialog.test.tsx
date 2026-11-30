import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { useConfirm } from "./ConfirmDialog";

function Harness({ onResult }: { onResult: (value: boolean) => void }) {
  const { confirm, confirmDialog } = useConfirm();
  return (
    <>
      <button
        type="button"
        onClick={async () => {
          const ok = await confirm({
            title: "删除任务",
            message: "确定删除这个任务？",
            confirmLabel: "删除",
            tone: "danger",
          });
          onResult(ok);
        }}
      >
        打开确认
      </button>
      {confirmDialog}
    </>
  );
}

describe("useConfirm", () => {
  it("确认返回 true，取消返回 false", async () => {
    const onResult = vi.fn();
    const user = userEvent.setup();
    render(<Harness onResult={onResult} />);

    await user.click(screen.getByRole("button", { name: "打开确认" }));
    expect(screen.getByRole("dialog", { name: "删除任务" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "删除" }));
    expect(onResult).toHaveBeenLastCalledWith(true);

    await user.click(screen.getByRole("button", { name: "打开确认" }));
    await user.click(screen.getByRole("button", { name: "取消" }));
    expect(onResult).toHaveBeenLastCalledWith(false);
  });

  it("按 Esc 视为取消", async () => {
    const onResult = vi.fn();
    const user = userEvent.setup();
    render(<Harness onResult={onResult} />);

    await user.click(screen.getByRole("button", { name: "打开确认" }));
    await user.keyboard("{Escape}");
    expect(onResult).toHaveBeenLastCalledWith(false);
  });
});
