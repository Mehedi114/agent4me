/**
 * Agent4Me — Admin Panel (Cloudflare Worker + KV)
 *
 * Serves:
 *   GET    /                  → admin UI (login + provider key manager)
 *   POST   /api/login         → {password} → session cookie
 *   GET    /api/status        → {auth, providers:[…]}        (session)
 *   GET    /api/keys          → {providers:{id:{key,baseUrl}}} (session OR x-admin-key)
 *   PUT    /api/keys/:id      → {key, baseUrl?} save          (session)
 *   DELETE /api/keys/:id      → clear                         (session)
 *
 * The chat client (separate repo) calls GET /api/keys with x-admin-key.
 */

const PROVIDERS = [
  { id: "openai", label: "OpenAI", color: "#10a37f" },
  { id: "anthropic", label: "Anthropic", color: "#d97757" },
  { id: "google", label: "Google Gemini", color: "#4285f4" },
  { id: "groq", label: "Groq", color: "#f55036" },
  { id: "openrouter", label: "OpenRouter", color: "#6467f2" },
  { id: "deepseek", label: "DeepSeek", color: "#4d6bfe" },
  { id: "mistral", label: "Mistral", color: "#ff7000" },
  { id: "xai", label: "xAI Grok", color: "#6b7280" },
  { id: "ollama", label: "Ollama (local)", color: "#9ca3af" },
  { id: "pollinations", label: "Pollinations (images)", color: "#ec4899", keyUrl: "https://enter.pollinations.ai" },
  { id: "tavily", label: "Tavily Search", color: "#f97316", keyUrl: "https://app.tavily.com" },
  { id: "apify", label: "Apify Actors", color: "#8b5cf6", keyUrl: "https://console.apify.com/settings/integrations" },
  { id: "github", label: "GitHub API", color: "#24292f", keyUrl: "https://github.com/settings/tokens" },
  { id: "newsapi", label: "NewsAPI", color: "#0ea5e9", keyUrl: "https://newsapi.org/account" },
  { id: "demo", label: "Demo (offline)", color: "#0284c7" },
];

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extra },
  });

const sha256Hex = async (text) => {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
};

const mask = (k) => (!k ? "" : k.length <= 8 ? "••••••" : `${k.slice(0, 4)}…${k.slice(-4)}`);

const cookieName = "a4m_admin";

async function readKeys(env) {
  try {
    const raw = env.KEYS ? await env.KEYS.get("keys") : null;
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

async function writeKeys(env, data) {
  if (env.KEYS) await env.KEYS.put("keys", JSON.stringify(data));
}

async function authed(request, env) {
  const password = env.ADMIN_PASSWORD || "admin123";
  const expected = await sha256Hex(password);
  // chat-client auth
  const adminKey = request.headers.get("x-admin-key");
  if (adminKey && env.ADMIN_API_KEY && adminKey === env.ADMIN_API_KEY) return true;
  // UI auth via header token (works in iframes / previews where cookies are blocked)
  const token = request.headers.get("x-admin-token");
  if (token && token === expected) return true;
  // UI auth via cookie (= sha256(password) — verifiable, not reversible)
  const cookie = request.headers.get("cookie") || "";
  const m = new RegExp(`(?:^|;\\s*)${cookieName}=([a-f0-9]{64})`).exec(cookie);
  if (m && m[1] === expected) return true;
  return false;
}

/* ------------------------------- UI ------------------------------- */

function renderUI() {
  return `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Agent4Me · Admin</title>
<style>
  :root{--bg:#fff;--bg2:#fafbfc;--surface:#fff;--surface2:#f1f3f5;--border:#e5e7eb;--fg:#0f1419;--muted:#6b7280;--accent:#5b5bd6;--accent2:#0284c7;--ok:#059669;--danger:#dc2626;--shadow:0 1px 2px rgba(15,20,35,.05)}
  [data-theme="dark"]{--bg:#0b0f14;--bg2:#11161d;--surface:#161b22;--surface2:#1f252e;--border:#2a313b;--fg:#e6edf3;--muted:#8b949e;--accent:#8b9cf5;--accent2:#38bdf8;--ok:#34d399;--danger:#f87171;--shadow:0 1px 2px rgba(0,0,0,.35)}
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--fg);min-height:100vh;background-image:linear-gradient(180deg,color-mix(in srgb,var(--accent) 5%,transparent),transparent 380px)}
  .wrap{max-width:880px;margin:0 auto;padding:24px 16px 60px}
  header{display:flex;align-items:center;gap:10px;padding:14px 0 22px;border-bottom:1px solid var(--border);margin-bottom:22px}
  .logo{width:34px;height:34px;border-radius:9px;background:linear-gradient(135deg,var(--accent),var(--accent2));color:#fff;display:grid;place-items:center;font-weight:800;font-size:13px}
  h1{font-size:17px;font-weight:800;letter-spacing:-.01em}
  .sub{font-size:12px;color:var(--muted)}
  .spacer{flex:1}
  .card{background:var(--surface);border:1px solid var(--border);border-radius:14px;box-shadow:var(--shadow);padding:18px;margin-bottom:16px}
  .card h2{font-size:14px;font-weight:700;margin-bottom:12px}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(255px,1fr));gap:12px}
  .p{background:var(--bg2);border:1px solid var(--border);border-radius:12px;padding:13px}
  .p .top{display:flex;align-items:center;gap:9px;margin-bottom:8px}
  .badge{width:30px;height:30px;border-radius:8px;display:grid;place-items:center;color:#fff;font-weight:800;font-size:13px;flex:none}
  .name{font-weight:700;font-size:13.5px}
  .status{margin-left:auto;font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:99px;border:1px solid var(--border);color:var(--muted);background:var(--surface2)}
  .status.on{color:var(--ok);border-color:color-mix(in srgb,var(--ok) 40%,transparent);background:color-mix(in srgb,var(--ok) 8%,transparent)}
  .hint{font-size:11.5px;color:var(--muted);font-family:ui-monospace,Menlo,monospace;margin-bottom:9px;min-height:14px}
  input{width:100%;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:8px 10px;color:var(--fg);font-size:13px;outline:none;margin-bottom:7px}
  input:focus{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 15%,transparent)}
  .row{display:flex;gap:7px}
  button{font:inherit;font-size:12.5px;font-weight:700;border-radius:8px;padding:8px 12px;cursor:pointer;border:1px solid var(--border);background:var(--surface);color:var(--fg);transition:.13s}
  button:hover{background:var(--surface2)}
  button:disabled{opacity:.5;pointer-events:none}
  .primary{background:var(--fg);border-color:var(--fg);color:var(--bg)}
  .primary:hover{opacity:.88;background:var(--fg)}
  .danger{color:var(--danger);border-color:color-mix(in srgb,var(--danger) 30%,transparent);background:transparent}
  .mini{padding:8px 10px}
  .code{background:var(--bg2);border:1px solid var(--border);border-radius:10px;padding:12px 14px;font-family:ui-monospace,Menlo,monospace;font-size:11.5px;color:var(--muted);overflow-x:auto;white-space:pre;line-height:1.6}
  .code b{color:var(--accent2);font-weight:600}
  .toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);background:var(--fg);color:var(--bg);padding:10px 18px;border-radius:99px;font-size:13px;font-weight:700;opacity:0;transition:.25s;pointer-events:none;z-index:9}
  .toast.show{opacity:1}
  .login{max-width:360px;margin:12vh auto}
  .login .logo{width:46px;height:46px;border-radius:13px;font-size:16px;margin:0 auto 16px}
  .login h1{text-align:center;font-size:19px;margin-bottom:6px}
  .login p{text-align:center;font-size:13px;color:var(--muted);margin-bottom:18px}
  .err{color:var(--danger);font-size:12.5px;margin:-2px 0 8px;display:none}
  .foot{font-size:11.5px;color:var(--muted);text-align:center;margin-top:8px}
  .link{color:var(--accent2);font-weight:700;cursor:pointer;font-size:12.5px;background:none;border:none;padding:0}
</style>
</head>
<body>
<div class="wrap" id="app">loading…</div>
<div class="toast" id="toast"></div>
<script>
var STATE = { auth: false, providers: [], url: location.origin };
var TOKEN = "";
try { TOKEN = localStorage.getItem("a4m_admin_token") || ""; } catch (e) {}

function api(path, opts) {
  opts = opts || {};
  var h = {};
  var oh = opts.headers || {};
  for (var k in oh) h[k] = oh[k];
  if (TOKEN) h["x-admin-token"] = TOKEN;
  opts.headers = h;
  return fetch(path, opts);
}

function el(html){ var d=document.createElement('div'); d.innerHTML=html.trim(); return d.firstChild; }
function toast(msg){ var t=document.getElementById('toast'); t.textContent=msg; t.classList.add('show'); setTimeout(function(){t.classList.remove('show')},1900); }

function renderLogin(){
  document.getElementById('app').innerHTML='';
  var card = el('<div class="login card">\
    <div class="logo">A4</div>\
    <h1>Admin Panel</h1>\
    <p>Manage the API keys your chat client uses.</p>\
    <input type="password" id="pw" placeholder="Password" autocomplete="current-password"/>\
    <div class="err" id="err">Wrong password</div>\
    <button class="primary" style="width:100%" id="go">Unlock</button>\
  </div>');
  document.getElementById('app').appendChild(card);
  var doLogin = function(){
    var pw = document.getElementById('pw').value;
    fetch('/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:pw})})
      .then(function(r){ return r.json().then(function(j){ if(!r.ok) throw new Error(j.error || 'login failed'); return j; }); })
      .then(function(j){ TOKEN = j.token || ''; try{ localStorage.setItem('a4m_admin_token', TOKEN); }catch(e){} load(); })
      .catch(function(e){ var el = document.getElementById('err'); el.textContent = (e && e.message) ? e.message : 'Cannot reach server'; el.style.display = 'block'; });
  };
  document.getElementById('go').onclick = doLogin;
  document.getElementById('pw').onkeydown = function(e){ if(e.key==='Enter') doLogin(); };
  document.getElementById('pw').focus();
}

function providerCard(p){
  var color = p.color || '#6b7280';
  return '<div class="p">\
    <div class="top">\
      <div class="badge" style="background:'+color+'">'+p.label.slice(0,1)+'</div>\
      <div class="name">'+p.label+'</div>\
      <div class="status'+(p.configured?' on':'')+'">'+(p.configured?'saved':'empty')+'</div>\
    </div>\
    <div class="hint">'+(p.hint?('key: '+p.hint):'')+(p.keyUrl?' · <a class="link" href="'+p.keyUrl+'" target="_blank" rel="noopener noreferrer">Get key ↗</a>':'')+'</div>\
    <input type="password" data-k="'+p.id+'" placeholder="'+(p.configured?'new key (keep current)':'paste API key')+'" autocomplete="off"/>\
    <input type="text" data-b="'+p.id+'" placeholder="base URL override (optional)" value="'+(p.baseUrl||'')+'" autocomplete="off"/>\
    <div class="row">\
      <button class="primary mini" data-save="'+p.id+'" style="flex:1">'+(p.configured?'Update':'Save key')+'</button>\
      '+(p.configured?'<button class="danger mini" data-del="'+p.id+'">Remove</button>':'')+'\
    </div>\
  </div>';
}

function renderMain(){
  var app = document.getElementById('app');
  app.innerHTML='';
  app.appendChild(el('<header>\
    <div class="logo">A4</div>\
    <div><h1>Admin Panel</h1><div class="sub">API keys for Agent4Me chat client</div></div>\
    <div class="spacer"></div>\
    <button class="mini" id="theme">◑</button>\
    <button class="mini" id="logout">Log out</button>\
  </header>'));

  var saved = STATE.providers.filter(function(p){return p.configured}).length;
  app.appendChild(el('<div class="card">\
    <h2>Connection · '+saved+'/'+STATE.providers.length+' keys saved</h2>\
    <div class="code">In your chat client repo, set <b>.env.local</b>:\\n\\n\
ADMIN_API_URL=<b>'+STATE.url+'</b>\\n\
ADMIN_API_KEY=<b>(same as ADMIN_API_KEY in this panel)</b>\\n\
DEFAULT_MODEL=gpt-4o\\n\\n\
Then keys saved here are used automatically (5-min cache).</div>\
  </div>'));

  var grid = el('<div class="card"><h2>Providers</h2><div class="grid" id="grid"></div></div>');
  app.appendChild(grid);
  var g = document.getElementById('grid');
  STATE.providers.forEach(function(p){ g.appendChild(el(providerCard(p))); });

  app.appendChild(el('<div class="foot">Keys stored in Cloudflare KV · chat client reads them via GET /api/keys</div>'));

  // handlers
  document.getElementById('logout').onclick = function(){
    TOKEN = ''; try{ localStorage.removeItem('a4m_admin_token'); }catch(e){} document.cookie = 'a4m_admin=; Max-Age=0; path=/'; load();
  };
  document.getElementById('theme').onclick = function(){
    var t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    try{ localStorage.setItem('a4m_admin_theme', t); }catch(e){}
  };
  Array.prototype.forEach.call(document.querySelectorAll('[data-save]'), function(btn){
    btn.onclick = function(){
      var id = btn.getAttribute('data-save');
      var key = document.querySelector('[data-k="'+id+'"]').value.trim();
      var baseUrl = document.querySelector('[data-b="'+id+'"]').value.trim();
      if(!key){ toast('Paste a key first'); return; }
      btn.disabled = true;
      api('/api/keys/'+id, {method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({key:key,baseUrl:baseUrl||undefined})})
        .then(function(r){ if(!r.ok) throw 0; toast('Saved ✓'); return load(); })
        .catch(function(){ btn.disabled=false; toast('Save failed'); });
    };
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-del]'), function(btn){
    btn.onclick = function(){
      var id = btn.getAttribute('data-del');
      if(!confirm('Remove this key?')) return;
      api('/api/keys/'+id, {method:'DELETE'})
        .then(function(r){ if(!r.ok) throw 0; toast('Removed'); return load(); })
        .catch(function(){ toast('Delete failed'); });
    };
  });
}

function load(){
  try{ var t = localStorage.getItem('a4m_admin_theme'); if(t) document.documentElement.dataset.theme = t; }catch(e){}
  api('/api/status').then(function(r){ return r.json(); }).then(function(s){
    STATE.auth = s.auth; STATE.providers = s.providers || [];
    if(s.auth) renderMain(); else renderLogin();
  }).catch(function(){
    document.getElementById('app').innerHTML = '<div class="login card"><h1>Cannot reach API</h1></div>';
  });
}
load();
</script>
</body>
</html>`;
}

/* ------------------------------- router ------------------------------- */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    // static UI
    if (method === "GET" && (path === "/" || path === "/index.html")) {
      return new Response(renderUI(), {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
      });
    }

    // login
    if (method === "POST" && path === "/api/login") {
      let body = {};
      try {
        body = await request.json();
      } catch {}
      const password = env.ADMIN_PASSWORD || "admin123";
      if (String(body.password ?? "") !== password) return json({ error: "wrong password" }, 401);
      const token = await sha256Hex(password);
      return json(
        { ok: true, token },
        200,
        {
          "set-cookie": `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`,
        }
      );
    }

    // status (UI)
    if (method === "GET" && path === "/api/status") {
      const ok = await authed(request, env);
      const keys = ok ? await readKeys(env) : {};
      return json({
        auth: ok,
        providers: PROVIDERS.map((p) => {
          const rec = keys[p.id];
          return {
            ...p,
            configured: Boolean(rec?.key) || p.id === "demo",
            hint: rec?.key ? mask(rec.key) : p.id === "demo" ? "no key needed" : "",
            baseUrl: rec?.baseUrl || "",
          };
        }),
      });
    }

    // key map (chat client OR session)
    if (method === "GET" && path === "/api/keys") {
      if (!(await authed(request, env))) return json({ error: "unauthorized" }, 401);
      const keys = await readKeys(env);
      const providers = {};
      for (const [id, rec] of Object.entries(keys)) {
        // Never distribute a legacy unified FreeLLMAPI credential.
        if (id === "freellmapi") continue;
        if (rec?.key) providers[id] = { key: rec.key, ...(rec.baseUrl ? { baseUrl: rec.baseUrl } : {}) };
      }
      // demo always usable by the chat client
      providers.demo = { key: "" };
      return json({ providers });
    }

    // save one key (session only)
    const putMatch = /^\/api\/keys\/([a-z0-9_-]+)$/.exec(path);
    if (method === "PUT" && putMatch) {
      if (!(await authed(request, env) && (request.headers.get("x-admin-key") ? false : true)))
        return json({ error: "login required" }, 401);
      const id = putMatch[1];
      if (id === "freellmapi") return json({ error: "FreeLLMAPI is discovery-only; use the real provider key" }, 400);
      if (!PROVIDERS.some((p) => p.id === id)) return json({ error: "unknown provider" }, 404);
      let body = {};
      try {
        body = await request.json();
      } catch {}
      const key = String(body.key ?? "").trim();
      if (!key) return json({ error: "key required" }, 400);
      const keys = await readKeys(env);
      keys[id] = {
        key,
        baseUrl: body.baseUrl ? String(body.baseUrl).trim() : keys[id]?.baseUrl || "",
        updatedAt: new Date().toISOString(),
      };
      await writeKeys(env, keys);
      return json({ ok: true, id, hint: mask(key) });
    }

    // delete one key (session only)
    if (method === "DELETE" && putMatch) {
      if (!(await authed(request, env) && (request.headers.get("x-admin-key") ? false : true)))
        return json({ error: "login required" }, 401);
      const keys = await readKeys(env);
      delete keys[putMatch[1]];
      await writeKeys(env, keys);
      return json({ ok: true });
    }

    return json({ error: "not found" }, 404);
  },
};
