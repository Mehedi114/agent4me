/**
 * Browser-side conversation history.
 *
 * Serverless hosts (Vercel) have a read-only filesystem, so the server can't
 * persist chats. The client keeps its own copy in localStorage — this powers
 * the "Recent" lists (sidebar, mobile drawer, home) and lets an old chat
 * reopen even when the server has no record of it.
 */

export type HistConv = {
  id: string;
  title: string;
  model?: string;
  provider?: string;
  agentId?: string;
  messageCount: number;
  updatedAt: string;
  createdAt?: string;
};

export type HistMsg = {
  id: string;
  role: string;
  content: string;
  model?: string;
  latencyMs?: number;
  createdAt?: string;
  error?: boolean;
  toolCalls?: unknown[];
  toolCallId?: string;
};

const KEY = "a4m_recent_v1";
const MAX_CONVS = 40;
const MAX_MSGS_PER_CONV = 60;

type Store = { convs: HistConv[]; msgs: Record<string, HistMsg[]> };

let cache: { raw: string | null; store: Store } | null = null;

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (cache && cache.raw === raw) return cache.store;
    let store: Store = { convs: [], msgs: {} };
    if (raw) {
      const s = JSON.parse(raw);
      store = {
        convs: Array.isArray(s.convs) ? s.convs : [],
        msgs: s.msgs && typeof s.msgs === "object" ? s.msgs : {},
      };
    }
    cache = { raw, store };
    return store;
  } catch {
    return { convs: [], msgs: {} };
  }
}

function persist(s: Store) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    cache = { raw: JSON.stringify(s), store: s };
  } catch {
    // quota — drop half the messages and retry once
    try {
      const ids = Object.keys(s.msgs);
      for (let i = 0; i < ids.length; i += 2) delete s.msgs[ids[i]];
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* give up silently */
    }
  }
}

function byUpdatedDesc(a: HistConv, b: HistConv) {
  return b.updatedAt.localeCompare(a.updatedAt);
}

/** All stored conversations, newest first. */
export function list(): HistConv[] {
  return load().convs.sort(byUpdatedDesc);
}

/** Messages for one conversation, or null when we have no record. */
export function getMessages(convId: string): HistMsg[] | null {
  const m = load().msgs[convId];
  return m && m.length ? m : null;
}

export function upsertConversation(conv: HistConv) {
  const s = load();
  const i = s.convs.findIndex((c) => c.id === conv.id);
  if (i >= 0) s.convs[i] = { ...s.convs[i], ...conv };
  else s.convs.push(conv);
  s.convs.sort(byUpdatedDesc);
  if (s.convs.length > MAX_CONVS) {
    const drop = s.convs.splice(MAX_CONVS);
    for (const d of drop) delete s.msgs[d.id];
  }
  persist(s);
}

export function upsertMessages(convId: string, msgs: HistMsg[]) {
  if (!msgs.length) return;
  const s = load();
  // The caller's array order IS the on-screen order — keep it as-is.
  // (Sorting by createdAt used to jumble replies: streaming messages
  // often have no timestamp yet and empty strings sort first.)
  const seen = new Set<string>();
  const ordered: HistMsg[] = [];
  for (const m of msgs) {
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    ordered.push(m);
  }
  s.msgs[convId] = ordered.slice(-MAX_MSGS_PER_CONV);
  persist(s);
}

export function removeConversation(convId: string) {
  const s = load();
  s.convs = s.convs.filter((c) => c.id !== convId);
  delete s.msgs[convId];
  persist(s);
}

/**
 * Union of server + local, newest first. Local fills in whatever the server
 * can't remember (serverless), server entries win on conflicting fields.
 */
export function mergeWithServer(server: HistConv[]): HistConv[] {
  const local = load().convs;
  const map = new Map<string, HistConv>();
  for (const c of local) map.set(c.id, c);
  for (const c of server) map.set(c.id, { ...(map.get(c.id) ?? {}), ...c });
  return [...map.values()].sort(byUpdatedDesc);
}
