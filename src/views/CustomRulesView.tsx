import { useState } from "react";
import { FileCode2, Plus, Save, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import type { GameRule } from "../types";

interface CustomRulesViewProps {
  rules: GameRule[];
  onRefresh: () => void;
  onToast: (type: "success" | "error" | "info", text: string) => void;
}

const VAR_CHIPS = [
  "%APPDATA%",
  "%LOCALAPPDATA%",
  "%DOCUMENTS%",
  "%USERPROFILE%",
  "%STEAM_USERDATA%",
];

export function CustomRulesView({ rules, onRefresh, onToast }: CustomRulesViewProps) {
  const [name, setName] = useState("");
  const [dirPath, setDirPath] = useState("%APPDATA%\\");
  const [regKey, setRegKey] = useState("");
  const [backupWarning, setBackupWarning] = useState("");

  const handleSave = async () => {
    if (!name.trim() || !dirPath.trim()) {
      onToast("error", "Enter a game name and at least one directory path.");
      return;
    }

    const registry_keys = [];
    if (regKey.trim() && regKey.includes("\\")) {
      const idx = regKey.indexOf("\\");
      registry_keys.push({
        hive: regKey.slice(0, idx).toUpperCase(),
        key_path: regKey.slice(idx + 1),
        values: [],
      });
    }

    try {
      await api.saveCustomRule({
        id: "",
        name: name.trim(),
        is_official: false,
        store_tags: ["Custom"],
        directories: [
          {
            path_template: dirPath.trim(),
            include_globs: [],
            exclude_globs: [],
            recursive: true,
          },
        ],
        registry_keys,
        backup_warning: backupWarning.trim() || null,
        restore_warning: null,
        install_dir: null,
      });
      onToast("success", `Custom rule saved for "${name.trim()}"!`);
      setName("");
      setDirPath("%APPDATA%\\");
      setRegKey("");
      setBackupWarning("");
      onRefresh();
    } catch (err) {
      onToast("error", String(err));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteCustomRule(id);
      onToast("info", "Custom rule removed.");
      onRefresh();
    } catch (err) {
      onToast("error", String(err));
    }
  };

  return (
    <div className="space-y-6 p-7">
      <div>
        <h2 className="text-2xl font-bold text-white">Custom Game Rules</h2>
        <p className="mt-1 text-sm text-slate-400">
          Add indie games, emulators, or override official entries with your own paths and registry keys.
        </p>
      </div>

      {/* Editor Card */}
      <div className="space-y-4 rounded-2xl border border-[rgba(255,255,255,0.08)] bg-[#141417] p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-400">Game Title</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. My Indie RPG"
              className="w-full rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] px-3 py-2 text-sm text-white outline-none focus:border-white/30"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-400">
              Registry Key (optional)
            </label>
            <input
              value={regKey}
              onChange={(e) => setRegKey(e.target.value)}
              placeholder="HKCU\Software\Studio\Game"
              className="font-mono-path w-full rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] px-3 py-2 text-xs text-white outline-none focus:border-white/30"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-400">
            Save Directory Template
          </label>
          <input
            value={dirPath}
            onChange={(e) => setDirPath(e.target.value)}
            placeholder="%APPDATA%\MyGame\Saves"
            className="font-mono-path w-full rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] px-3 py-2 text-xs text-white outline-none focus:border-white/30"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {VAR_CHIPS.map((chip) => (
              <button
                key={chip}
                onClick={() => setDirPath(`${chip}\\`)}
                className="font-mono-path rounded-lg border border-[rgba(255,255,255,0.08)] bg-[#0e0e10] px-2 py-1 text-[11px] text-zinc-200 hover:bg-[#1a1a1e]"
              >
                <Plus className="mr-0.5 inline h-3 w-3" />
                {chip}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-400">
            Backup Warning (optional)
          </label>
          <input
            value={backupWarning}
            onChange={(e) => setBackupWarning(e.target.value)}
            placeholder="e.g. Close launcher before restoring"
            className="w-full rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0a0a0b] px-3 py-2 text-sm text-white outline-none focus:border-white/30"
          />
        </div>

        <div className="flex justify-end">
          <button
            onClick={handleSave}
            className="flex items-center gap-2 rounded-xl bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-zinc-200"
          >
            <Save className="h-4 w-4" /> Save Rule
          </button>
        </div>
      </div>

      {/* Existing Custom Rules */}
      <div className="rounded-2xl border border-[rgba(255,255,255,0.08)] bg-[#141417] p-5">
        <h3 className="mb-3 text-sm font-semibold text-white">
          Saved Custom Rules ({rules.length})
        </h3>
        {rules.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-slate-500">
            <FileCode2 className="h-8 w-8 opacity-30" />
            <p className="text-sm">No custom rules defined yet.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {rules.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[rgba(255,255,255,0.08)] bg-[#0e0e10] px-4 py-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-white">{r.name}</div>
                  <div className="font-mono-path mt-0.5 truncate text-[11px] text-slate-400">
                    {r.directories.map((d) => d.path_template).join(", ")}
                  </div>
                </div>
                <button
                  onClick={() => handleDelete(r.id)}
                  className="rounded-lg border border-[rgba(255,255,255,0.08)] p-1.5 text-slate-400 hover:border-red-500/40 hover:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
