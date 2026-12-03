import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchInbox, logout } from "@teamsync/shared";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";

import { Avatar } from "./Avatar";
import { Icon } from "./Icon";
import AiAssistant from "./AiAssistant";
import LiveStatus from "./LiveStatus";
import { useMe, useTeam } from "../hooks/useSession";
import { ROLE_LABELS } from "../lib/copy";
import { COLORS } from "../lib/tokens";
import { buildNavigation, pageLabel, pageTitle } from "../lib/navigation";

export function AppShell() {
  const [aiVisible, setAiVisible] = useState(() => localStorage.getItem("teamsync.ai.hidden") !== "true");
  const toggleAi = () => setAiVisible(prev => { localStorage.setItem("teamsync.ai.hidden", String(prev)); return !prev; });
  const me = useMe();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // 通知角标 = 待处理数（合并收件箱后唯一来源）：离开页面也要更新，因此轮询。
  const inbox = useQuery({ queryKey: ["inbox"], queryFn: fetchInbox, refetchInterval: 60000 });
  // 接口失败或返回不完整时不能影响整个外壳渲染。
  const inboxTotal = inbox.data?.total ?? 0;
  const unackedAnnouncements = inbox.data?.counts?.announcements ?? 0;

  const match = location.pathname.match(/^\/app\/teams\/(\d+)/);
  const teamId = match ? Number(match[1]) : 0;
  const team = useTeam(teamId).data;
  const label = pageLabel(location.pathname);
  const { team: teamItems, account: accountItems } = buildNavigation(teamId, {
    unacked: unackedAnnouncements,
    inbox: inboxTotal,
  });
  const avatarUser = me.data ? { name: me.data.display_name, color: me.data.avatar_color, url: me.data.avatar_url } : null;

  useEffect(() => {
    document.title = pageTitle(location.pathname, team?.name);
  }, [location.pathname, team?.name]);

  const closeSidebar = () => setSidebarOpen(false);

  const handleLogout = async () => {
    await logout();
    queryClient.clear();
    navigate("/login", { replace: true });
  };

  return (
    <div className="app-shell">
      {sidebarOpen ? (
        <button
          type="button"
          className="sidebar-scrim"
          aria-label="关闭菜单"
          onClick={() => setSidebarOpen(false)}
        />
      ) : null}

      <aside className={`app-sidebar${sidebarOpen ? " open" : ""}`} aria-label="主导航">
        <Link to="/app" className="sidebar-brand" onClick={closeSidebar}>
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span className="brand-text">
            <strong>同频</strong>
            <small>TeamSync</small>
          </span>
        </Link>

        <Link to="/app" className="sidebar-team" aria-label="切换团队" onClick={closeSidebar}>
          <span className="team-avatar" aria-hidden="true">
            {team ? (Array.from(team.name)[0] ?? "团") : "团"}
          </span>
          <span className="team-info">
            <strong>{team?.name ?? "选择团队"}</strong>
            <small>
              {team ? `团队空间 · ${team.member_count} 位成员` : "创建或加入一个团队"}
            </small>
            {team ? <span className="invite-code">{team.invite_code}</span> : null}
          </span>
          <Icon name="chevron-down" />
        </Link>

        <nav className="side-nav" aria-label="工作台导航">
          {teamItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={closeSidebar}
              className={({ isActive }) => `side-nav-item${isActive ? " active" : ""}`}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.badge ? <span className="nav-badge" aria-label={`${item.badge} 条待处理`}>{item.badge}</span> : null}
            </NavLink>
          ))}
        </nav>

        <div className="side-nav-section">
          <p className="side-nav-label">账户</p>
          <nav className="side-nav" aria-label="账户导航">
            {accountItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={closeSidebar}
                className={({ isActive }) => `side-nav-item${isActive ? " active" : ""}`}
              >
                <Icon name={item.icon} />
                <span>{item.label}</span>
                {item.badge ? <span className="nav-badge" aria-label={`${item.badge} 条待处理`}>{item.badge}</span> : null}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="sidebar-spacer" />

        <div className="sidebar-user">
          <Avatar className="avatar" {...(avatarUser ?? { name: "", color: COLORS.brand })} />
          <span className="user-meta">
            <strong className="header-name" title={me.data?.username}>
              {me.data?.display_name ?? (me.isPending ? "加载中…" : "未登录")}
            </strong>
            <small>
              {team ? ROLE_LABELS[team.my_role] : "成员"}
            </small>
          </span>
          <button type="button" className="icon-btn" onClick={handleLogout} aria-label="退出" title="退出">
            <Icon name="logout" />
          </button>
        </div>
      </aside>

      {aiVisible && <AiAssistant currentTeamId={teamId} onHide={toggleAi} />}
      <div className="app-body">
        <header className="app-topbar">
          <button
            type="button"
            className="icon-btn mobile-menu"
            aria-label={sidebarOpen ? "关闭菜单" : "打开菜单"}
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen((open) => !open)}
          >
            <Icon name={sidebarOpen ? "close" : "menu"} />
          </button>
          <div className="breadcrumb">
            <span>{/^\/app\/me\//.test(location.pathname) ? "个人空间" : (team?.name ?? "我的团队")}</span>
            <Icon name="chevron-right" />
            <strong>{label}</strong>
          </div>
          <div className="topbar-actions">
            <button type="button" className="btn btn-ghost" onClick={toggleAi}>{aiVisible ? "隐藏 AI" : "显示 AI 助手"}</button>
            <LiveStatus />
            <Link to="/app/profile" className="topbar-user" aria-label="账户" onClick={closeSidebar}>
              <Avatar className="avatar" {...(avatarUser ?? { name: "", color: COLORS.brand })} />
            </Link>
          </div>
        </header>

        <main className="app-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
