import { useQuery } from "@tanstack/react-query";
import {
  calendarDate,
  calendarUtc,
  dateRange,
  listAgenda,
  listPersonalEvents,
  localInput,
  shiftDate,
  toUtc,
  userTimeZone,
} from "@teamsync/shared";
import { format, getDay, parse, startOfWeek } from "date-fns";
import { zhCN } from "date-fns/locale";
import { useMemo, useState } from "react";
import { Calendar, dateFnsLocalizer } from "react-big-calendar";
import "react-big-calendar/lib/css/react-big-calendar.css";
import { useNavigate } from "react-router-dom";

import CalendarTimeline from "../components/CalendarTimeline";
import CalendarViewSwitcher from "../components/CalendarViewSwitcher";
import PersonalEventDialog from "../components/PersonalEventDialog";
import PersonalTaskList from "../components/PersonalTaskList";
import { useMe } from "../hooks/useSession";
import { friendlyMessage } from "../lib/errors";
import {
  groupTasksByDay,
  PERSONAL_COLORS,
  toPersonalItems,
  type PersonalItem,
} from "../lib/personalItems";
import { useToast } from "../lib/toast";
import { COLORS } from "../lib/tokens";
import type { PersonalEvent } from "@teamsync/shared";
import type { CSSProperties } from "react";

const localizer = dateFnsLocalizer({
  format,
  parse,
  startOfWeek: (d: Date) => startOfWeek(d, { weekStartsOn: 1 }),
  getDay,
  locales: { "zh-CN": zhCN },
});

type PersonalView = "month" | "week" | "tasks";

const VIEW_OPTIONS: { value: PersonalView; label: string }[] = [
  { value: "month", label: "月" },
  { value: "week", label: "周" },
  { value: "tasks", label: "任务清单" },
];

const STORAGE_KEY = "teamsync.my-calendar.ui";

interface StoredState {
  view: PersonalView;
  date: string;
}

function readState(): Partial<StoredState> | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredState>;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export default function PersonalCalendarPage() {
  const saved = useMemo(() => readState(), []);
  const me = useMe().data;
  // 个人日历跨团队：按用户时区展示；me 尚未返回时先用浏览器时区兜底。
  const zone = me?.timezone || userTimeZone();
  const [view, setView] = useState<PersonalView>(() =>
    saved?.view === "month" || saved?.view === "tasks" ? saved.view : "week",
  );
  // 记住的日期优先；没有时按当前 zone 推导“今天”。zone 在 me 返回后会变化，
  // 用派生值而不是 effect 回写，避免 setState-in-effect 和初始日期错位。
  const [date, setDate] = useState<string | null>(() => saved?.date ?? null);
  const currentDate = date ?? localInput(new Date().toISOString(), zone).slice(0, 10);
  const [editing, setEditing] = useState<PersonalEvent | "new" | null>(null);
  const [newStart, setNewStart] = useState<string | undefined>();

  const days = dateRange(currentDate, view === "month" ? "month" : "week");
  const from = toUtc(`${days[0]}T00:00`, zone);
  const to = toUtc(`${shiftDate(days[days.length - 1], 1)}T00:00`, zone);
  const agenda = useQuery({
    queryKey: ["agenda", from, to],
    queryFn: () => listAgenda(from, to),
  });
  // 编辑个人事件需要完整对象；/me/agenda 只返回展示字段，description/color 走 /me/calendar。
  const personalEvents = useQuery({
    queryKey: ["personal", "cross", from, to],
    queryFn: () => listPersonalEvents(from, to),
    staleTime: 30_000,
  });
  const { notify } = useToast();

  const remember = (nextView: PersonalView, nextDate: string) => {
    setView(nextView);
    setDate(nextDate);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ view: nextView, date: nextDate }));
    } catch {
      /* storage 不可用时只影响记忆 */
    }
  };

  const items = useMemo(() => toPersonalItems(agenda.data), [agenda.data]);

  const withDates = useMemo(
    () =>
      items.map(item => {
        if (item.kind === "task") {
          // 任务只占截止日一个“全天”格；不要用 due_at + 24h，否则 23:00 截止会跨两天。
          const day = localInput(item.start, zone).slice(0, 10);
          return {
            ...item,
            startDate: new Date(`${day}T00:00`),
            endDate: new Date(`${shiftDate(day, 1)}T00:00`),
            allDay: true,
          };
        }
        return {
          ...item,
          // 与团队日历一致：把 UTC 映射成用户时区的墙上时间，避免随浏览器时区漂移。
          startDate: calendarDate(item.start, zone),
          endDate: calendarDate(item.end, zone),
          allDay: item.allDay,
        };
      }),
    [items, zone],
  );

  const timelineItems = useMemo(
    () =>
      withDates.map(item => ({
        id: item.id,
        title: item.title,
        label: item.title,
        start: item.startDate,
        end: item.endDate,
        allDay: item.allDay,
        color: PERSONAL_COLORS[item.urgency],
        item,
      })),
    [withDates],
  );

  const taskGroups = useMemo(
    () => groupTasksByDay(agenda.data, iso => localInput(iso, zone).slice(0, 10)),
    [agenda.data, zone],
  );

  const shift = (delta: number) => {
    const base = view === "month" ? currentDate : days[0];
    remember(view, shiftDate(base, delta * (view === "month" ? 28 : 7)));
  };

  const goToday = () => remember(view, localInput(new Date().toISOString(), zone).slice(0, 10));
  const navigate = useNavigate();

  const openPersonalEvent = async (eventId: number) => {
    let original = personalEvents.data?.items.find(event => event.id === eventId);
    if (!original) {
      const result = await personalEvents.refetch();
      original = result.data?.items.find(event => event.id === eventId);
    }
    if (original) {
      setEditing(original);
      return;
    }
    notify("无法加载个人事件，请刷新后重试", { tone: "error" });
  };

  const onSelect = (item: PersonalItem) => {
    if (item.kind === "task" && item.task) {
      navigate(`/app/teams/${item.task.team_id}/tasks?task=${item.task.id}`);
      return;
    }
    if (item.event?.kind === "team_event" && item.event.team_id) {
      navigate(`/app/teams/${item.event.team_id}/events/${item.event.source_id}`);
      return;
    }
    if (item.event?.kind === "personal") {
      void openPersonalEvent(item.event.source_id);
    }
  };

  const legend = (
    <p className="personal-calendar-legend" aria-label="颜色说明">
      <span style={{ "--legend": PERSONAL_COLORS.urgent } as CSSProperties}>红：紧急（2 小时内 / 逾期）</span>
      <span style={{ "--legend": PERSONAL_COLORS.pending } as CSSProperties}>蓝：活动待回应</span>
      <span style={{ "--legend": PERSONAL_COLORS.normal } as CSSProperties}>绿：正常</span>
    </p>
  );

  return (
    <section className="panel personal-calendar-page">
      <div className="page-head compact">
        <div>
          <p className="eyebrow">个人空间</p>
          <h1>我的日程</h1>
          <p className="muted">
            这里只有「我的」内容：个人日程、我参加或待回应的团队活动、指派给我的任务。
          </p>
        </div>
        <div className="panel-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setEditing("new")}>
            新建个人事件
          </button>
        </div>
      </div>

      <div className="calendar-filterbar">
        <button type="button" className="icon-btn" aria-label="上一页" onClick={() => shift(-1)}>
          <span aria-hidden="true">‹</span>
        </button>
        <button type="button" className="btn btn-secondary" onClick={goToday}>
          今天
        </button>
        <button type="button" className="icon-btn" aria-label="下一页" onClick={() => shift(1)}>
          <span aria-hidden="true">›</span>
        </button>
        <CalendarViewSwitcher value={view} options={VIEW_OPTIONS} onChange={next => remember(next, currentDate)} />
        {legend}
      </div>

      {agenda.isError ? (
        <p role="alert" className="calendar-error">
          {friendlyMessage(agenda.error)}{" "}
          <button className="btn btn-sm btn-secondary" onClick={() => void agenda.refetch()}>
            重试
          </button>
        </p>
      ) : null}
      {agenda.isPending ? <p>我的日程加载中…</p> : null}

      {view === "tasks" ? (
        <PersonalTaskList groups={taskGroups} zone={zone} />
      ) : view === "month" ? (
        <div className="calendar-scroll view-month">
          <Calendar
            localizer={localizer}
            culture="zh-CN"
            date={new Date(`${currentDate}T12:00`)}
            view="month"
            views={["month"]}
            events={withDates.map(item => ({ ...item, start: item.startDate, end: item.endDate, color: PERSONAL_COLORS[item.urgency] }))}
            startAccessor="start"
            endAccessor="end"
            selectable
            toolbar={false}
            onNavigate={d => remember("month", format(d, "yyyy-MM-dd"))}
            onView={() => undefined}
            onSelectSlot={slot => {
              setNewStart(calendarUtc(slot.start, zone));
              setEditing("new");
            }}
            onSelectEvent={event => onSelect((event as unknown as { item: PersonalItem }).item ?? (event as unknown as PersonalItem))}
            eventPropGetter={event => {
              const color = (event as unknown as { color: string }).color;
              return {
                style: {
                  backgroundColor: `color-mix(in srgb, ${color} 12%, white)`,
                  borderColor: `color-mix(in srgb, ${color} 35%, white)`,
                  borderLeft: `3px solid ${color}`,
                  color: COLORS.ink,
                },
              };
            }}
            messages={{
              today: "今天",
              previous: "上一页",
              next: "下一页",
              month: "月",
              date: "日期",
              event: "安排",
              allDay: "全天",
              noEventsInRange: "这个月没有安排",
              showMore: n => `另 ${n} 项`,
            }}
            style={{ height: 700 }}
          />
        </div>
      ) : (
        <div className="calendar-scroll view-week">
          <CalendarTimeline
            days={days}
            items={timelineItems as unknown as (PersonalItem & { start: Date; end: Date; allDay: boolean; color: string })[]}
            today={localInput(new Date().toISOString(), zone).slice(0, 10)}
            onSelect={item => onSelect((item as unknown as { item: PersonalItem }).item)}
            onCreate={start => {
              setNewStart(calendarUtc(start, zone));
              setEditing("new");
            }}
            storageKey="personal"
          />
        </div>
      )}

      {editing ? (
        <PersonalEventDialog
          zone={zone}
          event={editing === "new" ? null : editing}
          initialStart={newStart}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            await Promise.all([agenda.refetch(), personalEvents.refetch()]);
          }}
        />
      ) : null}
    </section>
  );
}
