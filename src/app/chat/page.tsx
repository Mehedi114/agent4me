"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Markdown from "@/components/Markdown";
import ModelPicker from "@/components/ModelPicker";
import { toast } from "@/components/Toast";
import {
  IconCheck,
  IconChat,
  IconCopy,
  IconPlus,
  IconSend,
  IconStop,
  IconTrash,
  IconX,
} from "@/components/icons";
import { readStream, timeAgo } from "@/lib/util";

/* ---------------------------------- types ---------------------------------- */

interface UIMessage {
  id: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  model?: string;
  toolCalls?: { id: string; name: string; args: string }[];
  toolCallId?: string;
  createdAt?: string;
  latencyMs?: number;
  error?: boolean;
}

interface Conv {
  id: string;
  title: string;
  model: string;
  provider?: string;
  agentId?: string;
  messageCount: number;
  updatedAt: string;
}

interface LiveStep {
  name: string;
  status: "start" | "done" | "error";
  input?: string;
  result?: string;
}

const ALL_TOOLS = ["get_current_time", "calculate", "fetch_page"];

const SUGGESTIONS = [
  { icon: "🌍", text: "Explain how HTTPS works, in simple terms" },
  { icon: "🕒", text: "What's the current date and time?" },
  { icon: "🧮", text: "Calculate 15% tip on 2,400 + 18% tax" },
  { icon: "🌐", text: "Fetch https://example.com and summarize it" },
];

const TOOL_EMOJI: Record<string, string> = {
  get_current_time: "🕒",
  calculate: "🧮",
  fetch_page: "🌐",
};

/* --------------------------------- page --------------------------------- */

function ChatInner() {
  const router = useRouter();
  const params = useSearchParams();

  const [conversations, setConversations] = useState<Conv[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<UIMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [steps, setSteps] = useState<LiveStep[]>([]);
  const [drawer, setDrawer] = useState(false);
  const [toolsOn, setToolsOn] = useState(true);
  const [agent, setAgent] = useState<any>(null);
  const [model, setModel] = useState("demo-fast");
  const [provider, setProvider] = useState<string | undefined>("demo");
  const [loading, setLoading] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  /* -------- init -------- */
  useEffect(() => {
    try {
      const m = localStorage.getItem("a4m_model");
      const p = localStorage.getItem("a4m_provider");
      if (m) setModel(m);
      if (p) setProvider(p);
    } catch {
      /* ignore */
    }
    fetchConversations();

    const agentId = params.get("agent");
    const convId = params.get("c");
    if (agentId) {
      fetch(`/api/agents/${agentId}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.agent) {
            setAgent(j.agent);
            setModel(j.agent.model);
            setProvider(j.agent.provider);
            setNewChat();
          } else toast("Agent not found", "error");
        })
        .catch(() => {});
    } else if (convId) {
      openConversation(convId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchConversations = useCallback(async () => {
    try {
      const r = await fetch("/api/conversations");
      const j = await r.json();
      setConversations(j.conversations ?? []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, steps]);

  useEffect(() => {
    try {
      localStorage.setItem("a4m_model", model);
      if (provider) localStorage.setItem("a4m_provider", provider);
    } catch {
      /* ignore */
    }
  }, [model, provider]);

  /* -------- actions -------- */

  const setNewChat = () => {
    setActiveId(null);
    setMessages([]);
    setSteps([]);
    setAgent(null);
    setDrawer(false);
    setTimeout(() => taRef.current?.focus(), 50);
  };

  const openConversation = async (id: string) => {
    setLoading(true);
    setDrawer(false);
    try {
      const r = await fetch(`/api/conversations/${id}`);
      if (!r.ok) throw new Error("not found");
      const j = await r.json();
      setActiveId(id);
      setAgent(null);
      setSteps([]);
      setMessages(
        (j.messages ?? []).map((m: any) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          model: m.model,
          toolCalls: m.toolCalls,
          toolCallId: m.toolCallId,
          createdAt: m.createdAt,
          latencyMs: m.latencyMs,
        }))
      );
      if (j.conversation?.model) {
        setModel(j.conversation.model);
        setProvider(j.conversation.provider);
      }
      if (j.conversation?.agentId) {
        fetch(`/api/agents/${j.conversation.agentId}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((j2) => j2?.agent && setAgent(j2.agent))
          .catch(() => {});
      }
    } catch {
      toast("Could not open conversation", "error");
    } finally {
      setLoading(false);
      setDrawer(false);
    }
  };

  const deleteConversation = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm("Delete this conversation?")) return;
    await fetch(`/api/conversations/${id}`, { method: "DELETE" });
    if (activeId === id) setNewChat();
    fetchConversations();
    toast("Conversation deleted", "ok");
  };

  const pickModel = (m: string, p?: string) => {
    setModel(m);
    setProvider(p);
  };

  const send = useCallback(
    async (overrideText?: string) => {
      const content = (overrideText ?? input).trim();
      if (!content || streaming) return;

      const userMsg: UIMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content,
        createdAt: new Date().toISOString(),
      };
      const history = [...messages.filter((m) => m.role !== "system"), userMsg];
      const asstId = crypto.randomUUID();
      setMessages([...history, { id: asstId, role: "assistant", content: "" }]);
      setInput("");
      setStreaming(true);
      setSteps([]);
      if (taRef.current) taRef.current.style.height = "auto";

      const abort = new AbortController();
      abortRef.current = abort;

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            conversationId: activeId,
            agentId: agent?.id,
            model,
            provider,
            temperature: agent?.temperature,
            tools: toolsOn ? (agent?.tools?.length ? agent.tools : ALL_TOOLS) : [],
            messages: history.map((m) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              toolCalls: m.toolCalls,
              toolCallId: m.toolCallId,
              createdAt: m.createdAt,
            })),
          }),
          signal: abort.signal,
        });

        await readStream(res, (ev: any) => {
          if (ev.type === "meta") {
            setActiveId(ev.conversationId);
          } else if (ev.type === "delta") {
            setMessages((prev) =>
              prev.map((m) => (m.id === asstId ? { ...m, content: m.content + ev.text } : m))
            );
          } else if (ev.type === "tool") {
            setSteps((prev) => {
              const i = prev.findIndex((s) => s.name === ev.name && s.status === "start");
              if (ev.status === "start") return [...prev, { name: ev.name, status: "start", input: ev.input }];
              if (i >= 0) {
                const next = [...prev];
                next[i] = { ...next[i], status: ev.status, result: ev.result };
                return next;
              }
              return [...prev, { name: ev.name, status: ev.status, result: ev.result }];
            });
          } else if (ev.type === "done") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === asstId ? { ...m, model: ev.model, latencyMs: ev.latencyMs } : m
              )
            );
          } else if (ev.type === "error") {
            setMessages((prev) =>
              prev.map((m) => (m.id === asstId ? { ...m, content: ev.message, error: true } : m))
            );
            toast(ev.message, "error");
          }
        });
      } catch (e: any) {
        if (e?.name === "AbortError") {
          toast("Generation stopped", "info");
        } else {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === asstId
                ? { ...m, content: `⚠️ ${e?.message ?? "Network error"}`, error: true }
                : m
            )
          );
          toast(e?.message ?? "Request failed", "error");
        }
      } finally {
        setStreaming(false);
        abortRef.current = null;
        fetchConversations();
      }
    },
    [input, streaming, messages, activeId, agent, model, provider, toolsOn, fetchConversations]
  );

  const stop = () => abortRef.current?.abort();

  const regenerate = () => {
    if (streaming) return;
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    const trimmed: UIMessage[] = [];
    for (const m of messages) {
      if (m.role === "assistant" || m.role === "tool") continue;
      trimmed.push(m);
    }
    // drop the last user message; send() re-adds it
    trimmed.pop();
    setMessages(trimmed);
    setTimeout(() => send(lastUser.content), 0);
  };

  const autoGrow = (el: HTMLTextAreaElement) => {
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 190) + "px";
  };

  const activeConv = conversations.find((c) => c.id === activeId);

  const toolCount = toolsOn ? (agent?.tools?.length ? agent.tools.length : ALL_TOOLS.length) : 0;

  const suggestionsVisible = !streaming && messages.length === 0 && !loading;

  return (
    <div className="chat-height flex animate-fadeUp">
      {/* ============ desktop conversations panel ============ */}
      <aside className="hidden md:flex w-72 shrink-0 flex-col border-r border-line bg-bg2/40">
        <div className="p-3 flex items-center justify-between gap-2 border-b border-line">
          <span className="text-sm font-bold flex items-center gap-2">
            <IconChat size={16} /> Chats
          </span>
          <button className="btn btn-sm btn-primary" onClick={setNewChat}>
            <IconPlus size={14} /> New
          </button>
        </div>
        <ConvList
          conversations={conversations}
          activeId={activeId}
          onOpen={openConversation}
          onDelete={deleteConversation}
        />
      </aside>

      {/* ============ mobile drawer ============ */}
      {drawer && (
        <>
          <div className="fixed inset-0 z-40 bg-black/60 md:hidden" onClick={() => setDrawer(false)} />
          <aside className="fixed inset-y-0 left-0 z-50 w-[82vw] max-w-72 flex flex-col border-r border-line bg-bg2 md:hidden animate-pop">
            <div className="p-3 flex items-center justify-between border-b border-line">
              <span className="text-sm font-bold flex items-center gap-2">
                <IconChat size={16} /> Chats
              </span>
              <div className="flex gap-1.5">
                <button className="btn btn-sm btn-primary" onClick={setNewChat}>
                  <IconPlus size={14} /> New
                </button>
                <button className="btn btn-sm btn-icon" onClick={() => setDrawer(false)} aria-label="Close">
                  <IconX size={15} />
                </button>
              </div>
            </div>
            <ConvList
              conversations={conversations}
              activeId={activeId}
              onOpen={openConversation}
              onDelete={deleteConversation}
            />
          </aside>
        </>
      )}

      {/* ============ main column ============ */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* header */}
        <div className="shrink-0 h-12 flex items-center gap-2 px-3 md:px-5 border-b border-line">
          <button
            className="btn btn-ghost btn-icon md:hidden"
            onClick={() => setDrawer(true)}
            aria-label="Open chats"
          >
            <IconChat size={18} />
          </button>

          {agent ? (
            <span className="chip chip-accent max-w-[180px]">
              <span>{agent.emoji}</span>
              <span className="truncate font-bold">{agent.name}</span>
            </span>
          ) : (
            <span className="text-sm font-semibold truncate hidden sm:block">
              {activeConv ? activeConv.title : "New conversation"}
            </span>
          )}

          <div className="ml-auto flex items-center gap-2">
            <ModelPicker value={model} provider={provider} onChange={pickModel} size="sm" />
            <button className="btn btn-sm btn-icon md:hidden" onClick={setNewChat} aria-label="New chat">
              <IconPlus size={16} />
            </button>
          </div>
        </div>

        {/* messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto scroll-thin px-3 md:px-6">
          <div className="max-w-3xl mx-auto py-5 flex flex-col gap-5">
            {loading && (
              <div className="flex flex-col gap-3">
                <div className="skeleton h-16 w-2/3" />
                <div className="skeleton h-24 w-3/4 ml-auto" />
                <div className="skeleton h-16 w-1/2" />
              </div>
            )}

            {suggestionsVisible && !loading && <EmptyState onPick={(t) => send(t)} />}

            {messages.map((m) => (
              <MessageBubble key={m.id} m={m} agent={agent} streaming={streaming} />
            ))}

            {/* live tool steps */}
            {steps.length > 0 && (
              <div className="flex flex-col gap-1.5 pl-1">
                {steps.map((s, i) => (
                  <ToolStep key={`${s.name}-${i}`} step={s} live={streaming} />
                ))}
              </div>
            )}

            {streaming && messages[messages.length - 1]?.content === "" && steps.length === 0 && (
              <TypingIndicator />
            )}
          </div>
        </div>

        {/* composer */}
        <div className="shrink-0 border-t border-line px-3 md:px-6 pt-2.5 pb-3" style={{ background: "var(--bg)" }}>
          <div className="max-w-3xl mx-auto">
            {agent && (
              <div className="flex items-center gap-2 mb-2 flex-wrap">
                <span className="chip">
                  🎯 {agent.tools?.length ?? 0} tool{(agent.tools?.length ?? 0) === 1 ? "" : "s"}
                </span>
                <span className="chip">🌡 {agent.temperature}</span>
                <button className="chip hover:text-fg" onClick={() => router.push("/agents")}>
                  edit agent →
                </button>
              </div>
            )}
            <div
              className="flex items-end gap-1.5 px-3 py-1.5 border"
              style={{ borderRadius: "1.6rem", background: "var(--bg2)", borderColor: "var(--border)" }}
            >
              <button
                className={`btn btn-ghost btn-icon shrink-0 ${toolsOn ? "" : "opacity-40"}`}
                onClick={() => setToolsOn((t) => !t)}
                title={toolsOn ? "Tools enabled — click to disable" : "Tools disabled — click to enable"}
                aria-pressed={toolsOn}
              >
                <span className="text-base leading-none">{toolsOn ? "🧰" : "🧰🚫"}</span>
              </button>
              <textarea
                ref={taRef}
                className="flex-1 bg-transparent border-none outline-none resize-none text-sm leading-6 py-2 px-1 max-h-[190px] placeholder:text-muted"
                placeholder={
                  agent ? `Message ${agent.emoji} ${agent.name}…` : "Ask anything — Enter to send, Shift+Enter for newline…"
                }
                rows={1}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  autoGrow(e.target);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              {streaming ? (
                <button className="btn btn-icon shrink-0" onClick={stop} aria-label="Stop" style={{ color: "var(--danger)" }}>
                  <IconStop size={17} />
                </button>
              ) : (
                <button
                  className="btn btn-primary shrink-0 !rounded-full !px-3.5"
                  onClick={() => send()}
                  disabled={!input.trim()}
                  aria-label="Send"
                >
                  <IconSend size={16} />
                </button>
              )}
            </div>
            <div className="flex items-center justify-between mt-1.5 px-1">
              <span className="text-[11px] muted">
                {toolCount > 0 ? `🧰 ${toolCount} tools · ` : ""}
                {model}
              </span>
              <span className="text-[11px] muted hidden sm:block">
                {streaming ? "generating…" : "Enter ↵ to send"}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ sub-components ------------------------------ */

function ConvList({
  conversations,
  activeId,
  onOpen,
  onDelete,
}: {
  conversations: Conv[];
  activeId: string | null;
  onOpen: (id: string) => void;
  onDelete: (e: React.MouseEvent, id: string) => void;
}) {
  if (!conversations.length) {
    return (
      <div className="flex-1 grid place-items-center p-6 text-center">
        <div>
          <div className="text-2xl mb-2">💬</div>
          <p className="text-xs muted leading-relaxed">
            No conversations yet.
            <br />
            Start a new chat!
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="flex-1 overflow-y-auto scroll-thin p-2 flex flex-col gap-1">
      {conversations.map((c) => (
        <button
          key={c.id}
          onClick={() => onOpen(c.id)}
          className={`nav-item !gap-2 group text-left ${activeId === c.id ? "active" : ""}`}
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold">{c.title}</span>
            <span className="block text-[11px] muted truncate">
              {timeAgo(c.updatedAt)} · {c.messageCount} msg{c.messageCount === 1 ? "" : "s"}
            </span>
          </span>
          <span
            role="button"
            tabIndex={0}
            aria-label="Delete conversation"
            className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-md hover:text-danger transition-all shrink-0"
            style={{ color: "var(--muted)" }}
            onClick={(e) => onDelete(e, c.id)}
            onKeyDown={(e) => e.key === "Enter" && onDelete(e as any, c.id)}
          >
            <IconTrash size={14} />
          </span>
        </button>
      ))}
    </div>
  );
}

function EmptyState({ onPick }: { onPick: (t: string) => void }) {
  return (
    <div className="flex flex-col items-center justify-center text-center pt-6 md:pt-14 animate-fadeUp">
      <div
        className="w-12 h-12 rounded-xl grid place-items-center text-xl mb-4 font-black text-white"
        style={{ background: "linear-gradient(135deg, var(--accent), var(--accent2))" }}
      >
        A4
      </div>
      <h2 className="text-xl md:text-2xl font-extrabold tracking-tight">
        Chat with any model
      </h2>
      <p className="muted text-sm mt-1.5 max-w-md leading-relaxed">
        Streaming replies, live tools, your agents — all here. No key yet? The built-in{" "}
        <strong className="text-fg">Demo</strong> model works instantly, or{" "}
        <Link href="/arena" className="font-semibold" style={{ color: "var(--accent2)" }}>
          battle two models in the Arena →
        </Link>
      </p>
      <div className="flex flex-col gap-2 mt-6 w-full max-w-xl text-left">
        {SUGGESTIONS.map((s) => (
          <button
            key={s.text}
            onClick={() => onPick(s.text)}
            className="card card-hover px-4 py-3 text-sm font-medium flex items-center gap-3"
          >
            <span className="text-base leading-none">{s.icon}</span>
            <span className="flex-1 truncate">{s.text}</span>
            <span className="muted shrink-0">→</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function MessageBubble({ m, agent, streaming }: { m: UIMessage; agent: any; streaming: boolean }) {
  const [copied, setCopied] = useState(false);

  if (m.role === "tool") {
    return null; // tool results are shown as step cards
  }

  if (m.role === "user") {
    return (
      <div className="flex justify-end animate-fadeUp">
        <div className="msg-user rounded-2xl rounded-br-md px-4 py-2.5 text-[14.5px] leading-relaxed max-w-[85%] whitespace-pre-wrap break-words">
          {m.content}
        </div>
      </div>
    );
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(m.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="animate-fadeUp">
      <div className="flex items-center gap-2 mb-1.5 flex-wrap">
        <span
          className="w-4 h-4 rounded-full shrink-0"
          style={{ background: "linear-gradient(135deg, var(--accent), var(--accent2))" }}
        />
        <span className="text-[13px] font-bold">{m.model || (agent ? agent.name : "Agent4Me")}</span>
        {agent && (
          <span className="chip !text-[10px] !py-0">
            {agent.emoji} {agent.name}
          </span>
        )}
        {m.latencyMs ? <span className="text-[10px] muted">{m.latencyMs}ms</span> : null}
      </div>

        {m.error ? (
          <div
            className="text-sm rounded-xl px-3.5 py-2.5 border"
            style={{
              color: "var(--danger)",
              borderColor: "color-mix(in srgb, var(--danger) 40%, transparent)",
              background: "color-mix(in srgb, var(--danger) 8%, transparent)",
            }}
          >
            {m.content}
          </div>
        ) : m.content ? (
          <div className="group relative">
            <Markdown>{m.content}</Markdown>
            <button
              onClick={copy}
              className="absolute -top-1 right-0 btn btn-ghost btn-sm opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
              aria-label="Copy message"
            >
              {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
            </button>
          </div>
        ) : (
          <TypingIndicator inline />
        )}
    </div>
  );
}

function ToolStep({ step, live }: { step: LiveStep; live: boolean }) {
  const emoji = TOOL_EMOJI[step.name] ?? "🔧";
  const running = step.status === "start" && live;
  return (
    <div
      className="rounded-xl px-3 py-2 text-xs border animate-fadeUp flex flex-col gap-1.5"
      style={{ background: "var(--surface)", borderColor: "var(--border)" }}
    >
      <div className="flex items-center gap-2 font-semibold">
        <span className={running ? "animate-blink" : ""}>{emoji}</span>
        <span>{step.name}</span>
        <span
          className="ml-auto chip !text-[10px] !py-0"
          style={{
            color:
              step.status === "error" ? "var(--danger)" : step.status === "done" ? "var(--ok)" : "var(--warn)",
          }}
        >
          {running ? "running…" : step.status === "error" ? "error" : "done"}
        </span>
      </div>
      {step.input && (
        <code className="text-[10.5px] muted truncate block font-mono">↳ {step.input}</code>
      )}
      {step.result && (
        <pre className="text-[10.5px] muted font-mono whitespace-pre-wrap break-all max-h-24 overflow-y-auto scroll-thin bg-transparent p-0 border-none">
          {step.result.length > 400 ? step.result.slice(0, 400) + "…" : step.result}
        </pre>
      )}
    </div>
  );
}

function TypingIndicator({ inline }: { inline?: boolean }) {
  return (
    <div className={`flex gap-1.5 ${inline ? "py-2" : "py-1"}`} aria-label="typing">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="w-2 h-2 rounded-full animate-blink"
          style={{
            background: "var(--accent2)",
            animationDelay: `${i * 0.18}s`,
          }}
        />
      ))}
    </div>
  );
}

/* --------------------------------- export --------------------------------- */

export default function ChatPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-3xl mx-auto p-8 flex flex-col gap-3">
          <div className="skeleton h-16 w-2/3" />
          <div className="skeleton h-24 w-3/4 ml-auto" />
        </div>
      }
    >
      <ChatInner />
    </Suspense>
  );
}
