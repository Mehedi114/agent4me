# ⚡ Agent4Me — Chat Client

Clean, mobile-friendly **chat client** for multiple LLM providers — ChatGPT-style UI.
Keys & admin live in a **separate admin-panel repo** (e.g. Cloudflare Worker + KV/D1);
this app fetches them from there.

## ✨ Features

- 💬 **Chat** — streaming replies, conversation history, live tool steps (clock, calculator, web fetch), regenerate/stop/copy
- 🤖 **Agents** — persona + model + system prompt + tools, one tap to chat
- 📊 **Activity** — every run: latency, tokens, tool steps
- ⚙️ **Settings** — theme, backup export/import, optional `APP_PIN` lock
- 📱 Responsive: top nav on desktop, bottom tabs on mobile; dark & light themes

## 🔑 API keys — admin panel (Cloudflare)

Set in `.env.local`:

```env
ADMIN_API_URL=https://your-admin.example.workers.dev   # admin panel base URL
ADMIN_API_KEY=secret                                    # optional, sent as x-admin-key
DEFAULT_MODEL=gpt-4o                                   # default chat model (fallback: demo-fast)
```

**Contract** (implement in your admin repo):

```
GET {ADMIN_API_URL}/api/keys
Headers: x-admin-key: {ADMIN_API_KEY}
Response: { "providers": { "openai": { "key": "sk-…", "baseUrl": "optional" }, … } }
```

Keys are cached 5 min in memory. Local keys stored via `POST /api/providers` still win
over admin-panel keys (dev fallback).

## 🚀 Quick start

```bash
npm install
npm run dev        # http://localhost:3000
```

Zero-config: the built-in **Demo** model works immediately.

## 🆓 FreeLLMAPI (built-in)

Works with [FreeLLMAPI](https://freellmapi.co) — a local router with one key for 1000+ free models:

1. Copy the **unified key** from FreeLLMAPI → Keys page
2. Paste it in the **Admin panel** → FreeLLMAPI card; set Base URL:
   `http://127.0.0.1:31415/v1` (desktop app) or `http://localhost:3001/v1` (server)
3. Run the chat client **on the same PC** (or expose the router via a tunnel) and set:

```env
DEFAULT_PROVIDER=freellmapi
DEFAULT_MODEL=auto        # auto:fast / auto:smart also work
```

## 🗄️ Storage

`.data/db.json` (git-ignored): local provider keys (optional), agents, conversations,
runs. Backup/restore from **Settings**.

## 🛠️ Stack

Next.js 15 · React 19 · TypeScript · Tailwind 3 · NDJSON streaming proxy
(OpenAI-compatible + native Anthropic + offline demo model)

## 📄 License

MIT — keep the dashboard private; it can hold keys.
