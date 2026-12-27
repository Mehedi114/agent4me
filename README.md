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

## 🔎 FreeLLMAPI model discovery (no key)

Open **Models & APIs** → **FreeLLMAPI catalog** to browse the public monthly
model catalog. Discovery reads `https://api.freellmapi.co/v1/latest` without a
FreeLLMAPI key. It does not configure a unified router or send a unified key.

To chat, choose the model's real provider card, click **Get key ↗**, then save
that provider's key in the **Admin panel** or as an environment variable. The
selected model is sent to that real provider, not through FreeLLMAPI.

## 🗄️ Storage

`.data/db.json` (git-ignored): local provider keys (optional), agents, conversations,
runs. Backup/restore from **Settings**.

## 🛠️ Stack

Next.js 15 · React 19 · TypeScript · Tailwind 3 · NDJSON streaming proxy
(OpenAI-compatible + native Anthropic + offline demo model)

## 📄 License

MIT — keep the dashboard private; it can hold keys.
