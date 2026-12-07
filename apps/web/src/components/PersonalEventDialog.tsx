import {
  createPersonalEvent,
  deletePersonalEvent,
  localInput,
  shiftDate,
  toUtc,
  updatePersonalEvent,
  DESCRIPTION_MAX,
  PERSONAL_LOCATION_MAX,
  TITLE_MAX,
  type EventScope,
  type PersonalEvent,
  type PersonalEventInput,
} from "@teamsync/shared";
import { useState } from "react";

import { useAction } from "../hooks/useWork";
import { useConfirm } from "./ConfirmDialog";
import { Modal } from "./Modal";

/** 个人日程编辑弹窗（CR-013）：默认以忙碌参与团队忙闲；CR-024 支持重复系列。 */
export default function PersonalEventDialog({
  zone,
  event,
  initialStart,
  initialEnd,
  onClose,
  onSaved,
}: {
  zone: string;
  event: PersonalEvent | null;
  initialStart?: string;
  initialEnd?: string;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const action = useAction();
  const { confirm, confirmDialog } = useConfirm();
  const [defaults] = useState(() => {
    const start = initialStart ?? new Date().toISOString();
    const end = initialEnd ?? new Date(Date.parse(start) + 3600000).toISOString();
    return { start, end };
  });
  const [repeat, setRepeat] = useState<"none" | "weekly" | "biweekly">("none");
  const [endMode, setEndMode] = useState<"count" | "until">("count");
  const [scope, setScope] = useState<EventScope>("this");
  const baseStart = localInput(event?.start_at ?? defaults.start, zone);
  const baseUntil = shiftDate(baseStart.slice(0, 10), 28);

  const remove = async () => {
    if (!event) return;
    if (
      !(await confirm({
        title: "删除个人事件",
        message: event.series_id
          ? "按当前选择的范围删除，删除后不可恢复。"
          : "删除后不可恢复。",
        confirmLabel: "删除",
        tone: "danger",
      }))
    ) {
      return;
    }
    await action.run(async () => {
      await deletePersonalEvent(event.id, event.series_id ? scope : "this");
      onClose();
      await onSaved();
    });
  };

  return (
    <>
    <Modal title={event ? "编辑个人事件" : "新建个人事件"} onClose={onClose}>
      <form
        className="work-form"
        onSubmit={submitEvent => {
          submitEvent.preventDefault();
          const form = new FormData(submitEvent.currentTarget);
          const allDay = form.get("all_day") === "on";
          const startLocal = String(form.get("start"));
          const endLocal = String(form.get("end"));
          const start = allDay ? toUtc(`${startLocal}T00:00`, zone) : toUtc(startLocal, zone);
          const end = allDay ? toUtc(`${shiftDate(endLocal, 1)}T00:00`, zone) : toUtc(endLocal, zone);
          const data: PersonalEventInput = {
            title: String(form.get("title")),
            description: String(form.get("description")) || null,
            location: String(form.get("location")) || null,
            start_at: start,
            end_at: end,
            all_day: allDay,
            share_busy: true,
          };
          void action
            .run(async () => {
              if (event) {
                await updatePersonalEvent(event.id, {
                  ...data,
                  ...(event.series_id ? {scope} : {}),
                });
              } else {
                await createPersonalEvent({
                  ...data,
                  ...(repeat === "none"
                    ? {}
                    : {
                        recurrence: {
                          frequency: repeat,
                          ...(endMode === "count"
                            ? {count: Number(form.get("repeatCount"))}
                            : {until: String(form.get("repeatUntil"))}),
                        },
                      }),
                });
              }
              onClose();
              await onSaved();
            })
            .catch(() => {});
        }}
      >
        {event?.series_id ? (
          <label>
            修改范围
            <select
              name="scope"
              value={scope}
              onChange={e => setScope(e.target.value as EventScope)}
            >
              <option value="this">仅此事件</option>
              <option value="future">此次及以后（未开始）</option>
              <option value="all">全部未来事件（未开始）</option>
            </select>
          </label>
        ) : null}
        {!event ? (
          <>
            <label>
              重复规则
              <select value={repeat} onChange={e => setRepeat(e.target.value as typeof repeat)}>
                <option value="none">不重复</option>
                <option value="weekly">每周</option>
                <option value="biweekly">每双周</option>
              </select>
            </label>
            {repeat !== "none" ? (
              <>
                <label>
                  重复结束条件
                  <select
                    value={endMode}
                    onChange={e => setEndMode(e.target.value as typeof endMode)}
                  >
                    <option value="count">按次数</option>
                    <option value="until">按结束日期</option>
                  </select>
                </label>
                {endMode === "count" ? (
                  <label>
                    重复次数
                    <input
                      type="number"
                      name="repeatCount"
                      min={1}
                      max={52}
                      defaultValue={4}
                      required
                    />
                  </label>
                ) : (
                  <label>
                    重复结束日期
                    <input type="date" name="repeatUntil" defaultValue={baseUntil} required />
                  </label>
                )}
                <p className="muted">
                  最多 52 次且一年内；按你的时区保持钟点，每次都是独立事件。
                </p>
              </>
            ) : null}
          </>
        ) : null}
        <label>
          标题
          <input name="title" maxLength={TITLE_MAX} defaultValue={event?.title} required autoFocus />
        </label>
        <label>
          开始时间
          <input
            name="start"
            type="datetime-local"
            defaultValue={baseStart}
            required
          />
        </label>
        <label>
          结束时间
          <input
            name="end"
            type="datetime-local"
            defaultValue={localInput(event?.end_at ?? defaults.end, zone)}
            required
          />
        </label>
        <label className="checkbox-row">
          <input name="all_day" type="checkbox" defaultChecked={event?.all_day} />
          全天（按你的时区 00:00 到次日 00:00）
        </label>
        <label>
          地点
          <input name="location" maxLength={PERSONAL_LOCATION_MAX} defaultValue={event?.location ?? ""} />
        </label>
        <label>
          描述
          <textarea name="description" maxLength={DESCRIPTION_MAX} defaultValue={event?.description ?? ""} />
        </label>
        <p className="muted">
          个人日程默认以“忙碌”参与团队忙闲；队友只看到“姓名：私密活动”的时间段，看不到标题。
        </p>
        <div className="panel-actions">
          <button className="btn btn-primary" disabled={action.pending}>
            保存
          </button>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            取消
          </button>
          {event ? (
            <button type="button" className="btn btn-danger" disabled={action.pending} onClick={() => void remove().catch(() => {})}>
              删除
            </button>
          ) : null}
        </div>
      </form>
    </Modal>
    {confirmDialog}
    </>
  );
}
