import { useQuery } from "@tanstack/react-query";
import { changeRole, listMembers, localInput, removeMember } from "@teamsync/shared";
import { useParams } from "react-router-dom";
import { useTeam } from "../hooks/useSession";
import { useAction } from "../hooks/useWork";
import { Avatar } from "../components/Avatar";
import { useConfirm } from "../components/ConfirmDialog";
import { RoleBadge } from "../components/RoleBadge";
import { friendlyMessage } from "../lib/errors";

export default function MembersPage() {
  const id = Number(useParams().teamId);
  const team = useTeam(id).data;
  const zone = team?.timezone || "Asia/Shanghai";
  const members = useQuery({queryKey: ["members", id], queryFn: () => listMembers(id)});
  const action = useAction();
  const { confirm, confirmDialog } = useConfirm();

  const remove = async (userId: number, name: string) => {
    if (!(await confirm({ title: "移除成员", message: `确定移除 ${name}？未完成任务将待重新指派。`, confirmLabel: "移除", tone: "danger" }))) return;
    void action.run(() => removeMember(id, userId)).catch(() => {});
  };

  return <section className="panel members-panel">
    <div className="page-head compact">
      <div>
        <p className="eyebrow">团队空间</p>
        <h1>团队成员</h1>
        <p className="muted">{members.data?.items.length ?? 0} 位成员 · 管理角色与邀请码加入</p>
      </div>
    </div>
    {members.isError && <p role="alert">{friendlyMessage(members.error)}</p>}
    {members.isPending && <p>成员加载中…</p>}
    <div className="member-grid">
      {members.data?.items.map(m => <article className="member-card" key={m.user_id}>
        <Avatar className="member-avatar" name={m.display_name} url={m.avatar_url} />
        <div className="member-main">
          <div className="member-name"><strong>{m.display_name}</strong><RoleBadge role={m.role} /></div>
          <p className="muted">加入于 {localInput(m.joined_at, zone).slice(0,10)}</p>
        </div>
        <div className="member-actions">
          {team?.my_role === "owner" && m.role !== "owner" && <button className="btn btn-secondary btn-sm" disabled={action.pending} onClick={() => void action.run(() => changeRole(id, m.user_id, m.role === "admin" ? "member" : "admin")).catch(() => {})}>{m.role === "admin" ? "取消管理员" : "设为管理员"}</button>}
          {team?.my_role !== "member" && m.role !== "owner" && <button className="btn btn-ghost btn-sm" disabled={action.pending} onClick={() => void remove(m.user_id, m.display_name)}>移除</button>}
        </div>
      </article>)}
    </div>
    {members.isError && <button className="btn btn-secondary" onClick={() => void members.refetch()}>重试</button>}
    {confirmDialog}
  </section>;
}
