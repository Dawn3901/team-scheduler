import type { Rsvp, Task, TeamRole } from "@teamsync/shared";

/**
 * 跨页面复用的产品文案。
 * 只收口“同一概念多页面出现”的标签；页面内一次性长文案仍留在页面里。
 */
export const ROLE_LABELS: Record<TeamRole, string> = {
  owner: "Owner",
  admin: "管理员",
  member: "成员",
};

export const TASK_STATUS_LABELS: Record<Task["status"], string> = {
  todo: "待办",
  doing: "进行中",
  done: "已完成",
};

export const TASK_PRIORITY_LABELS: Record<Task["priority"], string> = {
  low: "低",
  normal: "普通",
  high: "高",
};

export const RSVP_LABELS: Record<Rsvp, string> = {
  pending: "待回应",
  accepted: "接受",
  tentative: "待定",
  declined: "拒绝",
};
