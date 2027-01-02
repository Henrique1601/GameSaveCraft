import { useState } from "react";
import { CalendarClock, Play, Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { formatRelativeDate } from "../lib/format";
import type { ScheduledTaskConfig } from "../types";

interface ScheduledViewProps {
  tasks: ScheduledTaskConfig[];
  onRefresh: () => void;
  onToast: (type: "success" | "error" | "info", text: string) => void;
}

export function ScheduledView({ tasks, onRefresh, onToast }: ScheduledViewProps) {
  const [name, setName] = useState("Nightly Full Save Backup");
  const [scheduleType, setScheduleType] = useState("daily");
  const [timeHhmm, setTimeHhmm] = useState("22:00");
  const [intervalMinutes, setIntervalMinutes] = useState(60);

  const handleCreate = async () => {
    if (!name.trim()) return;
    try {
      await api.saveScheduledTask({
        id: "",
        name: name.trim(),
        enabled: true,
        schedule_type: scheduleType,
        time_hhmm: timeHhmm,
        interval_minutes: intervalMinutes,
        days_of_week: [],
        all_detected: true,
        game_ids: [],
        destination_dir: null,
        last_run_at: null,
      });
      onToast("success", `Scheduled task "${name.trim()}" saved!`);
      onRefresh();
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleToggle = async (t: ScheduledTaskConfig) => {
    try {
      await api.saveScheduledTask({ ...t, enabled: !t.enabled });
      onRefresh();
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleRunNow = async (t: ScheduledTaskConfig) => {
    try {
      const count = await api.runScheduledTaskNow(t.id);
      onToast("success", `Task "${t.name}" completed: ${count} backup(s) created.`);
      onRefresh();
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteScheduledTask(id);
      onToast("info", "Scheduled task removed.");
      onRefresh();
    } catch (err) {
      onToast("error", String(err));
    }
  };

  return (
    <div className="space-y-6 p-7">
      <div>
        <h2 className="text-2xl font-bold text-white">Scheduled Backups</h2>
        <p className="mt-1 text-sm text-slate-400">
          Automate background backups via Windows Task Scheduler (`schtasks.exe`) with headless execution.
        </p>
      </div>

      {/* Create Form */}
      <div className="rounded-2xl border border-[rgba(255,255,255,0.08)] bg-[#141417] p-5">
        <h3 className="mb-4 text-sm font-semibold text-white">Create Scheduled Task</h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Task name"
            className="rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] px-3 py-2 text-sm text-white outline-none focus:border-white/30 md:col-span-2"
          />
          <select
            value={scheduleType}
            onChange={(e) => setScheduleType(e.target.value)}
            className="rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] px-3 py-2 text-sm text-white outline-none"
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="hourly">Hourly</option>
            <option value="interval">Custom Interval</option>
          </select>
          {scheduleType === "interval" ? (
            <input
              type="number"
              min={15}
              value={intervalMinutes}
              onChange={(e) => setIntervalMinutes(Number(e.target.value))}
              className="rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] px-3 py-2 text-sm text-white outline-none"
            />
          ) : (
            <input
              type="time"
              value={timeHhmm}
              onChange={(e) => setTimeHhmm(e.target.value)}
              className="rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] px-3 py-2 text-sm text-white outline-none"
            />
          )}
        </div>
        <div className="mt-4 flex justify-end">
          <button
            onClick={handleCreate}
            className="flex items-center gap-1.5 rounded-xl bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-zinc-200"
          >
            <Plus className="h-4 w-4" /> Add Schedule
          </button>
        </div>
      </div>

      {/* Tasks List */}
      <div className="rounded-2xl border border-[rgba(255,255,255,0.08)] bg-[#141417] p-5">
        <h3 className="mb-3 text-sm font-semibold text-white">
          Configured Tasks ({tasks.length})
        </h3>
        {tasks.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-slate-500">
            <CalendarClock className="h-8 w-8 opacity-30" />
            <p className="text-sm">No scheduled tasks yet.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {tasks.map((t) => (
              <div
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0e0e10] px-4 py-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-white">{t.name}</span>
                    <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-200">
                      {t.schedule_type}
                    </span>
                    <span className="text-slate-400">
                      {t.schedule_type === "interval"
                        ? `every ${t.interval_minutes}m`
                        : `at ${t.time_hhmm}`}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    All detected games · Last run: {formatRelativeDate(t.last_run_at)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleToggle(t)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                      t.enabled
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-slate-700/40 text-slate-400"
                    }`}
                  >
                    {t.enabled ? "Enabled" : "Paused"}
                  </button>
                  <button
                    onClick={() => handleRunNow(t)}
                    className="flex items-center gap-1 rounded-lg bg-zinc-100 px-3 py-1.5 font-semibold text-zinc-950 hover:bg-zinc-200"
                  >
                    <Play className="h-3 w-3" /> Run Now
                  </button>
                  <button
                    onClick={() => handleDelete(t.id)}
                    className="rounded-lg border border-[rgba(255,255,255,0.08)] p-1.5 text-slate-400 hover:border-red-500/40 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
