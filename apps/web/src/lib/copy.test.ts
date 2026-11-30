import { describe, expect, it } from "vitest";

import { ROLE_LABELS, RSVP_LABELS, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from "./copy";

describe("共享文案", () => {
  it("角色/状态/RSVP 只有一套写法", () => {
    expect(ROLE_LABELS).toEqual({ owner: "Owner", admin: "管理员", member: "成员" });
    expect(TASK_STATUS_LABELS).toEqual({ todo: "待办", doing: "进行中", done: "已完成" });
    expect(TASK_PRIORITY_LABELS).toEqual({ low: "低", normal: "普通", high: "高" });
    expect(RSVP_LABELS).toEqual({
      pending: "待回应",
      accepted: "接受",
      tentative: "待定",
      declined: "拒绝",
    });
  });
});
