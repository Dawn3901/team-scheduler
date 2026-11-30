import { describe, expect, it } from "vitest";

import { CALENDAR_COLORS } from "./calendarColors";
import { PERSONAL_COLORS } from "./personalItems";
import { COLORS, URGENCY } from "./tokens";

describe("设计 token", () => {
  it("团队日历与个人日历共享同一语义色", () => {
    expect(CALENDAR_COLORS.attending).toBe(COLORS.info);
    expect(PERSONAL_COLORS.pending).toBe(COLORS.info);
    expect(CALENDAR_COLORS.taskUrgent).toBe(PERSONAL_COLORS.urgent);
    expect(CALENDAR_COLORS.notAttending).toBe(PERSONAL_COLORS.normal);
  });

  it("紧急度阈值只有一套", () => {
    expect(URGENCY.taskUrgentMs).toBe(24 * 60 * 60 * 1000);
    expect(URGENCY.taskSoonMs).toBe(72 * 60 * 60 * 1000);
    expect(URGENCY.personalEventUrgentMs).toBe(2 * 60 * 60 * 1000);
  });
});
