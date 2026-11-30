import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import MarkdownPreview from "./MarkdownPreview";

it("预览标题、列表、任务、代码、引用和表格", () => {
  render(<MarkdownPreview content={'# 项目约定\n\n**重点**与*斜体*、~~删除~~和`x`\n\n- 文档\n- [x] 已完成\n\n> 团队共识\n\n```html\n<script>alert(1)</script>\n```\n\n| 名称 | 状态 |\n| --- | --- |\n| 团队 | 完成 |'} />);
  expect(screen.getByRole("heading", { name: "项目约定" })).toBeVisible();
  expect(screen.getByText("重点").tagName).toBe("STRONG");
  expect(screen.getByText("删除").tagName).toBe("DEL");
  expect(screen.getByRole("checkbox", { name: "已完成" })).toBeChecked();
  expect(screen.getByRole("table")).toBeVisible();
  expect(screen.getByText("<script>alert(1)</script>").tagName).toBe("CODE");
});
it("HTML和危险协议不能成为可执行节点，图片不自动加载", () => {
  const { container } = render(<MarkdownPreview content={'<img src=x onerror="alert(1)">\n\n[危险](javascript:alert) [伪装](data:text/html,x) [官网](https://example.com)\n\n![远程图片](https://example.com/a.png)\n\n<iframe src="x"></iframe>'} />);
  expect(container.querySelector("img,script,iframe")).toBeNull();
  expect(screen.getAllByRole("link")).toHaveLength(1);
  expect(screen.getByRole("link", { name: "官网" })).toHaveAttribute("href", "https://example.com/");
  expect(container.querySelector('[href^="javascript:"]')).toBeNull();
});
it("未闭合围栏代码仍按代码文本显示", () => {
  render(<MarkdownPreview content={'~~~txt\n# 不是标题\n[不是链接](javascript:alert)'} />);
  expect(screen.queryByRole("heading")).toBeNull();
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByText(/不是标题/).tagName).toBe("CODE");
});
