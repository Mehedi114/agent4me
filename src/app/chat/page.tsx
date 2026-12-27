"use client";

import { Suspense, memo, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { formatMessage } from "@/lib/format";
import { isNativeApp, runLocalTool } from "@/lib/nativeTools";
import { registerVideoFiles, videoOutputFor, clearVideoOutputs } from "@/lib/videoTools";
import { pcConfigured } from "@/lib/pcAgent";
import { toast } from "@/components/Toast";
import ModelPicker from "@/components/ModelPicker";
import {
  IconCheck,
  IconChat,
  IconClock,
  IconCopy,
  IconPlus,
  IconSend,
  IconStop,
  IconTrash,
  IconX,
} from "@/components/icons";
import { greeting, readStream, timeAgo } from "@/lib/util";
import * as localHistory from "@/lib/localHistory";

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
  model?: string;
  provider?: string;
  agentId?: string;
  messageCount: number;
  updatedAt: string;
  createdAt?: string;
}

interface LiveStep {
  name: string;
  status: "start" | "done" | "error";
  input?: string;
  result?: string;
  downloadUrl?: string;
  downloadName?: string;
}

function safeImageUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (/^https?:\/\//i.test(value) || value.startsWith("/api/media/") || value.startsWith("data:image/")) return value;
  return null;
}

function imageUrlFromResult(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const j = JSON.parse(raw);
    return safeImageUrl(j?.imageUrl) || safeImageUrl(j?.images?.[0]?.url);
  } catch {
    return null;
  }
}

function imagesFromMessages(messages: any[]): { url: string }[] {
  const found: { url: string }[] = [];
  for (const m of messages) {
    const url = m?.role === "tool" ? imageUrlFromResult(m?.content) : null;
    if (url && !found.some((x) => x.url === url)) found.push({ url });
  }
  return found;
}

const API_TOOLS = [
  "image_generate",
  "tavily_search",
  "tavily_extract",
  "apify_run_actor",
  "apify_get_run",
  "apify_dataset",
  "wikipedia_search",
  "github_search",
  "news_search",
];
const ALL_TOOLS = ["get_current_time", "calculate", "fetch_page", ...API_TOOLS];
const LOCAL_TOOLS = ["list_files", "read_file", "write_file"];
const VIDEO_TOOLS = ["video_info", "video_trim", "video_join", "video_extract_audio", "video_to_gif"];

const TOOL_EMOJI: Record<string, string> = {
  get_current_time: "🕒",
  calculate: "🧮",
  fetch_page: "🌐",
  image_generate: "🎨",
  tavily_search: "🔎",
  tavily_extract: "📄",
  apify_run_actor: "🕷️",
  apify_get_run: "📊",
  apify_dataset: "📦",
  wikipedia_search: "📚",
  github_search: "🐙",
  news_search: "📰",
};

/* --------------------------------- page --------------------------------- */

function ChatInner() {
  const router = useRouter();
  const params = useSearchParams();

  const [conversations, setConversations] = useState<Conv[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<UIMessage[]>([]);
  const [input, setInput] = useState("");
  const [model, setModel] = useState<string | undefined>(undefined);
  const [provider, setProvider] = useState<string | undefined>(undefined);
  const [streaming, setStreaming] = useState(false);
  const [steps, setSteps] = useState<LiveStep[]>([]);
  const [generatedImages, setGeneratedImages] = useState<{ url: string }[]>([]);
  const [drawer, setDrawer] = useState(false);
  const [toolsOn, setToolsOn] = useState(true);
  const [attached, setAttached] = useState<{ name: string; file: File }[]>([]);
  const attachedRef = useRef<{ name: string; file: File }[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const addFiles = (files: FileList | null) => {
    if (!files?.length) return;
    const next = [...attachedRef.current];
    for (const f of Array.from(files)) {
      if (!f.type.startsWith("video/")) continue;
      if (next.some((x) => x.name === f.name)) continue;
      if (next.length >= 4) break;
      next.push({ name: f.name, file: f });
    }
    attachedRef.current = next;
    setAttached(next);
  };
  const removeFile = (name: string) => {
    const next = attachedRef.current.filter((x) => x.name !== name);
    attachedRef.current = next;
    setAttached(next);
  };
  const [agent, setAgent] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [agentList, setAgentList] = useState<any[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mention, setMention] = useState({ open: false, q: "", at: -1, idx: 0 });

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);

  /* -------- init -------- */
  useEffect(() => {
    fetchConversations();
    fetch("/api/agents")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setAgentList(j?.agents ?? []))
      .catch(() => {});

    const agentId = params.get("agent");
    const convId = params.get("c");
    if (agentId) {
      fetch(`/api/agents/${agentId}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.agent) {
            setAgent(j.agent);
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
      setConversations(localHistory.mergeWithServer(j?.conversations ?? []));
    } catch {
      setConversations(localHistory.mergeWithServer([]));
    }
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, steps]);

  /* -------- browser-side history (serverless hosts can't persist) -------- */
  useEffect(() => {
    if (streaming || !activeId || !messages.length) return;
    const firstUser = messages.find((m) => m.role === "user");
    const lastAsst = [...messages].reverse().find((m) => m.role === "assistant");
    const meta = conversations.find((c) => c.id === activeId);
    localHistory.upsertConversation({
      id: activeId,
      title: (meta?.title || firstUser?.content || "New chat").replace(/\s+/g, " ").slice(0, 60),
      model: lastAsst?.model || meta?.model,
      provider: meta?.provider,
      agentId: agent?.id || meta?.agentId,
      messageCount: messages.length,
      updatedAt: new Date().toISOString(),
      createdAt: meta?.createdAt || messages[0]?.createdAt || new Date().toISOString(),
    });
    localHistory.upsertMessages(activeId, messages);
    setConversations((prev) => localHistory.mergeWithServer(prev));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streaming, messages, activeId]);

  /* -------- actions -------- */

  const setNewChat = () => {
    setActiveId(null);
    setMessages([]);
    setSteps([]);
    setGeneratedImages([]);
    setAgent(null);
    setModel(undefined);
    setProvider(undefined);
    setDrawer(false);
    attachedRef.current = [];
    setAttached([]);
    clearVideoOutputs();
    setTimeout(() => taRef.current?.focus(), 50);
  };

  const openConversation = async (id: string) => {
    setLoading(true);
    setDrawer(false);
    try {
      let serverMsgs: any[] | null = null;
      let convMeta: any = null;
      try {
        const r = await fetch(`/api/conversations/${id}`);
        if (r.ok) {
          const j = await r.json();
          serverMsgs = j.messages ?? [];
          convMeta = j.conversation ?? null;
        }
      } catch {
        /* serverless — fall back to browser history */
      }

      const mapMsg = (m: any) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        model: m.model,
        toolCalls: m.toolCalls,
        toolCallId: m.toolCallId,
        createdAt: m.createdAt,
        latencyMs: m.latencyMs,
      });

      const fromServer = serverMsgs && serverMsgs.length ? serverMsgs.map(mapMsg) : null;
      const fromLocal = localHistory.getMessages(id);
      const localMeta = localHistory.list().find((c) => c.id === id);

      // union by id: server order first, then any local-only (newer) messages
      const map = new Map<string, any>();
      for (const m of fromServer ?? []) map.set(m.id, m);
      for (const m of fromLocal ?? []) if (!map.has(m.id)) map.set(m.id, m);
      const msgs = map.size ? [...map.values()] : null;

      if (!msgs && !convMeta && !localMeta) throw new Error("not found");

      setActiveId(id);
      setAgent(null);
      setSteps([]);
      setGeneratedImages(imagesFromMessages(msgs ?? []));
      const metaModel = convMeta?.model || localMeta?.model || msgs?.find((m) => m.model)?.model;
      const metaProvider = convMeta?.provider || localMeta?.provider;
      if (metaModel) setModel(metaModel);
      if (metaProvider) setProvider(metaProvider);
      setMessages((msgs ?? []) as unknown as UIMessage[]);

      const agentId = convMeta?.agentId ?? localMeta?.agentId;
      if (agentId) {
        fetch(`/api/agents/${agentId}`)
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
    await fetch(`/api/conversations/${id}`, { method: "DELETE" }).catch(() => {});
    localHistory.removeConversation(id);
    if (activeId === id) setNewChat();
    fetchConversations();
    toast("Conversation deleted", "ok");
  };

  const send = useCallback(
    async (overrideText?: string) => {
      const content = (overrideText ?? input).trim();
      if (!content || streaming) return;

      // agent from the picker, or the first @mention in the text
      let resolved = agent;
      if (!resolved) {
        const hit = agentList.find((a) => a.name && content.includes("@" + a.name));
        if (hit) {
          resolved = hit;
          setAgent(hit);
        }
      }

      // client-generated id keeps browser history and the server in sync
      const convId = activeId ?? crypto.randomUUID();

      // fold attached videos into the message so the model knows their names
      const files = attachedRef.current;
      let finalContent = content;
      if (files.length) {
        finalContent +=
          "\n\n" + files.map((f) => `[attached video: ${f.name} — ${Math.round(f.file.size / 1e6)} MB]`).join("\n");
        registerVideoFiles(files);
        attachedRef.current = [];
        setAttached([]);
      }

      const userMsg: UIMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: finalContent,
        createdAt: new Date().toISOString(),
      };
      const history = [...messages.filter((m) => m.role !== "system"), userMsg];
      let asstId = crypto.randomUUID();
      setMessages([...history, { id: asstId, role: "assistant", content: "" }]);
      setInput("");
      setStreaming(true);
      setSteps([]);
      if (taRef.current) taRef.current.style.height = "auto";

      const abort = new AbortController();
      abortRef.current = abort;

      // Native Android app: tools (incl. phone file access) run ON THE DEVICE —
      // the server streams tool calls back, this client executes them and
      // re-posts with the results until the model gives a final answer.
      const native = isNativeApp();
      const baseTools = resolved?.tools?.length ? resolved.tools : ALL_TOOLS;
      const toolList = !toolsOn
        ? []
        : [
            ...new Set([
              ...baseTools,
              ...API_TOOLS,
              ...VIDEO_TOOLS,
              ...(pcConfigured() ? ["video_render"] : []),
              ...(native ? LOCAL_TOOLS : []),
            ]),
          ];
      let work = history;

      try {
        for (let round = 0; round < 6; round++) {
        let acc = "";
        let roundModel: string | undefined;
        let roundLatency: number | undefined;
        let needsTool = false;
        const calls: { id: string; name: string; args: string }[] = [];
        const serverToolMsgs: { id: string; name: string; args: string; result: string }[] = [];

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            conversationId: convId,
            agentId: resolved?.id,
            model: resolved ? undefined : model,
            provider: resolved ? undefined : provider,
            tools: toolList,
            clientTools: true,
            messages: work.map((m) => ({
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
            acc += ev.text;
            setMessages((prev) =>
              prev.map((m) => (m.id === asstId ? { ...m, content: m.content + ev.text } : m))
            );
          } else if (ev.type === "tool") {
            const imageUrl = ev.status !== "start" ? imageUrlFromResult(ev.result) : null;
            if (imageUrl) {
              setGeneratedImages((prev) => (prev.some((x) => x.url === imageUrl) ? prev : [...prev, { url: imageUrl }]));
            }
            if (ev.id && ev.status !== "start") {
              serverToolMsgs.push({
                id: ev.id,
                name: ev.name,
                args: ev.input ?? "{}",
                result: ev.result ?? "",
              });
            }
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
          } else if (ev.type === "tool_calls") {
            calls.push(...(ev.calls ?? []));
          } else if (ev.type === "done") {
            roundModel = ev.model;
            roundLatency = ev.latencyMs;
            if (ev.needsTool) needsTool = true;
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

        if (!(needsTool && calls.length)) break;

        // rebuild the full turn: server-run results (from events) + on-device results
        const allCalls = [
          ...serverToolMsgs.map((t) => ({ id: t.id, name: t.name, args: t.args })),
          ...calls,
        ];
        work = [
          ...work,
          {
            id: asstId,
            role: "assistant",
            content: acc,
            model: roundModel,
            latencyMs: roundLatency,
            toolCalls: allCalls,
            createdAt: new Date().toISOString(),
          } as UIMessage,
        ];
        for (const t of serverToolMsgs) {
          work = [
            ...work,
            {
              id: crypto.randomUUID(),
              role: "tool",
              content: t.result,
              toolCallId: t.id,
              createdAt: new Date().toISOString(),
            } as UIMessage,
          ];
        }
        for (const call of calls) {
          setSteps((prev) => [...prev, { name: call.name, status: "start", input: call.args }]);
          let result: string;
          try {
            result = await runLocalTool(call.name, call.args, call.id);
          } catch (err: any) {
            result = `error: ${err?.message ?? err}`;
          }
          const rr = result;
          const out = videoOutputFor(call.id);
          setSteps((prev) =>
            prev.map((st) =>
              st.name === call.name && st.status === "start"
                ? {
                    ...st,
                    status: "done" as const,
                    result: rr.slice(0, 500),
                    downloadUrl: out?.url,
                    downloadName: out?.filename,
                  }
                : st
            )
          );
          work = [
            ...work,
            {
              id: crypto.randomUUID(),
              role: "tool",
              content: result,
              toolCallId: call.id,
              createdAt: new Date().toISOString(),
            } as UIMessage,
          ];
        }
        asstId = crypto.randomUUID();
        setMessages([...work, { id: asstId, role: "assistant", content: "" }]);
        } // end tool rounds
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
        // drop an empty trailing placeholder (e.g. tool-round cap hit)
        setMessages((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.id === asstId && !last.content && !last.toolCalls) return prev.slice(0, -1);
          return prev;
        });
        setStreaming(false);
        abortRef.current = null;
        fetchConversations();
      }
    },
    [input, streaming, messages, activeId, agent, agentList, toolsOn, model, provider, fetchConversations]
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

  /* -------- @mention popup -------- */
  const mentionOpts = mention.open
    ? agentList
        .filter((a) => a.name && a.name.toLowerCase().startsWith(mention.q.toLowerCase()))
        .slice(0, 6)
    : [];

  const closeMention = () => setMention((m) => (m.open ? { ...m, open: false, at: -1 } : m));

  const updateMention = (text: string, caret: number) => {
    const upto = text.slice(0, caret);
    const at = upto.lastIndexOf("@");
    if (at < 0 || (at > 0 && !/\s/.test(upto[at - 1]))) return closeMention();
    const q = upto.slice(at + 1);
    if (q.includes("\n") || q.length > 30) return closeMention();
    const opts = agentList.filter((a) => a.name && a.name.toLowerCase().startsWith(q.toLowerCase()));
    if (!opts.length) return closeMention();
    setMention({ open: true, q, at, idx: 0 });
  };

  const pickMention = (name: string) => {
    const el = taRef.current;
    const at = mention.at;
    if (at < 0) return;
    const caret = el?.selectionStart ?? input.length;
    const next = input.slice(0, at) + "@" + name + " " + input.slice(caret);
    setInput(next);
    closeMention();
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = at + name.length + 2;
      el.setSelectionRange(pos, pos);
      autoGrow(el);
    });
  };

  const activeConv = conversations.find((c) => c.id === activeId);

  const baseToolCount = agent?.tools?.length
    ? new Set([...agent.tools, ...API_TOOLS]).size
    : ALL_TOOLS.length;
  const toolCount = toolsOn
    ? baseToolCount +
      VIDEO_TOOLS.length +
      (pcConfigured() ? 1 : 0) +
      (isNativeApp() ? LOCAL_TOOLS.length : 0)
    : 0;

  const empty = messages.length === 0 && !loading;

  /* shared composer — centered on empty home, docked at bottom in a conversation */
  const renderComposer = (centered: boolean) => (
    <>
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
      {attached.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {attached.map((f) => (
            <span key={f.name} className="chip">
              🎬 {f.name.length > 26 ? f.name.slice(0, 24) + "…" : f.name}
              <button
                type="button"
                className="ml-1.5 hover:text-fg"
                onClick={() => removeFile(f.name)}
                aria-label="Remove attachment"
              >
                ✕
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="composer-wrap relative">
      {mention.open && mentionOpts.length > 0 && (
        <div className="absolute left-0 right-0 bottom-full mb-2 z-40 card p-1.5 pop-up max-h-52 overflow-y-auto scroll-thin flex flex-col gap-0.5">
          {mentionOpts.map((a, i) => (
            <button
              key={a.id}
              type="button"
              className={`nav-item !py-2 ${i === mention.idx ? "active" : ""}`}
              onMouseEnter={() => setMention((m) => ({ ...m, idx: i }))}
              onClick={() => pickMention(a.name)}
            >
              <span className="text-base leading-none">{a.emoji || "🤖"}</span>
              <span className="text-[13px] truncate">{a.name}</span>
            </button>
          ))}
        </div>
      )}
      <div
        className="composer-shell flex items-end gap-1.5 border water-shell"
        style={{
          borderRadius: centered ? "1.75rem" : "1.6rem",
          background: "var(--surface)",
          borderColor: "var(--border)",
          padding: centered ? "0.7rem 0.85rem" : "0.35rem 0.75rem",
        }}
      >
        <span className="relative shrink-0">
          <button
            type="button"
            className={`chip !py-1.5 !px-2.5 hover:opacity-80 ${agent ? "chip-accent" : ""}`}
            onClick={() => setPickerOpen((o) => !o)}
            title="Choose agent"
          >
            {agent ? (
              <>
                <span>{agent.emoji || "🤖"}</span>
                <span className="max-w-[90px] truncate">{agent.name}</span>
              </>
            ) : (
              <>🤖 Auto</>
            )}
            <span className="text-[8px] opacity-60">▼</span>
          </button>
          {pickerOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setPickerOpen(false)} />
              <div className="absolute left-0 bottom-full mb-2 z-40 w-56 card p-1.5 pop-up max-h-64 overflow-y-auto scroll-thin flex flex-col gap-0.5">
                <button
                  type="button"
                  className={`nav-item !py-2 ${!agent ? "active" : ""}`}
                  onClick={() => {
                    setAgent(null);
                    setPickerOpen(false);
                  }}
                >
                  <span className="text-base leading-none">🤖</span>
                  <span className="text-[13px]">Auto (default)</span>
                </button>
                {agentList.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className={`nav-item !py-2 ${agent?.id === a.id ? "active" : ""}`}
                    onClick={() => {
                      setAgent(a);
                      setPickerOpen(false);
                    }}
                  >
                    <span className="text-base leading-none">{a.emoji || "🤖"}</span>
                    <span className="text-[13px] truncate">{a.name}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </span>
        <button
          className={`btn btn-ghost btn-icon shrink-0 ${toolsOn ? "" : "opacity-40"}`}
          onClick={() => setToolsOn((t) => !t)}
          title={toolsOn ? "Tools on" : "Tools off"}
          aria-pressed={toolsOn}
        >
          <span className="text-base leading-none">{toolsOn ? "🧰" : "🧰🚫"}</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="video/*"
          multiple
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          className={`btn btn-ghost btn-icon shrink-0 ${attached.length ? "" : "opacity-60"}`}
          onClick={() => fileRef.current?.click()}
          title="Attach video"
        >
          <span className="text-base leading-none">📎</span>
        </button>
        <textarea
          ref={taRef}
          className="composer-input flex-1 bg-transparent border-none outline-none resize-none leading-6 placeholder:text-muted"
          style={{
            fontSize: centered ? "1rem" : "0.875rem",
            padding: centered ? "0.4rem 0.25rem" : "0.5rem 0.25rem",
            maxHeight: 190,
          }}
          placeholder={agent ? `Message ${agent.emoji} ${agent.name}…` : "Ask anything…"}
          rows={1}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            autoGrow(e.target);
            updateMention(e.target.value, e.target.selectionStart ?? e.target.value.length);
          }}
          onKeyDown={(e) => {
            if (mention.open && mentionOpts.length > 0) {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setMention((m) => ({ ...m, idx: (m.idx + 1) % mentionOpts.length }));
                return;
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setMention((m) => ({
                  ...m,
                  idx: (m.idx - 1 + mentionOpts.length) % mentionOpts.length,
                }));
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                pickMention(mentionOpts[mention.idx].name);
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                closeMention();
                return;
              }
            }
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
      </div>
      {!centered && (
        <div className="flex items-center justify-between mt-1.5 px-1">
          <span className="text-[11px] muted">{toolCount > 0 ? `🧰 ${toolCount} tools` : ""}</span>
          <span className="text-[11px] muted hidden sm:block">
            {streaming ? "generating…" : "Enter ↵ to send"}
          </span>
        </div>
      )}
    </>
  );

  return (
    <div className="chat-height flex animate-fadeUp chat-shell">
      {/* ============ desktop conversations panel ============ */}
      <aside className="chat-sidebar hidden md:flex w-72 shrink-0 flex-col border-r border-line">
        <div className="p-3 flex items-center justify-between gap-2 border-b border-line">
          <span className="text-sm font-bold flex items-center gap-2">
            <IconClock size={15} /> Recent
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
                <IconClock size={15} /> Recent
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
      <div className="chat-main flex-1 flex flex-col min-w-0">
        {/* header */}
        <div className="chat-header shrink-0 h-12 flex items-center gap-2 px-3 md:px-5 border-b border-line glass-header">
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
            {!agent && (
              <ModelPicker
                value={model || "demo-fast"}
                provider={provider}
                size="sm"
                onChange={(m, p) => {
                  setModel(m);
                  setProvider(p);
                }}
              />
            )}
            <button className="btn btn-sm" onClick={setNewChat}>
              <IconPlus size={15} /> New chat
            </button>
          </div>
        </div>

        {empty ? (
          /* ---------------- clean water home: greeting + composer + recent ---------------- */
          <div className="chat-empty flex-1 overflow-y-auto scroll-thin px-4 pb-8">
            <div className="home-hero m-auto w-full max-w-2xl flex flex-col items-center py-8">
              <img src="/logo.png" alt="" className="home-logo w-14 h-14 rounded-2xl mb-5" />
              <h1 className="home-title font-bold tracking-tight text-center mb-3">
                {greeting()}, commander 👋
              </h1>
              <p className="home-tagline">Your AI workspace for chat, agents, and discovery.</p>
              <div className="w-full">{renderComposer(true)}</div>

              {/* prominent Recent section */}
              {conversations.length > 0 && (
                <div className="recent-section w-full mt-7 animate-fadeUp">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider muted mb-2 px-1">
                    <IconClock size={13} /> Recent
                  </div>
                  <div className="recent-list flex flex-col gap-1">
                    {conversations.slice(0, 6).map((c) => (
                      <button
                        key={c.id}
                        onClick={() => openConversation(c.id)}
                        className="recent-item nav-item group text-left"
                      >
                        <IconChat size={15} className="shrink-0" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold">{c.title}</span>
                          <span className="block text-[11px] muted truncate">
                            {timeAgo(c.updatedAt)}
                            {c.model ? ` · ${c.model}` : ""}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* messages */}
            <div ref={scrollRef} className="chat-messages flex-1 overflow-y-auto scroll-thin px-3 md:px-6">
              <div className="message-list max-w-3xl mx-auto py-5 flex flex-col gap-5">
                {loading && (
                  <div className="flex flex-col gap-3">
                    <div className="skeleton h-16 w-2/3" />
                    <div className="skeleton h-24 w-3/4 ml-auto" />
                    <div className="skeleton h-16 w-1/2" />
                  </div>
                )}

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

                {generatedImages.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
                    {generatedImages.map((image, i) => (
                      <div key={`${image.url}-${i}`} className="card p-2 flex flex-col gap-2">
                        <img
                          src={image.url}
                          alt={`Generated image ${i + 1}`}
                          className="w-full max-h-96 object-contain rounded-lg bg-black/5"
                        />
                        <a
                          href={image.url}
                          download={`agent4me-image-${i + 1}`}
                          target={image.url.startsWith("http") ? "_blank" : undefined}
                          rel="noopener noreferrer"
                          className="btn btn-sm btn-primary self-start"
                        >
                          ⬇️ Download image
                        </a>
                      </div>
                    ))}
                  </div>
                )}

                {streaming && messages[messages.length - 1]?.content === "" && steps.length === 0 && (
                  <TypingIndicator />
                )}
              </div>
            </div>

            {/* composer (bottom) */}
            <div className="composer-dock shrink-0 border-t border-line px-3 md:px-6 pt-2.5 pb-3 glass-header">
              <div className="max-w-3xl mx-auto">{renderComposer(false)}</div>
            </div>
          </>
        )}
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
    <div className="conversation-list flex-1 overflow-y-auto scroll-thin p-2 flex flex-col gap-1">
      {conversations.map((c) => (
        <button
          key={c.id}
          onClick={() => onOpen(c.id)}
          className={`conversation-item nav-item !gap-2 group text-left ${activeId === c.id ? "active" : ""}`}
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

const MessageBubble = memo(function MessageBubble({ m, agent, streaming }: { m: UIMessage; agent: any; streaming: boolean }) {
  const [copied, setCopied] = useState(false);

  if (m.role === "tool") {
    return null; // tool results are shown as step cards
  }

  if (m.role === "user") {
    return (
      <div className="user-message flex justify-end animate-fadeUp">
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
    <div className="assistant-message animate-fadeUp">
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
            <div className="md">{formatMessage(m.content)}</div>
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
});

const ToolStep = memo(function ToolStep({ step, live }: { step: LiveStep; live: boolean }) {
  const emoji = TOOL_EMOJI[step.name] ?? "🔧";
  const running = step.status === "start" && live;
  const imageUrl = imageUrlFromResult(step.result);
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
      {step.result && !imageUrl && (
        <pre className="text-[10.5px] muted font-mono whitespace-pre-wrap break-all max-h-24 overflow-y-auto scroll-thin bg-transparent p-0 border-none">
          {step.result.length > 400 ? step.result.slice(0, 400) + "…" : step.result}
        </pre>
      )}
      {imageUrl && (
        <a
          href={imageUrl}
          download="agent4me-image"
          target={imageUrl.startsWith("http") ? "_blank" : undefined}
          rel="noopener noreferrer"
          className="btn btn-sm btn-primary self-start"
        >
          🖼️ Open / download image
        </a>
      )}
      {step.downloadUrl && (
        <a
          href={step.downloadUrl}
          download={step.downloadName || "output"}
          className="btn btn-sm btn-primary mt-0.5 self-start"
        >
          ⬇️ {step.downloadName || "Download"}
        </a>
      )}
    </div>
  );
});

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
