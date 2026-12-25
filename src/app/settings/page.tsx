"use client";

import { useEffect, useState } from "react";
import { toast } from "@/components/Toast";
import { getPc, setPc, clearPc, pcStatus } from "@/lib/pcAgent";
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
  const [pcUrl, setPcUrl] = useState("");
  const [pcToken, setPcToken] = useState("");
  const [pcState, setPcState] = useState<string>("");

  useEffect(() => {
    setTheme((document.documentElement.dataset.theme as "dark" | "light") || "dark");
    fetch("/api/stats")
      .then((r) => r.json())
      .then(setStats)
      .catch(() => {});
    const pc = getPc();
    if (pc) {
      setPcUrl(pc.url);
      setPcToken(pc.token);
      setPcState("saved");
    }
  }, []);

  const savePc = async () => {
    if (!pcUrl.trim() || !pcToken.trim()) {
      toast("URL + token both needed", "error");
      return;
    }
    setPc({ url: pcUrl.trim(), token: pcToken.trim() });
    setBusy("pc");
    const st = await pcStatus();
    setBusy(null);
    if (st.ok) {
      setPcState("online");
      toast(`PC Agent online ✅ (Node ${st.node})`, "ok");
    } else {
      setPcState("saved-offline");
      toast(`Saved — but unreachable: ${st.error}. Is "node server.mjs --tunnel" running?`, "error");
    }
  };

  const testPc = async () => {
    setBusy("pctest");
    const st = await pcStatus();
    setBusy(null);
    if (st.ok) {
      setPcState("online");
      toast(`PC Agent online ✅ · ffmpeg ${st.ffmpeg ? "✅" : "❌"} · hyperframes ${st.hyperframes ? "✅" : "❌"}`, "ok");
    } else {
      setPcState("saved-offline");
      toast(`Unreachable: ${st.error}`, "error");
    }
  };

  const removePc = () => {
    clearPc();
    setPcUrl("");
    setPcToken("");
    setPcState("");
    toast("PC Agent removed", "ok");
  };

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

      {/* PC agent */}
      <section className="card p-5 mb-4">
        <h2 className="font-bold mb-1">🖥️ PC Agent</h2>
        <p className="text-xs muted mb-3">
          Your computer runs the agent (<code>node server.mjs --tunnel</code>) — big video edits + HyperFrames
          render happen there. Paste the public URL + token it prints.
        </p>
        <div className="flex flex-col sm:flex-row gap-2 max-w-xl">
          <input
            className="flex-1 rounded-xl px-3 py-2 text-sm outline-none"
            style={{ background: "var(--bg2)", border: "1px solid var(--border)" }}
            placeholder="https://….trycloudflare.com"
            value={pcUrl}
            onChange={(e) => setPcUrl(e.target.value)}
          />
          <input
            className="flex-1 rounded-xl px-3 py-2 text-sm outline-none font-mono"
            style={{ background: "var(--bg2)", border: "1px solid var(--border)" }}
            placeholder="token (token.txt)"
            value={pcToken}
            onChange={(e) => setPcToken(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <button className="btn btn-primary" onClick={savePc} disabled={busy === "pc"}>
            {busy === "pc" ? "Checking…" : "Save & test"}
          </button>
          <button className="btn" onClick={testPc} disabled={busy === "pctest"}>
            {busy === "pctest" ? "Testing…" : "Test"}
          </button>
          {pcState && (
            <span className="chip">
              {pcState === "online" ? "🟢 online" : pcState === "saved-offline" ? "🟡 saved (offline)" : "⚪ saved"}
            </span>
          )}
          {pcState && (
            <button className="btn btn-ghost text-xs" onClick={removePc}>
              Remove
            </button>
          )}
        </div>
      </section>

      {/* storage */}
      <section className="card p-5 mb-4">
        <h2 className="font-bold mb-1">Data & storage</h2>
        <p className="text-xs muted mb-4">
          .data/db.json · {stats ? `${stats.agents} agents · ${stats.conversations} chats · ${stats.runs} runs` : "…"}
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
        <p className="text-xs muted mb-3">Set in .env.local:</p>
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
        <p className="text-xs muted mt-3">Both paths are git-ignored.</p>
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
            <div className="muted text-xs mt-0.5">Next.js · multi-LLM · desktop & mobile</div>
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
