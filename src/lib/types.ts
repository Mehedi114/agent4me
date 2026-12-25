export type Role = "user" | "assistant" | "system" | "tool";

export interface ProviderKeyRecord {
  id: string;
  provider: string; // provider id from catalog, e.g. "openai"
  /** encrypted at rest — never sent to the client */
  apiKeyEnc: string;
  /** short masked hint, e.g. "sk-1…abcd" */
  hint: string;
  baseUrl?: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Agent {
  id: string;
  name: string;
  emoji: string;
  description: string;
  model: string;
  provider?: string;
  system: string;
  temperature: number;
  maxTokens?: number;
  tools: string[]; // tool names, e.g. ["get_current_time","calculate","fetch_page"]
  createdAt: string;
  updatedAt: string;
}

export interface Conversation {
  id: string;
  title: string;
  model: string;
  provider?: string;
  agentId?: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ToolCallRec {
  id: string;
  name: string;
  args: string;
}

export interface Message {
  id: string;
  conversationId: string;
  role: Role;
  content: string;
  model?: string;
  tokens?: number;
  latencyMs?: number;
  /** assistant messages that requested tool calls */
  toolCalls?: ToolCallRec[];
  /** tool result messages reference the call id */
  toolCallId?: string;
  createdAt: string;
}

export type ToolStatus = "start" | "done" | "error";

export interface RunStep {
  tool: string;
  status: ToolStatus;
  input?: string;
  result?: string;
}

export interface Run {
  id: string;
  kind: "chat" | "agent";
  agentId?: string;
  agentName?: string;
  conversationId: string;
  model: string;
  provider: string;
  status: "ok" | "error";
  steps: RunStep[];
  tokens?: number;
  latencyMs: number;
  createdAt: string;
}

/** LMArena-style side-by-side model battle. */
export interface Battle {
  id: string;
  prompt: string;
  modelA: string;
  providerA?: string;
  modelB: string;
  providerB?: string;
  responseA: string;
  responseB: string;
  winner?: "a" | "b" | "tie" | "both_bad";
  createdAt: string;
  votedAt?: string;
}

export interface DB {
  providers: ProviderKeyRecord[];
  agents: Agent[];
  conversations: Conversation[];
  messages: Message[];
  runs: Run[];
  battles: Battle[];
}

export type StreamEvent =
  | { type: "meta"; conversationId: string; runId: string }
  | { type: "delta"; text: string }
  | { type: "tool"; id?: string; name: string; status: ToolStatus; input?: string; result?: string }
  | { type: "tool_calls"; calls: ToolCallRec[] }
  | { type: "done"; tokens?: number; latencyMs: number; model: string; provider: string; needsTool?: boolean }
  | { type: "error"; message: string };
