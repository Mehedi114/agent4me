# ⚡ Agent4Me — Agentic Dashboard

A self-hosted, mobile-friendly dashboard for **multiple LLM providers** — chat with any model,
build **agents with live tools**, and keep every API key in one encrypted place.

> Works on your PC and your phone: responsive layout (sidebar on desktop, bottom tab-bar on
> mobile), streaming chat, PWA-friendly meta tags.

## ✨ Features

| Area | What you get |
| --- | --- |
| 💬 **Chat** | Streaming multi-model chat, conversation history, regenerate, stop, copy, markdown + code blocks |
| 🤖 **Agents** | Persona + system prompt + model + temperature + **tools** (clock, calculator, web fetch) — launch with one tap |
| 🔑 **Models & keys** | OpenAI, Anthropic, Google Gemini, Groq, OpenRouter, DeepSeek, Mistral, xAI, Ollama + built-in **Demo** model (no key needed). Keys are **AES-256-GCM encrypted** server-side, never sent back to the browser |
| 📊 **Activity** | Every run with latency, tokens and the exact tool steps it took |
| 🎨 **UI** | Dark/light theme, toasts, skeletons, empty states, safe-area aware mobile nav |

## 🚀 Quick start

```bash
npm install
npm run dev        # http://localhost:3000
```

1. Open **Models** → add an API key (or just chat with the **Demo** model immediately).
2. Open **Agents** → create an agent (e.g. “Research Helper” with web-fetch enabled).
3. Chat — ask *“What's the current time?”* to watch the tool loop run live.

### Production

```bash
npm run build
npm start
```

## 🔐 Environment variables (optional)

Create `.env.local`:

```env
APP_SECRET=change-me-to-a-long-random-string   # passphrase that encrypts stored API keys
APP_PIN=1234                                   # optional PIN gate for the whole dashboard
```

## 🗄️ Storage

All data lives in `.data/db.json` (git-ignored): providers, agents, conversations, messages and
runs. Export/Import a JSON backup from **Settings**.

## 🛠️ Stack

- **Next.js 15** (App Router, route handlers with NDJSON streaming)
- **React 19 + TypeScript**
- **Tailwind CSS 3** design system with CSS-variable theming
- `react-markdown` + `remark-gfm` for chat rendering
- Provider layer: OpenAI-compatible streaming for most vendors, native Anthropic Messages API,
  and a built-in offline demo model

## 📱 Deploy

Any Node host works (Vercel, Railway, Docker, a VPS). Point your phone at the deployed URL —
keys and chats follow you because they live on the server.

## 📄 License

MIT — do whatever you like, at your own risk. Keep the dashboard on a private URL; it holds your
API keys.
