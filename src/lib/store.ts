import fs from "fs";
import path from "path";
import crypto from "crypto";
import type {
  Agent,
  Battle,
  Conversation,
  DB,
  Message,
  ProviderKeyRecord,
  Run,
} from "./types";

export const uid = () => crypto.randomUUID();

const DATA_DIR = path.join(process.cwd(), ".data");
const DB_FILE = path.join(DATA_DIR, "db.json");

const EMPTY: DB = {
  providers: [],
  agents: [],
  conversations: [],
  messages: [],
  runs: [],
  battles: [],
};

/** In-memory cache so concurrent requests don't race on the file (dev server). */
const cache: { db: DB | null } = { db: null };

function ensureSeed(db: DB): DB {
  if (db.agents.length === 0 && db.conversations.length === 0 && db.runs.length === 0) {
    const now = new Date().toISOString();
    db.agents = [
      {
        id: uid(),
        name: "General Assistant",
        emoji: "🤖",
        description: "Helpful all-rounder for everyday questions and tasks.",
        model: "demo-fast",
        system:
          "You are General Assistant, a friendly and concise AI helper. Answer clearly, use markdown when it helps, and ask a follow-up question when useful.",
        temperature: 0.7,
        tools: [],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: uid(),
        name: "Research Helper",
        emoji: "🔍",
        description: "Fetches pages and uses live data (clock, calculator) to answer.",
        model: "demo-smart",
        system:
          "You are Research Helper. Use the available tools to gather facts before answering. Cite what you fetched, keep answers structured with short markdown sections.",
        temperature: 0.4,
        tools: ["get_current_time", "calculate", "fetch_page"],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: uid(),
        name: "Code Buddy",
        emoji: "💻",
        description: "Reviews, explains and writes code with careful reasoning.",
        model: "demo-fast",
        system:
          "You are Code Buddy, a senior software engineer. Give working code first, then a short explanation. Always use fenced code blocks with a language tag.",
        temperature: 0.3,
        tools: ["get_current_time", "calculate"],
        createdAt: now,
        updatedAt: now,
      },
    ];
  }
  return db;
}

function read(): DB {
  if (cache.db) return cache.db;
  let db: DB = EMPTY;
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, "utf8");
      db = { ...EMPTY, ...(JSON.parse(raw) as DB) };
    }
  } catch (e) {
    console.error("[store] failed to read db.json, starting fresh:", e);
    db = EMPTY;
  }
  db = ensureSeed(db);
  cache.db = db;
  return db;
}

/** Set once when the host filesystem is read-only (e.g. Vercel serverless). */
let persistWarned = false;

function write(db: DB): void {
  // In-memory state always updates so requests keep working even when the
  // host filesystem is read-only (serverless) — persistence is best-effort.
  cache.db = db;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DB_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2), "utf8");
    fs.renameSync(tmp, DB_FILE);
  } catch (e) {
    if (!persistWarned) {
      persistWarned = true;
      console.warn(
        "[store] file persistence unavailable (read-only host) — running in-memory:",
        (e as Error)?.message
      );
    }
  }
}

function mutate<T>(fn: (db: DB) => T): T {
  const db = read();
  const out = fn(db);
  write(db);
  return out;
}

const byUpdatedDesc = <T extends { updatedAt?: string; createdAt: string }>(a: T, b: T) =>
  (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt);

/* ---------------- providers ---------------- */

export function listProviders(): ProviderKeyRecord[] {
  return [...read().providers].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function saveProvider(rec: ProviderKeyRecord): ProviderKeyRecord {
  mutate((db) => {
    const i = db.providers.findIndex((p) => p.id === rec.id);
    if (i >= 0) db.providers[i] = rec;
    else db.providers.push(rec);
  });
  return rec;
}

export function deleteProvider(id: string): void {
  mutate((db) => {
    db.providers = db.providers.filter((p) => p.id !== id);
  });
}

/* ---------------- agents ---------------- */

export function listAgents(): Agent[] {
  return [...read().agents].sort(byUpdatedDesc);
}

export function getAgent(id: string): Agent | undefined {
  return read().agents.find((a) => a.id === id);
}

export function saveAgent(agent: Agent): Agent {
  mutate((db) => {
    const i = db.agents.findIndex((a) => a.id === agent.id);
    if (i >= 0) db.agents[i] = agent;
    else db.agents.push(agent);
  });
  return agent;
}

export function deleteAgent(id: string): void {
  mutate((db) => {
    db.agents = db.agents.filter((a) => a.id !== id);
  });
}

/* ---------------- conversations ---------------- */

export function listConversations(limit = 100): Conversation[] {
  return [...read().conversations]
    .sort(byUpdatedDesc)
    .slice(0, limit)
    .map((c) => ({ ...c, messageCount: countMessages(c.id) }));
}

export function getConversation(id: string): Conversation | undefined {
  const c = read().conversations.find((x) => x.id === id);
  return c ? { ...c, messageCount: countMessages(c.id) } : undefined;
}

function countMessages(conversationId: string): number {
  return read().messages.filter((m) => m.conversationId === conversationId).length;
}

export function saveConversation(conv: Conversation): Conversation {
  mutate((db) => {
    const i = db.conversations.findIndex((c) => c.id === conv.id);
    if (i >= 0) db.conversations[i] = conv;
    else db.conversations.push(conv);
  });
  return conv;
}

export function touchConversation(id: string, patch: Partial<Conversation>): void {
  mutate((db) => {
    const c = db.conversations.find((x) => x.id === id);
    if (c) {
      Object.assign(c, patch, { updatedAt: new Date().toISOString() });
    }
  });
}

export function deleteConversation(id: string): void {
  mutate((db) => {
    db.conversations = db.conversations.filter((c) => c.id !== id);
    db.messages = db.messages.filter((m) => m.conversationId !== id);
    db.runs = db.runs.filter((r) => r.conversationId !== id);
  });
}

/* ---------------- messages ---------------- */

export function listMessages(conversationId: string): Message[] {
  return read()
    .messages.filter((m) => m.conversationId === conversationId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function saveMessages(msgs: Message[]): void {
  if (!msgs.length) return;
  mutate((db) => {
    for (const m of msgs) {
      const i = db.messages.findIndex((x) => x.id === m.id);
      if (i >= 0) db.messages[i] = m;
      else db.messages.push(m);
    }
  });
}

/* ---------------- runs ---------------- */

export function listRuns(limit = 200): Run[] {
  return [...read().runs]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export function saveRun(run: Run): Run {
  mutate((db) => {
    const i = db.runs.findIndex((r) => r.id === run.id);
    if (i >= 0) db.runs[i] = run;
    else db.runs.push(run);
    // keep the run log bounded
    if (db.runs.length > 1000) {
      db.runs = [...db.runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 1000);
    }
  });
  return run;
}

/* ---------------- arena battles ---------------- */

export function listBattles(limit = 100): Battle[] {
  return [...read().battles]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export function getBattle(id: string): Battle | undefined {
  return read().battles.find((b) => b.id === id);
}

export function saveBattle(battle: Battle): Battle {
  mutate((db) => {
    db.battles ??= [];
    const i = db.battles.findIndex((b) => b.id === battle.id);
    if (i >= 0) db.battles[i] = battle;
    else db.battles.push(battle);
    if (db.battles.length > 500) {
      db.battles = [...db.battles]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 500);
    }
  });
  return battle;
}

/* ---------------- stats / maintenance ---------------- */

export function stats() {
  const db = read();
  const today = new Date().toISOString().slice(0, 10);
  const messagesToday = db.messages.filter((m) => m.createdAt.slice(0, 10) === today).length;
  const runsToday = db.runs.filter((r) => r.createdAt.slice(0, 10) === today).length;
  const modelUsage: Record<string, number> = {};
  for (const r of db.runs) modelUsage[r.model] = (modelUsage[r.model] ?? 0) + 1;
  const topModels = Object.entries(modelUsage)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([model, count]) => ({ model, count }));
  const tokensTotal = db.runs.reduce((s, r) => s + (r.tokens ?? 0), 0);
  const avgLatency =
    db.runs.length === 0
      ? 0
      : Math.round(db.runs.reduce((s, r) => s + r.latencyMs, 0) / db.runs.length);
  return {
    providers: db.providers.length,
    agents: db.agents.length,
    conversations: db.conversations.length,
    messages: db.messages.length,
    runs: db.runs.length,
    messagesToday,
    runsToday,
    topModels,
    tokensTotal,
    avgLatency,
  };
}

export function exportAll(): DB {
  return JSON.parse(JSON.stringify(read())) as DB;
}

export function importAll(data: Partial<DB>): void {
  mutate((db) => {
    if (Array.isArray(data.providers)) db.providers = data.providers;
    if (Array.isArray(data.agents)) db.agents = data.agents;
    if (Array.isArray(data.conversations)) db.conversations = data.conversations;
    if (Array.isArray(data.messages)) db.messages = data.messages;
    if (Array.isArray(data.runs)) db.runs = data.runs;
  });
}

export function clearAll(): void {
  write(JSON.parse(JSON.stringify(EMPTY)) as DB);
}
