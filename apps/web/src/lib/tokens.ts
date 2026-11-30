/**
 * 前端语义色与紧急度阈值。
 * 组件只引用这里的 token，不再各写一份 #dc2626 / 24h / 3d / 2h。
 * 颜色语义仍按 CAL-6/CR-012：颜色只表达“我要不要处理”，不表示创建者。
 */
export const COLORS = {
  brand: "#4f46e5",
  ink: "#111827",
  onDark: "#ffffff",
  urgent: "#dc2626",
  soon: "#eab308",
  normal: "#16a34a",
  info: "#2563eb",
  private: "#6b7280",
  done: "#94a3b8",
  surface: "#ffffff",
  border: "#cbd5e1",
  mutedBlock: "#64748b",
  memberPalette: ["#6366f1", "#0f9f8f", "#d97706", "#db2777", "#2563eb"],
  dependency: {
    done: "#dcfce7",
    blocked: "#fff1e6",
    idle: "#eef2ff",
    border: "#94a3b8",
    arrow: "#64748b",
  },
} as const;

export const URGENCY = {
  /** 任务：逾期或 24 小时内截止 = 紧急。 */
  taskUrgentMs: 24 * 60 * 60 * 1000,
  /** 任务：3 天内截止 = 临近。 */
  taskSoonMs: 72 * 60 * 60 * 1000,
  /** 个人事件：进行中或 2 小时内开始 = 紧急。 */
  personalEventUrgentMs: 2 * 60 * 60 * 1000,
} as const;
