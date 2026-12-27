# Agent4Me — Admin Panel

Cloudflare Worker that stores your LLM **API keys** (in KV) and serves them to the
chat client (`Agent4Me` repo) via `GET /api/keys`.

## 🔑 Default credentials (local)

- UI password: `admin123` (override with `ADMIN_PASSWORD`)
- Chat client key: `change-me-admin-key` (override with `ADMIN_API_KEY`)

## ▶ Run locally (no Cloudflare needed)

```bash
cd admin
node local.mjs          # → http://localhost:4000
```

Keys persist in `admin/.data.json`.

## ☁️ Deploy to Cloudflare

```bash
cd admin
npx wrangler kv namespace create agent4me-admin     # copy the id…
# paste id into wrangler.toml under [[kv_namespaces]]
npx wrangler secret put ADMIN_PASSWORD              # strong password for the UI
npx wrangler secret put ADMIN_API_KEY               # shared secret for the chat client
npx wrangler deploy                                 # → https://agent4me-admin.<account>.workers.dev
```

## 🔗 Connect the chat client

In the chat repo `.env.local`:

```env
ADMIN_API_URL=https://agent4me-admin.<account>.workers.dev
ADMIN_API_KEY=<same value as the worker's ADMIN_API_KEY>
DEFAULT_MODEL=gpt-4o
```

## 📡 API

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/` | — | Admin UI |
| POST | `/api/login` | password | Sets session cookie |
| GET | `/api/status` | session | UI state + masked hints |
| GET | `/api/keys` | session **or** `x-admin-key` | Full key map for the chat client |
| PUT | `/api/keys/:id` | session only | Save a provider key |
| DELETE | `/api/keys/:id` | session only | Remove a provider key |

Additional tool integrations: `pollinations` (image generation), `tavily`
(web search/extract), `apify` (Actor runs/datasets), `github` (repository and
issue/code search), and `newsapi` (news search). Wikipedia search is keyless.
FreeLLMAPI is discovery-only: its public monthly catalog loads through the chat app,
and this panel has no FreeLLMAPI key card. OpenRouter model discovery loads
through the chat app. Chat keys belong to the real providers and remain here
or in environment variables.
