import type { Paginated } from "../types";
import { request } from "./client";
import type { EventScope, Recurrence } from "./work";

/** CR-002 / CAL-9：用户级个人日历；只对当前 token 的 owner 可见。 */
export interface PersonalEvent {
  id: number;
  /** CR-024：重复系列实例；普通事件为 null。 */
  series_id?: number | null; original_start?: string | null;
  series_count?: number; affected_count?: number;
  title: string; description: string | null;
  start_at: string; end_at: string; all_day: boolean;
  location: string | null; color: string | null; share_busy: boolean; updated_at: string;
}
export interface PersonalEventInput {
  title: string; description?: string | null; start_at: string; end_at: string;
  all_day: boolean; location?: string | null; color?: string | null; share_busy: boolean;
  /** CR-024：新建时的重复规则；编辑时由 scope 控制范围。 */
  recurrence?: Recurrence;
}

export const listPersonalEvents = (from: string, to: string) =>
  request<Paginated<PersonalEvent>>(`/me/calendar?${new URLSearchParams({ from, to })}`);
export const createPersonalEvent = (data: PersonalEventInput) =>
  request<PersonalEvent>("/me/events", { method: "POST", body: JSON.stringify(data) });
export const updatePersonalEvent = (
  id: number,
  data: Partial<PersonalEventInput> & { scope?: EventScope },
) =>
  request<PersonalEvent>(`/me/events/${id}`, { method: "PATCH", body: JSON.stringify(data) });
export const deletePersonalEvent = (id: number, scope: EventScope = "this") =>
  request<void>(`/me/events/${id}?scope=${scope}`, { method: "DELETE" });

/** CR-011：跨团队“我参加的团队活动”只读视图（attending=已接受/待定，invites=待回应）。 */
export interface MyTeamEvent {
  id: number; team_id: number; team_name: string; title: string;
  start_at: string; end_at: string; all_day: boolean; location: string | null;
  visibility: "team" | "private"; my_response: "pending" | "accepted" | "declined" | "tentative";
  needs_confirmation: boolean; local_date: string;
  /** 与活动 ISO 同格式的规范化时间，供前端去重比较。 */
  start_key?: string | null; end_key?: string | null;
}
export interface MyTeamEvents {
  attending: MyTeamEvent[]; invites: MyTeamEvent[];
}

export const listMyTeamEvents = (from: string, to: string) =>
  request<MyTeamEvents>(`/me/team-events?${new URLSearchParams({ from, to })}`);

/** CR-012：跨团队指派给我的未完成任务（只读）。 */
export interface MyTask {
  id: number; team_id: number; team_name: string; title: string;
  status: "todo" | "doing"; priority: "low" | "normal" | "high";
  due_at: string; overdue: boolean;
}
export interface MyTasks {
  overdue: MyTask[]; upcoming: MyTask[];
}

export const listMyTasks = () => request<MyTasks>("/me/tasks");

/** CR-013：个人日历聚合议程（个人事件 + 我参加的团队活动 + 我的任务）。 */
export interface AgendaEvent {
  id: string; source_id: number; kind: "personal" | "team_event"; title: string;
  start_at: string; end_at: string; all_day: boolean; location: string | null;
  team_id: number | null; team_name: string | null;
  my_response: "pending" | "accepted" | "declined" | "tentative" | null;
  needs_confirmation: boolean; status: "confirmed" | "cancelled";
}
export interface Agenda {
  from: string; to: string; events: AgendaEvent[]; tasks: MyTask[];
}
export const listAgenda = (from: string, to: string) =>
  request<Agenda>(`/me/agenda?${new URLSearchParams({ from, to })}`);
