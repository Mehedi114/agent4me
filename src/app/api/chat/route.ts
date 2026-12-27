import { NextResponse } from "next/server";
import { resolveProvider } from "@/lib/providers";
import { decrypt } from "@/lib/crypto";
import {
  getAgent,
  getConversation,
  listProviders,
  saveConversation,
  saveMessages,
  saveRun,
  touchConversation,
  uid,
} from "@/lib/store";
import { toolsByName, isLocalTool } from "@/lib/tools";
import { executeTool } from "@/lib/serverTools";
import { streamLLM, type ChatMsg } from "@/lib/llm";
import { adminKeys, entryFrom } from "@/lib/adminKeys";
import { envEntry } from "@/lib/envKeys";
import type { Message, RunStep, StreamEvent, ToolCallRec } from "@/lib/types";
import { baseInstructions } from "@/lib/instructions";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

interface ClientMsg {
  id?: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  createdAt?: string;
  toolCalls?: ToolCallRec[];
  toolCallId?: string;
  model?: string;
}

export async function POST(req: Request) {
  const enc = new TextEncoder();
  const runId = uid();
  const startedAt = Date.now();
  const steps: RunStep[] = [];
  let tokens = 0;
  let conversationId = "";
  let modelName = "";
  let providerId = "";
  let kind: "chat" | "agent" = "chat";
  let agentName: string | undefined;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (ev: StreamEvent) => {
        try {
          controller.enqueue(enc.encode(JSON.stringify(ev) + "\n"));
        } catch {
          /* client gone */
        }
      };
      let status: "ok" | "error" = "ok";

      try {
        const body = await req.json();
        const clientMsgs: ClientMsg[] = Array.isArray(body.messages) ? body.messages : [];
        if (!clientMsgs.length) throw new Error("No messages provided");
        // Arena battles stream without touching conversations/messages/runs.
        const persist = body.persist !== false;

        const agent = body.agentId ? getAgent(String(body.agentId)) : undefined;
        if (body.agentId && !agent) throw new Error("Agent not found");

        modelName = String(
          body.model || agent?.model || process.env.DEFAULT_MODEL || "demo-fast"
        ).trim();
        const prov = resolveProvider(
          modelName,
          body.provider || agent?.provider || process.env.DEFAULT_PROVIDER
        );
        providerId = prov.id;
        if (prov.discoveryOnly) {
          throw new Error("FreeLLMAPI is model discovery only. Choose a model from its real provider.");
        }
        if (prov.chat === false) {
          throw new Error(`${prov.label} is a tool integration, not a chat model. Choose a chat provider instead.`);
        }
        kind = agent ? "agent" : "chat";
        agentName = agent?.name;

        // --- API key ---
        let apiKey = "";
        let baseUrl: string | undefined;
        if (prov.id === "demo") {
          apiKey = "";
        } else if (prov.keyless) {
          apiKey = "local";
        } else {
          // local store first, then the external admin panel (Cloudflare repo)
          const rec = listProviders().find((p) => p.provider === prov.id && p.enabled);
          if (rec) {
            apiKey = decrypt(rec.apiKeyEnc);
            baseUrl = rec.baseUrl || undefined;
          } else {
            let admin = entryFrom(await adminKeys(), prov.id);
            if (!admin) admin = entryFrom(await adminKeys(true), prov.id); // stale-cache bypass
            const entry = admin?.key ? admin : envEntry(prov.id);
            if (!entry?.key) {
              throw new Error(
                `No API key for ${prov.label}. Add it in your admin panel or set ${prov.id.toUpperCase()}_API_KEY.`
              );
            }
            apiKey = entry.key;
            baseUrl = entry.baseUrl || undefined;
          }
        }

        // --- conversation + persist incoming messages ---
        const now = new Date().toISOString();
        if (persist) {
          let conv = body.conversationId ? getConversation(String(body.conversationId)) : undefined;
          if (!conv) {
            const firstUser = [...clientMsgs].reverse().find((m) => m.role === "user");
            // Trust a client-provided id so local (browser) history and the
            // server always agree on the conversation key.
            conversationId = String(body.conversationId || uid());
            conv = {
              id: conversationId,
              title: (firstUser?.content ?? "New chat").replace(/\s+/g, " ").slice(0, 60) || "New chat",
              model: modelName,
              provider: prov.id,
              agentId: agent?.id,
              messageCount: 0,
              createdAt: now,
              updatedAt: now,
            };
            saveConversation(conv);
          } else {
            conversationId = conv.id;
          }

          const toStore: Message[] = clientMsgs
            .filter((m) => m.role === "user" || m.role === "assistant" || m.role === "tool")
            .map((m) => ({
              id: m.id ?? uid(),
              conversationId,
              role: m.role,
              content: m.content ?? "",
              model: m.model,
              toolCalls: m.toolCalls,
              toolCallId: m.toolCallId,
              createdAt: m.createdAt ?? now,
            }));
          saveMessages(toStore);
        }

        send({ type: "meta", conversationId, runId });

        // --- working message array for the model ---
        // Base agentic instructions apply to EVERY provider/model (Google,
        // Groq, any key added later); the agent's own system stacks on top.
        // Client-supplied system messages are dropped — prompt comes from here.
        const system = [baseInstructions(), agent?.system].filter(Boolean).join("\n\n");
        const work: ChatMsg[] = [
          ...(system ? [{ role: "system" as const, content: system }] : []),
          ...clientMsgs
            .filter((m) => m.role !== "system")
            .map(
            (m): ChatMsg => ({
              role: m.role,
              content: m.content ?? "",
              tool_calls: m.toolCalls?.map((tc) => ({
                id: tc.id,
                type: "function" as const,
                function: { name: tc.name, arguments: tc.args },
              })),
              tool_call_id: m.toolCallId,
            })
          ),
        ];

        const toolNames: string[] =
          Array.isArray(body.tools) && body.tools.length
            ? body.tools.map(String)
            : agent?.tools ?? [];
        const defs = toolsByName(toolNames);

        // --- agent loop (max 6 tool rounds) ---
        let finalText = "";
        for (let round = 0; round < 6; round++) {
          let roundText = "";
          let pending: ToolCallRec[] = [];

          const iterator = streamLLM({
            provider: prov,
            apiKey,
            baseUrl,
            model: modelName,
            messages: work,
            tools: defs.length ? defs : undefined,
            temperature:
              body.temperature !== undefined ? Number(body.temperature) : agent?.temperature ?? 0.7,
            maxTokens: agent?.maxTokens,
            signal: req.signal,
          });

          for await (const ev of iterator) {
            if (ev.kind === "delta") {
              roundText += ev.text;
              finalText += ev.text;
              send({ type: "delta", text: ev.text });
            } else if (ev.kind === "usage") {
              tokens = ev.tokens;
            } else if (ev.kind === "tool_calls") {
              pending = ev.calls;
            }
          }

          if (!pending.length) break;

          // --- tool routing -------------------------------------------------
          // clientTools mode (native app / browser video tools): server-able
          // calls run here and stream back with ids; device/browser calls are
          // handed to the client, which executes them and re-posts the full
          // turn (hand-back rounds persist nothing — no duplicates).
          const split = !!body.clientTools;
          const serverCalls = split ? pending.filter((c) => !isLocalTool(c.name)) : pending;
          const clientCalls = split ? pending.filter((c) => isLocalTool(c.name)) : [];
          const handBack = clientCalls.length > 0;
          const persistRound = persist && !handBack;

          // record the assistant turn that requested tools
          const assistantMsgId = uid();
          work.push({
            role: "assistant",
            content: roundText,
            tool_calls: pending.map((tc) => ({
              id: tc.id,
              type: "function",
              function: { name: tc.name, arguments: tc.args },
            })),
          });
          if (persistRound)
            saveMessages([
              {
                id: assistantMsgId,
                conversationId,
                role: "assistant",
                content: roundText,
                model: modelName,
                createdAt: new Date().toISOString(),
                toolCalls: pending,
              },
            ]);

          for (const call of serverCalls) {
            send({ type: "tool", id: call.id, name: call.name, status: "start", input: call.args });
            let result: string;
            let st: RunStep["status"] = "done";
            try {
              result = await executeTool(call.name, call.args);
            } catch (e: any) {
              result = `error: ${e?.message ?? e}`;
              st = "error";
            }
            steps.push({ tool: call.name, status: st, input: call.args?.slice(0, 200), result: result.slice(0, 500) });
            send({ type: "tool", id: call.id, name: call.name, status: st, result });
            work.push({ role: "tool", content: result, tool_call_id: call.id });
            if (persistRound)
              saveMessages([
                {
                  id: uid(),
                  conversationId,
                  role: "tool",
                  content: result,
                  toolCallId: call.id,
                  createdAt: new Date().toISOString(),
                },
              ]);
          }

          if (handBack) {
            send({ type: "tool_calls", calls: clientCalls });
            send({
              type: "done",
              tokens: tokens || undefined,
              latencyMs: Date.now() - startedAt,
              model: modelName,
              provider: prov.id,
              needsTool: true,
            });
            return; // finally{} closes the stream
          }
        }

        // --- persist final assistant message ---
        const latencyMs = Date.now() - startedAt;
        if (persist) {
          saveMessages([
            {
              id: uid(),
              conversationId,
              role: "assistant",
              content: finalText,
              model: modelName,
              tokens: tokens || undefined,
              latencyMs,
              createdAt: new Date().toISOString(),
            },
          ]);
          touchConversation(conversationId, { model: modelName, provider: prov.id });

          saveRun({
            id: runId,
            kind,
            agentId: agent?.id,
            agentName,
            conversationId,
            model: modelName,
            provider: prov.id,
            status: "ok",
            steps,
            tokens: tokens || undefined,
            latencyMs,
            createdAt: new Date().toISOString(),
          });
        }

        send({ type: "done", tokens: tokens || undefined, latencyMs, model: modelName, provider: prov.id });
      } catch (e: any) {
        status = "error";
        const message = e?.name === "AbortError" ? "Generation stopped." : e?.message ?? "Something went wrong";
        if (message !== "Generation stopped.") {
          send({ type: "error", message });
          try {
            if (conversationId) {
              saveRun({
                id: runId,
                kind,
                agentName,
                conversationId,
                model: modelName || "unknown",
                provider: providerId || "unknown",
                status: "error",
                steps,
                latencyMs: Date.now() - startedAt,
                createdAt: new Date().toISOString(),
              });
            }
          } catch {
            /* ignore */
          }
        }
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
      void status;
    },
    cancel() {
      /* client disconnected */
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
