import { describe, expect, it } from "vitest";

import { buildNavigation, pageLabel, pageTitle } from "./navigation";

describe("navigation", () => {
  it("面包屑与侧栏共用同一份标签", () => {
    expect(pageLabel("/app/teams/3/calendar")).toBe("团队日历");
    expect(pageLabel("/app/teams/3/resources")).toBe("资源空间");
    expect(pageLabel("/app/teams/3/events/12")).toBe("活动详情");
    expect(pageLabel("/app/me/calendar")).toBe("我的日程");
    expect(pageLabel("/app/teams/3/unknown")).toBe("我的团队");
  });

  it("浏览器标题由路由标签和团队名生成", () => {
    expect(pageTitle("/app/teams/3/calendar", "产品组")).toBe("团队日历 · 产品组");
    expect(pageTitle("/app/me/calendar")).toBe("我的日程 · 同频");
  });

  it("团队/账户分区与角标只在一处生成", () => {
    const { team, account } = buildNavigation(3, { unacked: 2, inbox: 5 });

    expect(team.map((item) => item.label)).toEqual([
      "团队日历",
      "任务看板",
      "团队通告",
      "资源空间",
      "团队成员",
      "团队设置",
    ]);
    expect(team.find((item) => item.label === "团队通告")?.badge).toBe(2);
    expect(account.find((item) => item.label === "通知")?.badge).toBe(5);
    expect(account.some((item) => item.label === "团队设置")).toBe(false);

    const noTeam = buildNavigation(0, { unacked: 0, inbox: 0 });
    expect(noTeam.team).toHaveLength(1);
    expect(noTeam.team[0]).toMatchObject({ to: "/app", end: true, label: "我的团队" });
  });
});
