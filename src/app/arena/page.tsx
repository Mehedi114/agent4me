"use client";

import { useEffect, useRef, useState } from "react";
import Markdown from "@/components/Markdown";
import ModelPicker from "@/components/ModelPicker";
import { toast } from "@/components/Toast";
import { IconSend, IconSwords, IconStop } from "@/components/icons";
import { readStream } from "@/lib/util";

interface LocalBattle {
  id: string;
  prompt: string;
  modelA: string;
  providerA?: string;
  modelB: string;
  providerB?: string;
  responseA: string;
  responseB: string;
  aDone: boolean;
  bDone: boolean;
  aErr?: boolean;
  bErr?: boolean;
  saved: boolean;
  winner?: "a" | "b" | "tie" | "both_bad";
  pending?: boolean;
}

const IDEAS = [
  "Write a haiku about the ocean",
  "Explain REST APIs like I'm 5",
  "3 ingredients, 1 amazing dinner — give me the recipe",
];

export default function ArenaPage() {
  const [modelA, setModelA] = useState("demo-fast");
  const [providerA, setProviderA] = useState<string | undefined>("demo");
  const [modelB, setModelB] = useState("demo-smart");
  const [providerB, setProviderB] = useState<string | undefined>("demo");
  const [battles, setBattles] = useState<LocalBattle[]>([]);
  const [prompt, setPrompt] = useState("");
  const [running, setRunning] = useState(false);
  const abortA = useRef<AbortController | null>(null);
  const abortB = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    fetch("/api/arena")
      .then((r) => r.json())
      .then((j) => {
        if (Array.isArray(j.battles)) {
          setBattles(
            j.battles.map((b: any) => ({
              ...b,
              aDone: true,
              bDone: true,
              saved: true,
            }))
          );
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [battles]);

  const patch = (id: string, fn: (b: LocalBattle) => LocalBattle) =>
    setBattles((prev) => prev.map((b) => (b.id === id ? fn(b) : b)));

  const runSide = async (
    battle: LocalBattle,
    side: "A" | "B",
    model: string,
    provider?: string
  ) => {
    const ctrl = new AbortController();
    if (side === "A") abortA.current = ctrl;
    else abortB.current = ctrl;
    const msgId = crypto.randomUUID();
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          persist: false,
          model,
          provider,
          temperature: 0.7,
          tools: [],
          messages: [{ id: msgId, role: "user", content: battle.prompt }],
        }),
        signal: ctrl.signal,
      });
      await readStream(res, (ev: any) => {
        if (ev.type === "delta") {
          patch(battle.id, (b) =>
            side === "A" ? { ...b, responseA: b.responseA + ev.text } : { ...b, responseB: b.responseB + ev.text }
          );
        } else if (ev.type === "error") {
          patch(battle.id, (b) =>
            side === "A"
              ? { ...b, responseA: `⚠️ ${ev.message}`, aErr: true }
              : { ...b, responseB: `⚠️ ${ev.message}`, bErr: true }
          );
        }
      });
    } catch (e: any) {
      if (e?.name !== "AbortError") {
        patch(battle.id, (b) =>
          side === "A"
            ? { ...b, responseA: `⚠️ ${e?.message ?? "failed"}`, aErr: true }
            : { ...b, responseB: `⚠️ ${e?.message ?? "failed"}`, bErr: true }
        );
      }
    } finally {
      patch(battle.id, (b) => (side === "A" ? { ...b, aDone: true } : { ...b, bDone: true }));
    }
  };

  const fight = async (override?: string) => {
    const text = (override ?? prompt).trim();
    if (!text || running) return;
    setPrompt("");
    setRunning(true);
    if (taRef.current) taRef.current.style.height = "auto";

    const battle: LocalBattle = {
      id: `tmp_${crypto.randomUUID()}`,
      prompt: text,
      modelA,
      providerA,
      modelB,
      providerB,
      responseA: "",
      responseB: "",
      aDone: false,
      bDone: false,
      saved: false,
      pending: true,
    };
    setBattles((prev) => [battle, ...prev]);

    try {
      await Promise.all([
        runSide(battle, "A", modelA, providerA),
        runSide(battle, "B", modelB, providerB),
      ]);
      // persist the completed battle
      try {
        const res = await fetch("/api/arena", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            prompt: text,
            modelA,
            providerA,
            modelB,
            providerB,
            responseA: battle.responseA,
            responseB: battle.responseB,
          }),
        });
        const j = await res.json();
        if (j.battle) {
          setBattles((prev) =>
            prev.map((b) =>
              b.id === battle.id
                ? { ...b, id: j.battle.id, saved: true, pending: false }
                : b
            )
          );
        }
      } catch {
        setBattles((prev) => prev.map((b) => (b.id === battle.id ? { ...b, saved: true, pending: false } : b)));
      }
    } finally {
      setRunning(false);
    }
  };

  const vote = async (id: string, winner: "a" | "b" | "tie" | "both_bad") => {
    const b = battles.find((x) => x.id === id);
    if (!b?.saved) return;
    patch(id, (x) => ({ ...x, winner }));
    try {
      await fetch("/api/arena", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, winner }),
      });
      toast(
        winner === "tie" ? "Call it a tie 🤝" : winner === "both_bad" ? "Ouch — both bad 👎" : "Vote counted 🗳️",
        "ok"
      );
    } catch {
      toast("Vote not saved", "error");
    }
  };

  const stop = () => {
    abortA.current?.abort();
    abortB.current?.abort();
  };

  const swap = () => {
    setModelA(modelB);
    setProviderA(providerB);
    setModelB(modelA);
    setProviderB(providerA);
  };

  const allDone = battles.length > 0 && battles[0].aDone && battles[0].bDone;

  return (
    <div className="chat-height flex flex-col animate-fadeUp">
      {/* toolbar */}
      <div className="shrink-0 border-b border-line px-3 md:px-6 py-2.5 flex items-center justify-center gap-2 flex-wrap">
        <ModelPicker value={modelA} provider={providerA} onChange={(m, p) => { setModelA(m); setProviderA(p); }} size="sm" />
        <button className="btn btn-sm btn-ghost font-black" onClick={swap} title="Swap models" aria-label="Swap models">
          ⇄
        </button>
        <ModelPicker value={modelB} provider={providerB} onChange={(m, p) => { setModelB(m); setProviderB(p); }} size="sm" />
        <span
          className="chip font-black tracking-wider ml-1"
          style={{ color: "var(--accent)", borderColor: "var(--accent)" }}
        >
          VS
        </span>
      </div>

      {/* battles */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto scroll-thin px-3 md:px-6">
        <div className="max-w-5xl mx-auto py-5 flex flex-col gap-5">
          {battles.length === 0 && (
            <div className="text-center pt-8 md:pt-16 animate-fadeUp">
              <div
                className="w-14 h-14 rounded-2xl grid place-items-center text-2xl mx-auto mb-4"
                style={{ background: "linear-gradient(135deg, var(--accent), var(--accent2))", color: "#fff" }}
              >
                <IconSwords size={26} />
              </div>
              <h1 className="text-2xl font-extrabold">
                Model <span className="grad-text">Arena</span>
              </h1>
              <p className="muted text-sm mt-2 max-w-md mx-auto">
                Same prompt, two models, side by side — you pick the winner. Votes power the
                Leaderboard.
              </p>
              <div className="flex flex-col gap-2 max-w-md mx-auto mt-6 text-left">
                {IDEAS.map((t) => (
                  <button
                    key={t}
                    onClick={() => fight(t)}
                    className="card card-hover px-4 py-3 text-sm font-medium flex items-center justify-between gap-2"
                  >
                    <span className="truncate">{t}</span>
                    <span className="muted shrink-0">→</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {battles.map((b) => (
            <BattleCard key={b.id} b={b} onVote={vote} />
          ))}
        </div>
      </div>

      {/* composer */}
      <div className="shrink-0 border-t border-line px-3 md:px-6 pt-2.5 pb-3" style={{ background: "var(--bg)" }}>
        <div className="max-w-3xl mx-auto">
          <div
            className="flex items-end gap-2 px-4 py-2 border"
            style={{ borderRadius: "1.6rem", background: "var(--bg2)", borderColor: "var(--border)" }}
          >
            <textarea
              ref={taRef}
              className="flex-1 bg-transparent border-none outline-none resize-none text-sm leading-6 py-1.5 px-1 max-h-[160px] placeholder:text-muted"
              placeholder="Enter a prompt for both models…"
              rows={1}
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = Math.min(e.target.scrollHeight, 160) + "px";
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  fight();
                }
              }}
            />
            {running ? (
              <button className="btn btn-icon shrink-0" onClick={stop} aria-label="Stop" style={{ color: "var(--danger)" }}>
                <IconStop size={16} />
              </button>
            ) : (
              <button
                className="btn btn-primary shrink-0 !rounded-full !px-3.5"
                onClick={() => fight()}
                disabled={!prompt.trim()}
                aria-label="Fight"
              >
                <IconSend size={16} />
              </button>
            )}
          </div>
          <p className="text-[11px] muted text-center mt-1.5">
            {running ? "Models are battling…" : "Both models answer the same prompt — vote for the winner"}
          </p>
        </div>
      </div>
    </div>
  );
}

function BattleCard({ b, onVote }: { b: LocalBattle; onVote: (id: string, w: "a" | "b" | "tie" | "both_bad") => void }) {
  const bothDone = b.aDone && b.bDone;
  const canVote = bothDone && b.saved && !b.winner;

  const banner = (() => {
    if (!b.winner) return null;
    if (b.winner === "tie") return { text: "🤝 It's a tie", color: "var(--muted)" };
    if (b.winner === "both_bad") return { text: "👎 Both bad", color: "var(--danger)" };
    const win = b.winner === "a" ? b.modelA : b.modelB;
    return { text: `🏆 ${win} wins`, color: "var(--ok)" };
  })();

  return (
    <div className="card p-4 animate-fadeUp">
      <div className="flex items-start gap-2 mb-3">
        <span className="chip shrink-0 mt-0.5">You</span>
        <p className="text-sm font-semibold leading-relaxed">{b.prompt}</p>
      </div>

      <div className="grid md:grid-cols-2 gap-3">
        <Side
          label={b.modelA}
          text={b.responseA}
          done={b.aDone}
          err={b.aErr}
          winner={b.winner === "a"}
          accent="var(--accent)"
        />
        <Side
          label={b.modelB}
          text={b.responseB}
          done={b.bDone}
          err={b.bErr}
          winner={b.winner === "b"}
          accent="var(--accent2)"
        />
      </div>

      {/* vote row */}
      {bothDone && (
        <div className="mt-3 pt-3 border-t border-line flex items-center justify-between gap-2 flex-wrap">
          {banner ? (
            <span className="text-sm font-bold" style={{ color: banner.color }}>
              {banner.text}
            </span>
          ) : (
            <span className="text-xs font-semibold muted">Who did it better?</span>
          )}
          {!b.winner ? (
            <div className="flex gap-1.5 flex-wrap">
              <button className="btn btn-sm" disabled={!canVote} onClick={() => onVote(b.id, "a")}>
                ◀ {b.modelA}
              </button>
              <button className="btn btn-sm" disabled={!canVote} onClick={() => onVote(b.id, "tie")}>
                🤝 Tie
              </button>
              <button className="btn btn-sm" disabled={!canVote} onClick={() => onVote(b.id, "b")}>
                {b.modelB} ▶
              </button>
              <button className="btn btn-sm btn-danger" disabled={!canVote} onClick={() => onVote(b.id, "both_bad")}>
                👎 Both bad
              </button>
            </div>
          ) : (
            <span className="chip chip-ok">vote recorded</span>
          )}
        </div>
      )}
    </div>
  );
}

function Side({
  label,
  text,
  done,
  err,
  winner,
  accent,
}: {
  label: string;
  text: string;
  done: boolean;
  err?: boolean;
  winner: boolean;
  accent: string;
}) {
  return (
    <div
      className="rounded-xl border p-3.5 min-h-[80px] transition-colors"
      style={{
        background: winner ? "color-mix(in srgb, var(--ok) 6%, var(--surface))" : "var(--bg2)",
        borderColor: winner ? "color-mix(in srgb, var(--ok) 55%, transparent)" : "var(--border)",
      }}
    >
      <div className="flex items-center gap-2 mb-2">
        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: accent }} />
        <span className="text-xs font-bold truncate">{label}</span>
        <span className="ml-auto shrink-0">
          {!done ? (
            <span className="chip !py-0 !text-[10px] animate-blink" style={{ color: "var(--warn)" }}>
              thinking…
            </span>
          ) : err ? (
            <span className="chip !py-0 !text-[10px]" style={{ color: "var(--danger)" }}>
              error
            </span>
          ) : winner ? (
            <span className="chip chip-ok !py-0 !text-[10px]">winner</span>
          ) : (
            <span className="chip !py-0 !text-[10px]" style={{ color: "var(--ok)" }}>
              done
            </span>
          )}
        </span>
      </div>
      {text ? (
        <div className={done ? "" : "caret"}>
          <Markdown>{text}</Markdown>
        </div>
      ) : (
        <div className="flex gap-1.5 py-2">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="w-1.5 h-1.5 rounded-full animate-blink"
              style={{ background: accent, animationDelay: `${i * 0.18}s` }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
