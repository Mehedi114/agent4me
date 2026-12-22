import type { ProviderDef } from "./providers";
import type { ToolDef } from "./tools";

export interface ChatMsg {
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
}

export type LLMIEvent =
  | { kind: "delta"; text: string }
  | { kind: "tool_calls"; calls: { id: string; name: string; args: string }[] }
  | { kind: "usage"; tokens: number };

export interface LLMOptions {
  provider: ProviderDef;
  apiKey: string;
  baseUrl?: string;
  model: string;
  messages: ChatMsg[];
  tools?: ToolDef[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

function headersFor(p: ProviderDef, apiKey: string): Record<string, string> {
  const h: Record<string, string> = { "content-type": "application/json" };
  if (apiKey && p.auth === "bearer") h.authorization = `Bearer ${apiKey}`;
  if (apiKey && p.auth === "x-api-key") h["x-api-key"] = apiKey;
  if (apiKey && p.auth === "x-goog-api-key") h["x-goog-api-key"] = apiKey;
  if (p.headers) Object.assign(h, p.headers);
  return h;
}

function friendlyHttpError(status: number, body: string, p: ProviderDef): string {
  let detail = body.slice(0, 300);
  try {
    const j = JSON.parse(body);
    detail = j.error?.message ?? j.message ?? detail;
  } catch {
    /* keep raw */
  }
  if (status === 401 || status === 403)
    return `Invalid or missing API key for ${p.label}. Add a valid key in your admin panel. (${detail})`;
  if (status === 429) return `${p.label} rate limit reached — try again shortly. (${detail})`;
  if (status === 404) return `${p.label}: model or endpoint not found. (${detail})`;
  if (status >= 500) return `${p.label} server error (${status}). ${detail}`;
  return `${p.label} error ${status}: ${detail}`;
}

/** fetch() with a friendly error when the host cannot be reached at all. */
async function fetchUpstream(
  url: string,
  init: RequestInit,
  p: ProviderDef,
  base: string
): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (e: any) {
    const errStr = `${String(e?.message ?? e)} ${String(e?.cause?.code ?? e?.code ?? "")}`;
    if (/fetch failed|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|UND_ERR/i.test(errStr)) {
      throw new Error(
        `could not reach ${p.label} at ${base} — check the base URL and that ${p.label} is running (or switch model)`
      );
    }
    throw e;
  }
}

/** Parse an SSE byte stream into (event, data) pairs. */
async function* readSSE(res: Response): AsyncGenerator<{ event: string; data: string }> {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let event = "message";
  let dataLines: string[] = [];

  const flush = (): { event: string; data: string } | null => {
    if (!dataLines.length) return null;
    const out = { event, data: dataLines.join("\n") };
    dataLines = [];
    event = "message";
    return out;
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf("\n")) >= 0) {
      const rawLine = buf.slice(0, idx);
      buf = buf.slice(idx + 1);
      const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
      if (line === "") {
        const ev = flush();
        if (ev) yield ev;
        continue;
      }
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).replace(/^ /, ""));
      // ignore comments / other fields
    }
  }
  const ev = flush();
  if (ev) yield ev;
}

/* ------------------------- OpenAI-compatible streaming ------------------------- */

async function* streamOpenAI(opts: LLMOptions): AsyncGenerator<LLMIEvent> {
  const base = (opts.baseUrl || opts.provider.baseUrl).replace(/\/$/, "");
  const url = `${base}/chat/completions`;

  const body: Record<string, unknown> = {
    model: opts.model,
    messages: opts.messages,
    stream: true,
    temperature: opts.temperature ?? 0.7,
  };
  if (opts.maxTokens && opts.maxTokens > 0) body.max_tokens = opts.maxTokens;
  if (opts.tools?.length) {
    body.tools = opts.tools.map((t) => ({
      type: "function",
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }));
    body.tool_choice = "auto";
  }

  const res = await fetchUpstream(url, {
    method: "POST",
    headers: headersFor(opts.provider, opts.apiKey),
    body: JSON.stringify(body),
    signal: opts.signal,
  }, opts.provider, base);

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(friendlyHttpError(res.status, text, opts.provider));
  }
  if (!res.body) throw new Error("Empty response body from provider");

  const acc: Record<number, { id: string; name: string; args: string }> = {};
  let usage = 0;

  for await (const { data } of readSSE(res)) {
    if (data === "[DONE]") break;
    let j: any;
    try {
      j = JSON.parse(data);
    } catch {
      continue;
    }
    if (j.error) throw new Error(j.error.message ?? "provider error");
    const choice = j.choices?.[0];
    const delta = choice?.delta ?? {};
    if (typeof delta.content === "string" && delta.content) {
      yield { kind: "delta", text: delta.content };
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const i = tc.index ?? 0;
        acc[i] ??= { id: `call_${i}_${Date.now()}`, name: "", args: "" };
        if (tc.id) acc[i].id = tc.id;
        if (tc.function?.name) acc[i].name += tc.function.name;
        if (tc.function?.arguments) acc[i].args += tc.function.arguments;
      }
    }
    if (j.usage?.total_tokens) usage = j.usage.total_tokens;
  }

  const calls = Object.keys(acc)
    .sort((a, b) => Number(a) - Number(b))
    .map((k) => acc[Number(k)])
    .filter((c) => c.name);
  if (calls.length) yield { kind: "tool_calls", calls };
  if (usage) yield { kind: "usage", tokens: usage };
}

/* ---------------------------- Anthropic native ---------------------------- */

function toAnthropic(messages: ChatMsg[]): {
  system?: string;
  messages: { role: "user" | "assistant"; content: any }[];
} {
  const systemParts: string[] = [];
  const out: { role: "user" | "assistant"; content: any }[] = [];

  const push = (role: "user" | "assistant", content: any) => {
    const last = out[out.length - 1];
    if (last && last.role === role) {
      const a = Array.isArray(last.content) ? last.content : [{ type: "text", text: String(last.content) }];
      const b = Array.isArray(content) ? content : [{ type: "text", text: String(content) }];
      last.content = [...a, ...b];
    } else {
      out.push({ role, content });
    }
  };

  for (const m of messages) {
    if (m.role === "system") {
      systemParts.push(m.content);
      continue;
    }
    if (m.role === "tool") {
      push("user", [
        {
          type: "tool_result",
          tool_use_id: m.tool_call_id ?? "",
          content: m.content || "(no result)",
        },
      ]);
      continue;
    }
    if (m.role === "assistant") {
      const blocks: any[] = [];
      if (m.content) blocks.push({ type: "text", text: m.content });
      for (const tc of m.tool_calls ?? []) {
        let input: unknown = {};
        try {
          input = tc.function.arguments ? JSON.parse(tc.function.arguments) : {};
        } catch {
          input = {};
        }
        blocks.push({ type: "tool_use", id: tc.id, name: tc.function.name, input });
      }
      push("assistant", blocks.length ? blocks : [{ type: "text", text: "…" }]);
      continue;
    }
    push("user", m.content);
  }

  return { system: systemParts.join("\n\n") || undefined, messages: out };
}

async function* streamAnthropic(opts: LLMOptions): AsyncGenerator<LLMIEvent> {
  const base = (opts.baseUrl || opts.provider.baseUrl).replace(/\/$/, "");
  const { system, messages } = toAnthropic(opts.messages);

  const body: Record<string, unknown> = {
    model: opts.model,
    messages,
    stream: true,
    max_tokens: opts.maxTokens && opts.maxTokens > 0 ? opts.maxTokens : 4096,
    temperature: opts.temperature ?? 0.7,
  };
  if (system) body.system = system;
  if (opts.tools?.length) {
    body.tools = opts.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.parameters,
    }));
  }

  const res = await fetchUpstream(`${base}/messages`, {
    method: "POST",
    headers: headersFor(opts.provider, opts.apiKey),
    body: JSON.stringify(body),
    signal: opts.signal,
  }, opts.provider, base);

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(friendlyHttpError(res.status, text, opts.provider));
  }
  if (!res.body) throw new Error("Empty response body from provider");

  const acc: { id: string; name: string; args: string }[] = [];
  let cur: { id: string; name: string; args: string } | null = null;
  let usage = 0;

  for await (const { data } of readSSE(res)) {
    let j: any;
    try {
      j = JSON.parse(data);
    } catch {
      continue;
    }
    const type = j.type ?? "";
    if (type === "error") throw new Error(j.error?.message ?? "provider error");
    if (type === "content_block_start" && j.content_block?.type === "tool_use") {
      cur = { id: j.content_block.id ?? `call_${acc.length}`, name: j.content_block.name ?? "", args: "" };
    } else if (type === "content_block_delta") {
      if (j.delta?.type === "text_delta" && j.delta.text) {
        yield { kind: "delta", text: j.delta.text };
      } else if (j.delta?.type === "input_json_delta" && cur) {
        cur.args += j.delta.partial_json ?? "";
      }
    } else if (type === "content_block_stop" && cur) {
      acc.push(cur);
      cur = null;
    } else if (type === "message_delta") {
      if (j.usage?.output_tokens) usage += j.usage.output_tokens;
    } else if (type === "message_start") {
      if (j.message?.usage?.input_tokens) usage += j.message.usage.input_tokens;
    }
  }

  if (acc.length) yield { kind: "tool_calls", calls: acc };
  if (usage) yield { kind: "usage", tokens: usage };
}

/* --------------------------------- Demo --------------------------------- */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function* streamDemo(opts: LLMOptions): AsyncGenerator<LLMIEvent> {
  const history = opts.messages;
  const lastUser = [...history].reverse().find((m) => m.role === "user")?.content ?? "";
  const toolNames = opts.tools?.map((t) => t.name) ?? [];
  const hasToolResult = history.some((m) => m.role === "tool");
  const already = (n: string) =>
    history.some((m) => m.role === "assistant" && m.tool_calls?.some((tc) => tc.function.name === n));

  const wantsTime = /time|date|today|clock|সময়|তারিখ/i.test(lastUser);
  const wantsCalc =
    /calculate|compute|solve|math|expression|হিসাব|কত(?:\s|্)?(?:টা)?\s*=/i.test(lastUser) ||
    /(-?\d+(?:\.\d+)?\s*[-+*/%^]\s*-?\d+(?:\.\d+)?(?:\s*[-+*/%^]\s*-?\d+(?:\.\d+)?)*)/.test(lastUser);
  const urlMatch = lastUser.match(/https?:\/\/[^\s"'<>()]+/);

  // Simulated tool-calling: pick at most one tool per user turn for the demo model.
  if (!hasToolResult && toolNames.length) {
    if (wantsTime && toolNames.includes("get_current_time") && !already("get_current_time")) {
      yield {
        kind: "tool_calls",
        calls: [{ id: `call_${Date.now()}`, name: "get_current_time", args: "{}" }],
      };
      return;
    }
    const calcMatch = lastUser.match(
      /(-?\d+(?:\.\d+)?\s*[-+*/%^]\s*-?\d+(?:\.\d+)?(?:\s*[-+*/%^]\s*-?\d+(?:\.\d+)?)*)/
    );
    if (wantsCalc && toolNames.includes("calculate") && calcMatch && !already("calculate")) {
      yield {
        kind: "tool_calls",
        calls: [
          {
            id: `call_${Date.now()}`,
            name: "calculate",
            args: JSON.stringify({ expression: calcMatch[1].replace(/\s+/g, " ").trim() }),
          },
        ],
      };
      return;
    }
    if (urlMatch && toolNames.includes("fetch_page") && !already("fetch_page")) {
      yield {
        kind: "tool_calls",
        calls: [{ id: `call_${Date.now()}`, name: "fetch_page", args: JSON.stringify({ url: urlMatch[0] }) }],
      };
      return;
    }
  }

  const results = history.filter((m) => m.role === "tool");
  const snippet = lastUser.replace(/\s+/g, " ").trim().slice(0, 140);

  let text: string;
  if (results.length) {
    const blocks = results
      .map((m) => `> **${m.tool_call_id ? "tool" : "tool"} result**\n>\n> \`${(m.content || "").slice(0, 500).replace(/\n/g, " > ")}\``)
      .join("\n\n");
    text = `I ran the tools for you and got real results:\n\n${blocks}\n\n**Answer:** the live data above is what you asked for. Connect a real provider (OpenAI, Anthropic, Gemini, …) on the **Models** page for full reasoning over this data.`;
  } else if (opts.model === "demo-smart") {
    text = `## 🧠 demo-smart reply\n\nYou asked: **"${snippet || "something interesting"}"**\n\nI'm the built-in offline demo model, so this reply is generated locally — no API key required. Here's what this dashboard can do:\n\n- **Chat** with any configured model, streaming token by token\n- **Agents** with tools — clock 🕒, calculator 🧮 and web fetch 🌐\n- **Multiple providers** — keep every API key in one place\n\n### Next step\nOpen the **Models** page and add a real key to unlock GPT, Claude, Gemini and more.`;
  } else {
    text = `**demo-fast** here 👋\n\nQuick reply to: *"${snippet || "…"}"*\n\nThis is the offline demo model — add a real API key on the **Models** page to chat with GPT, Claude, Gemini, Grok and others.`;
  }

  const chunks = text.match(/\S+\s*|\n/g) ?? [text];
  for (const c of chunks) {
    yield { kind: "delta", text: c };
    await sleep(12);
  }
}

/* --------------------------------- entry --------------------------------- */

export async function* streamLLM(opts: LLMOptions): AsyncGenerator<LLMIEvent> {
  if (opts.provider.id === "demo") {
    yield* streamDemo(opts);
    return;
  }
  if (opts.provider.native === "anthropic") {
    yield* streamAnthropic(opts);
    return;
  }
  yield* streamOpenAI(opts);
}
