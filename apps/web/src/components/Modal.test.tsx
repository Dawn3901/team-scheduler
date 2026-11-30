import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { Modal } from "./Modal";

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>打开弹窗</button>
      <Modal open={open} title="示例弹窗" onClose={() => setOpen(false)}>
        <input aria-label="名称" />
        <button type="button" onClick={() => setOpen(false)}>关闭</button>
      </Modal>
    </>
  );
}

function NestedHarness() {
  const [parent, setParent] = useState(false);
  const [child, setChild] = useState(false);
  return (
    <>
      <button type="button" onClick={() => { setParent(true); setChild(true); }}>打开父弹窗</button>
      <Modal open={parent} title="父弹窗" onClose={() => setParent(false)}>
        <button type="button" onClick={() => setChild(true)}>打开子弹窗</button>
      </Modal>
      <Modal open={child} title="子弹窗" onClose={() => setChild(false)}>
        <button type="button">子内容</button>
      </Modal>
    </>
  );
}

describe("Modal", () => {
  it("Esc 关闭并把焦点还给触发按钮", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "打开弹窗" });
    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "示例弹窗" });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByLabelText("名称")).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("嵌套弹窗时 Esc 只关闭最上层", async () => {
    const user = userEvent.setup();
    render(<NestedHarness />);
    await user.click(screen.getByRole("button", { name: "打开父弹窗" }));
    expect(screen.getByRole("dialog", { name: "子弹窗" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "子弹窗" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "父弹窗" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Tab 在弹窗内循环", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "打开弹窗" }));

    const name = screen.getByLabelText("名称");
    const close = screen.getByRole("button", { name: "关闭" });
    expect(name).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab();
    expect(name).toHaveFocus();
    await user.tab({ shift: true });
    expect(close).toHaveFocus();
  });
});
