import type { IconName } from "../components/Icon";

/**
 * 侧栏与面包屑共用同一份导航标签，避免导航、面包屑、页面标题三处各写一遍。
 * 页面标题（h1/h2）仍由页面自己决定，这里只负责“到哪里”和“叫什么”。
 */
export interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  end?: boolean;
  badge?: number;
}

const PAGE_LABELS: Record<string, string> = {
  calendar: "团队日历",
  tasks: "任务看板",
  members: "团队成员",
  settings: "团队设置",
  announcements: "团队通告",
  resources: "资源空间",
  events: "活动详情",
  notifications: "通知",
  profile: "个人资料",
  tutorial: "新手教程",
  about: "关于",
  me: "我的日程",
  fallback: "我的团队",
};

export function pageTitle(pathname: string, teamName?: string | null): string {
  return `${pageLabel(pathname)} · ${teamName || "同频"}`;
}

export function pageLabel(pathname: string): string {
  if (pathname.includes("/resources")) return PAGE_LABELS.resources;
  if (/\/events\/\d+/.test(pathname)) return PAGE_LABELS.events;
  // 个人空间路由 /app/me/calendar 的末段是 calendar，不能命中“团队日历”。
  if (/^\/app\/me\//.test(pathname)) return PAGE_LABELS.me;
  const segment = pathname.split("/").filter(Boolean).at(-1) ?? "";
  return PAGE_LABELS[segment] ?? PAGE_LABELS.fallback;
}

interface Badges {
  unacked: number;
  inbox: number;
}

export function buildNavigation(
  teamId: number,
  badges: Badges,
): { team: NavItem[]; account: NavItem[] } {
  const items: NavItem[] = teamId
    ? [
        { to: `/app/teams/${teamId}/calendar`, label: "团队日历", icon: "calendar" },
        { to: `/app/teams/${teamId}/tasks`, label: "任务看板", icon: "tasks" },
        {
          to: `/app/teams/${teamId}/announcements`,
          label: "团队通告",
          icon: "bell",
          badge: badges.unacked,
        },
        { to: `/app/teams/${teamId}/resources`, label: "资源空间", icon: "document" },
        { to: `/app/teams/${teamId}/members`, label: "团队成员", icon: "users" },
        { to: `/app/teams/${teamId}/settings`, label: "团队设置", icon: "settings" },
        { to: "/app/notifications", label: "通知", icon: "bell", badge: badges.inbox },
        { to: "/app/profile", label: "个人资料", icon: "user" },
        { to: "/app/me/calendar", label: "我的日程", icon: "user" },
        { to: "/app/tutorial", label: "新手教程", icon: "help" },
        { to: "/app/about", label: "关于", icon: "info" },
      ]
    : [
        { to: "/app", label: "我的团队", icon: "users", end: true },
        { to: "/app/notifications", label: "通知", icon: "bell", badge: badges.inbox },
        { to: "/app/me/calendar", label: "我的日程", icon: "calendar" },
        { to: "/app/profile", label: "个人资料", icon: "user" },
        { to: "/app/tutorial", label: "新手教程", icon: "help" },
        { to: "/app/about", label: "关于", icon: "info" },
      ];

  // 按路由归属分区，而不是按数组下标：团队路由永远留在“团队”区。
  const inTeamSection = (item: NavItem) =>
    teamId ? item.to.startsWith(`/app/teams/${teamId}`) : item.to === "/app";

  return {
    team: items.filter(inTeamSection),
    account: items.filter((item) => !inTeamSection(item)),
  };
}
