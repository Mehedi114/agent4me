"use client";

import { useEffect, useState } from "react";
import { toast } from "@/components/Toast";
import {
  IconDownload,
  IconMoon,
  IconRefresh,
  IconSettings,
  IconSun,
  IconTrash,
  IconUpload,
} from "@/components/icons";

export default function SettingsPage() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [busy, setBusy] = useState<string | null>(null);
  const [stats, setStats] = useState<any>(null);

  useEffect(() => {
    setTheme((document.documentElement.dataset.theme as "dark" | "light") || "dark");
    fetch("/api/stats")
      .then((r) => r.json())
      .then(setStats)
      .catch(() => {});
  }, []);

  const applyTheme = (t: "dark" | "light") => {
    setTheme(t);
    document.documentElement.dataset.theme = t;
    document.documentElement.classList.toggle("dark", t !== "light");
    try {
      localStorage.setItem("a4m_theme", t);
    } catch {
      /* ignore */
    }
  };

  const exportData = async () => {
    setBusy("export");
    try {
      const res = await fetch("/api/settings");
      const j = await res.json();
      const blob = new Blob([JSON.stringify(j.data, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `agent4me-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast("Backup downloaded 📦", "ok");
    } catch {
      toast("Export failed", "error");
    } finally {
      setBusy(null);
    }
  };

  const importData = async (file: File) => {
    setBusy("import");
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ data }),
      });
      if (!res.ok) throw new Error("bad payload");
      toast("Backup restored ✅", "ok");
      setTimeout(() => location.reload(), 600);
    } catch {
      toast("Import failed — is that an Agent4Me backup?", "error");
    } finally {
      setBusy(null);
    }
  };

  const clearAll = async () => {
    if (!confirm("⚠️ This wipes ALL data: API keys, agents, chats and runs. Continue?")) return;
    if (!confirm("Really sure? This cannot be undone (export a backup first!).")) return;
    setBusy("clear");
    try {
      await fetch("/api/settings", { method: "DELETE" });
      toast("All data cleared", "ok");
      setTimeout(() => location.reload(), 600);
    } catch {
      toast("Clear failed", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 md:px-8 py-6 md:py-9 animate-fadeUp">
      <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight flex items-center gap-2.5 mb-1">
        <IconSettings size={26} style={{ color: "var(--muted)" }} /> Settings
      </h1>
      <p className="muted text-sm mb-6">Appearance, data and security for this dashboard.</p>

      {/* appearance */}
      <section className="card p-5 mb-4">
        <h2 className="font-bold mb-3">Appearance</h2>
        <div className="grid grid-cols-2 gap-3 max-w-sm">
          <ThemeCard
            active={theme === "dark"}
            onClick={() => applyTheme("dark")}
            icon={<IconMoon size={20} />}
            label="Dark"
          />
          <ThemeCard
            active={theme === "light"}
            onClick={() => applyTheme("light")}
            icon={<IconSun size={20} />}
            label="Light"
          />
        </div>
      </section>

      {/* storage */}
      <section className="card p-5 mb-4">
        <h2 className="font-bold mb-1">Data & storage</h2>
        <p className="text-xs muted mb-4 leading-relaxed">
          Everything lives in <code className="chip !px-1.5">.data/db.json</code> on the server —{" "}
          {stats
            ? `${stats.agents} agents · ${stats.conversations} conversations · ${stats.messages} messages · ${stats.runs} runs`
            : "loading stats…"}
          . Keys are encrypted with AES-256-GCM.
        </p>
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={exportData} disabled={busy === "export"}>
            <IconDownload size={16} /> {busy === "export" ? "Exporting…" : "Export backup"}
          </button>
          <label className="btn cursor-pointer">
            <IconUpload size={16} /> {busy === "import" ? "Importing…" : "Import backup"}
            <input
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) importData(f);
                e.target.value = "";
              }}
            />
          </label>
          <button className="btn btn-danger" onClick={clearAll} disabled={busy === "clear"}>
            <IconTrash size={16} /> Clear everything
          </button>
        </div>
      </section>

      {/* security */}
      <section className="card p-5 mb-4">
        <h2 className="font-bold mb-1">Security</h2>
        <p className="text-xs muted mb-3 leading-relaxed">
          For a private deployment, set these environment variables (e.g. in{" "}
          <code className="chip !px-1.5">.env.local</code> or your host&apos;s dashboard):
        </p>
        <div className="rounded-xl p-3.5 font-mono text-xs leading-relaxed overflow-x-auto" style={{ background: "var(--bg2)", border: "1px solid var(--border)" }}>
          <div>
            <span style={{ color: "var(--accent2)" }}>APP_SECRET</span>=long-random-string{" "}
            <span className="muted"># encryption passphrase for stored keys</span>
          </div>
          <div className="mt-1">
            <span style={{ color: "var(--accent2)" }}>APP_PIN</span>=1234{" "}
            <span className="muted"># optional PIN gate for the whole dashboard</span>
          </div>
        </div>
        <p className="text-xs muted mt-3 leading-relaxed">
          📌 This is a personal tool — keep it on a private URL, and never commit{" "}
          <code className="chip !px-1.5">.data/</code> or <code className="chip !px-1.5">.env.local</code>{" "}
          to git (both are already in <code className="chip !px-1.5">.gitignore</code>).
        </p>
      </section>

      {/* about */}
      <section className="card p-5">
        <h2 className="font-bold mb-3">About</h2>
        <div className="flex items-center gap-4">
          <span
            className="w-12 h-12 rounded-2xl grid place-items-center font-black text-white text-lg"
            style={{ background: "linear-gradient(135deg, var(--accent), var(--accent2))" }}
          >
            A4
          </span>
          <div className="text-sm">
            <div className="font-bold">Agent4Me · v0.1</div>
            <div className="muted text-xs mt-0.5">
              Next.js 15 · Tailwind · multi-LLM proxy · built for desktop & mobile
            </div>
          </div>
          <a
            href="https://github.com/Mehedi114/agent4me"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-sm ml-auto"
          >
            <IconRefresh size={14} /> Repo
          </a>
        </div>
      </section>
    </div>
  );
}

function ThemeCard({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className="rounded-xl p-4 flex flex-col items-center gap-2 transition-all"
      style={{
        background: active ? "color-mix(in srgb, var(--accent) 13%, transparent)" : "var(--surface)",
        border: active ? "1.5px solid var(--accent)" : "1px solid var(--border)",
      }}
    >
      {icon}
      <span className="text-sm font-bold">{label}</span>
      {active && (
        <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--accent)" }}>
          active
        </span>
      )}
    </button>
  );
}
