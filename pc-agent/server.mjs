#!/usr/bin/env node
/**
 * Agent4Me PC Agent — local video worker.
 *   node server.mjs [--tunnel] [--port 4747]
 *
 * Endpoints (token via `x-agent-token`):
 *   GET  /status          — health + capability report
 *   POST /upload          — raw file body, x-filename header → {id}
 *   POST /execute         — JSON {tool, args} OR raw file (x-tool/x-args/x-filename)
 *   GET  /file/:id        — download a produced output (30 min TTL)
 *
 * Tools: video_info | video_trim | video_join | video_extract_audio |
 *        video_to_gif  (real FFmpeg, no browser memory limits)
 *        video_render  (HyperFrames: HTML project → MP4)
 */
import http from "node:http";
import { spawn, execSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  statSync,
  unlinkSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";

const dir = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || arg("--port") || 4747);
const TUNNEL = process.argv.includes("--tunnel");
const TMP = path.join(dir, ".tmp");
const UPLOADS = path.join(TMP, "uploads");
const OUTPUTS = path.join(TMP, "outputs");
const WS = path.join(dir, "workspace");
mkdirSync(UPLOADS, { recursive: true });
mkdirSync(OUTPUTS, { recursive: true });

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const tokenFile = path.join(dir, "token.txt");
const TOKEN = existsSync(tokenFile) ? readFileSync(tokenFile, "utf8").trim() : "";
if (!TOKEN) {
  console.error("token.txt missing — run: node setup.mjs");
  process.exit(1);
}

let ffmpegPath = process.env.FFMPEG_PATH || "";
if (!ffmpegPath) {
  try {
    const { default: p } = await import("ffmpeg-static");
    ffmpegPath = p || "";
  } catch {
    /* not installed — fall back to system ffmpeg */
  }
  if (!ffmpegPath) ffmpegPath = "ffmpeg";
}

function hyperAvailable() {
  try {
    return Number(process.versions.node.split(".")[0]) >= 22;
  } catch {
    return false;
  }
}

/* ------------------------------ helpers ------------------------------ */

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { shell: process.platform === "win32", ...opts });
    let out = "";
    let err = "";
    const t = setTimeout(() => {
      try {
        p.kill("SIGKILL");
      } catch {}
      resolve({ code: -1, out, err: err + "\n[timed out]" });
    }, opts.timeoutMs || 10 * 60 * 1000);
    p.stdout?.on("data", (d) => (out += d));
    p.stderr?.on("data", (d) => (err += d));
    p.on("close", (code) => {
      clearTimeout(t);
      resolve({ code, out, err });
    });
    p.on("error", (e) => {
      clearTimeout(t);
      resolve({ code: -1, out, err: String(e) });
    });
  });
}

async function resolveInput(input) {
  const key = String(input ?? "").trim();
  if (!key) throw new Error("input is required");
  if (/^[a-f0-9]{16,}$/i.test(key)) {
    const p = path.join(UPLOADS, key);
    if (existsSync(p)) return p;
    throw new Error(`uploaded file ${key} not found (expired?)`);
  }
  if (/^https?:\/\//i.test(key)) {
    const id = randomBytes(8).toString("hex") + ".bin";
    const dest = path.join(UPLOADS, id);
    const res = await fetch(key, { signal: AbortSignal.timeout(120000) });
    if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > 2 * 1024 * 1024 * 1024) throw new Error("file over 2 GB");
    writeFileSync(dest, buf);
    return dest;
  }
  throw new Error(`"${key}" is not an upload id or URL`);
}

function outId(ext) {
  return randomBytes(8).toString("hex") + "." + ext;
}

async function ffmpegOp(tool, args) {
  if (!ffmpegPath) throw new Error("FFmpeg not installed — run: node setup.mjs");
  const json = (text) => JSON.stringify({ ok: true, text });

  switch (tool) {
    case "video_info": {
      const input = await resolveInput(args.input);
      const r = await run(ffmpegPath, ["-i", input], { timeoutMs: 60000 });
      const lines = (r.err || "")
        .split("\n")
        .filter((l) => /Duration|Stream|Input/.test(l))
        .slice(0, 12)
        .join("\n");
      return { file: false, body: json(lines || "no info") };
    }
    case "video_trim": {
      const input = await resolveInput(args.input);
      const start = Number(args.start ?? 0);
      const end = Number(args.end ?? 0);
      if (!(end > start)) throw new Error("end must be greater than start");
      const ext = path.extname(input).slice(1) || "mp4";
      const outName = outId(ext);
      const r = await run(ffmpegPath, [
        "-y", "-ss", String(start), "-i", input, "-t", String(end - start),
        "-c", "copy", "-avoid_negative_ts", "make_zero",
        path.join(OUTPUTS, outName),
      ]);
      if (r.code !== 0) throw new Error("ffmpeg trim failed: " + (r.err || "").split("\n").slice(-3).join(" "));
      return fileResult(outName, `${start} -> ${end}s`);
    }
    case "video_join": {
      const list = Array.isArray(args.inputs) ? args.inputs.slice(0, 8) : [];
      if (list.length < 2) throw new Error("need 2-8 inputs");
      const paths = [];
      for (let i = 0; i < list.length; i++) paths.push(await resolveInput(list[i]));
      const listFile = path.join(TMP, `concat-${randomBytes(4).toString("hex")}.txt`);
      writeFileSync(listFile, paths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n"));
      const outName = outId(path.extname(paths[0]).slice(1) || "mp4");
      const r = await run(ffmpegPath, [
        "-y", "-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy",
        path.join(OUTPUTS, outName),
      ]);
      unlinkSync(listFile);
      if (r.code !== 0)
        throw new Error(
          "join failed (clips may differ in codec): " + (r.err || "").split("\n").slice(-2).join(" ")
        );
      return fileResult(outName, `joined ${list.length} clips`);
    }
    case "video_extract_audio": {
      const input = await resolveInput(args.input);
      const outName = outId("m4a");
      const r = await run(ffmpegPath, ["-y", "-i", input, "-vn", "-c:a", "aac", "-b:a", "128k", path.join(OUTPUTS, outName)]);
      if (r.code !== 0) throw new Error("audio extract failed");
      return fileResult(outName, "audio track (.m4a)");
    }
    case "video_to_gif": {
      const input = await resolveInput(args.input);
      const start = Number(args.start ?? 0);
      const end = args.end !== undefined ? Number(args.end) : NaN;
      const outName = outId("gif");
      const a = ["-y"];
      if (start > 0) a.push("-ss", String(start));
      if (Number.isFinite(end)) a.push("-to", String(end));
      a.push("-i", input, "-vf", "fps=12,scale=480:-1:flags=lanczos", "-loop", "0", path.join(OUTPUTS, outName));
      const r = await run(ffmpegPath, a);
      if (r.code !== 0) throw new Error("gif failed");
      return fileResult(outName, "GIF (480px, 12fps)");
    }
    default:
      throw new Error(`unknown ffmpeg tool: ${tool}`);
  }
}

function fileResult(outName, note) {
  return { file: true, outName, note };
}

async function hyperRender(args) {
  if (!hyperAvailable())
    throw new Error("HyperFrames render needs Node.js 22.19+ (current: " + process.versions.node + ")");
  const files = args && typeof args.files === "object" ? args.files : null;
  if (!files || !Object.keys(files).length) throw new Error("files {path: content} required (at least index.html)");

  for (const [rel, content] of Object.entries(files)) {
    const clean = String(rel).replace(/\\/g, "/").replace(/^\/+/, "");
    if (clean.includes("..") || !/^[a-zA-Z0-9_\-./]+\.(html|css|js|json|md)$/i.test(clean))
      throw new Error(`illegal project path: ${rel}`);
    const dest = path.join(WS, clean);
    if (!dest.startsWith(WS)) throw new Error("illegal path");
    mkdirSync(path.dirname(dest), { recursive: true });
    writeFileSync(dest, String(content));
  }

  const check = await run("npx hyperframes check --json", { cwd: WS, timeoutMs: 180000 });
  const lint = (check.out || check.err || "").slice(0, 1500);

  const before = newestMp4(WS);
  const r = await run("npx hyperframes render", { cwd: WS, timeoutMs: 15 * 60 * 1000 });
  if (r.code !== 0) {
    const tail = (r.err || r.out || "").split("\n").slice(-12).join("\n");
    throw new Error("render failed:\n" + tail + (lint ? "\ncheck said: " + lint : ""));
  }
  const after = newestMp4(WS);
  const mp4 = after && after !== before ? after : newestMp4(WS);
  if (!mp4) throw new Error("render finished but no MP4 found");
  const outName = outId("mp4");
  execSync(`cp "${mp4}" "${path.join(OUTPUTS, outName)}"`);
  return { file: true, outName, note: "rendered MP4 (HyperFrames)" };
}

function newestMp4(root) {
  let best = null;
  let bestM = 0;
  const walk = (d, depth) => {
    if (depth > 5) return;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (/\.mp4$/i.test(e.name)) {
        const m = statSync(p).mtimeMs;
        if (m > bestM) {
          bestM = m;
          best = p;
        }
      }
    }
  };
  try {
    walk(root, 0);
  } catch {}
  return best;
}

/* ------------------------------ http ------------------------------ */

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type, x-agent-token, x-tool, x-args, x-filename",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};

function send(res, code, body, headers = {}) {
  const data = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(code, { ...CORS, ...headers });
  res.end(data);
}

function readBody(req, cap = 2.5 * 1024 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let n = 0;
    req.on("data", (c) => {
      n += c.length;
      if (n > cap) {
        reject(new Error("body too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (req.method === "OPTIONS") return send(res, 204, "");

    if (url.pathname === "/status") {
      if (req.headers["x-agent-token"] !== TOKEN) return send(res, 401, { error: "bad token" });
      return send(res, 200, {
        ok: true,
        agent: "agent4me-pc",
        node: process.versions.node,
        ffmpeg: !!ffmpegPath,
        hyperframes: hyperAvailable(),
        workspace: existsSync(path.join(WS, "index.html")),
      });
    }

    if (req.headers["x-agent-token"] !== TOKEN) return send(res, 401, { error: "bad token" });

    if (req.method === "POST" && url.pathname === "/upload") {
      const body = await readBody(req);
      const name = (req.headers["x-filename"] || "file.bin").toString().replace(/[^\w.\- ]/g, "_").slice(0, 120);
      const id = randomBytes(8).toString("hex");
      writeFileSync(path.join(UPLOADS, id), body);
      return send(res, 200, { ok: true, id, name, size: body.length });
    }

    if (req.method === "GET" && url.pathname.startsWith("/file/")) {
      const name = path.basename(url.pathname.slice(6));
      const p = path.join(OUTPUTS, name);
      if (!existsSync(p)) return send(res, 404, { error: "not found (30 min TTL)" });
      const ext = path.extname(name).toLowerCase();
      const mime =
        ext === ".mp4"
          ? "video/mp4"
          : ext === ".gif"
            ? "image/gif"
            : ext === ".m4a"
              ? "audio/mp4"
              : "application/octet-stream";
      return send(res, 200, readFileSync(p), {
        "content-type": mime,
        "content-disposition": `attachment; filename="${name}"`,
      });
    }

    if (req.method === "POST" && (url.pathname === "/execute" || url.pathname === "/render")) {
      let tool, args;
      if (req.headers["content-type"]?.includes("application/json")) {
        const body = JSON.parse((await readBody(req, 64 * 1024 * 1024)).toString("utf8"));
        tool = body.tool;
        args = body.args || {};
      } else {
        tool = (req.headers["x-tool"] || "").toString();
        try {
          args = JSON.parse((req.headers["x-args"] || "{}").toString());
        } catch {
          args = {};
        }
        const body = await readBody(req);
        const id = randomBytes(8).toString("hex");
        writeFileSync(path.join(UPLOADS, id), body);
        if (args.input === undefined || args.input === "") args.input = id;
        if (Array.isArray(args.inputs) && args.inputs.includes("__current__"))
          args.inputs = args.inputs.map((x) => (x === "__current__" ? id : x));
      }

      if (tool === "video_render" || url.pathname === "/render") {
        const r = await hyperRender(args);
        return send(res, 200, r, { "content-type": "application/json" });
      }

      const r = await ffmpegOp(tool, args);
      if (r.file) {
        const p = path.join(OUTPUTS, r.outName);
        return send(res, 200, readFileSync(p), {
          "content-type": "application/octet-stream",
          "x-output-name": `agent4me_${tool}_${r.outName}`,
          "x-output-note": encodeURIComponent(r.note || ""),
        });
      }
      return send(res, 200, r.body, { "content-type": "application/json" });
    }

    send(res, 404, { error: "not found" });
  } catch (e) {
    send(res, 500, { error: String(e?.message || e) });
  }
});

// purge old outputs/uploads every 10 min
setInterval(() => {
  try {
    const cutoff = Date.now() - 30 * 60 * 1000;
    for (const f of readdirSync(OUTPUTS)) {
      const p = path.join(OUTPUTS, f);
      if (statSync(p).mtimeMs < cutoff) unlinkSync(p);
    }
    for (const f of readdirSync(UPLOADS)) {
      const p = path.join(UPLOADS, f);
      if (statSync(p).mtimeMs < cutoff) unlinkSync(p);
    }
  } catch {}
}, 10 * 60 * 1000).unref?.();

server.listen(PORT, "0.0.0.0", () => {
  console.log(`
Agent4Me PC Agent running
  local:   http://localhost:${PORT}
  token:   ${TOKEN.slice(0, 6)}... (full token in token.txt)
  ffmpeg:  ${ffmpegPath ? "yes" : "NO - run node setup.mjs"}
  render:  ${hyperAvailable() ? "hyperframes ready" : "needs Node 22.19+"}
`);
  if (TUNNEL) startTunnel();
  else console.log("Local only. For web-app access run: node server.mjs --tunnel\n");
});

function startTunnel() {
  const cf = process.platform === "win32" ? path.join(dir, "cloudflared.exe") : path.join(dir, "cloudflared");
  if (!existsSync(cf)) {
    console.log("cloudflared missing - run: node setup.mjs");
    return;
  }
  const p = spawn(cf, ["tunnel", "--url", `http://localhost:${PORT}`], { stdio: ["ignore", "pipe", "pipe"] });
  let buf = "";
  const onLine = (line) => {
    const m = line.match(/https:\/\/[a-z0-9\-]+\.trycloudflare\.com/);
    if (m) {
      console.log(`
-------------------------------------------------
 Public URL (Agent4Me -> Settings -> PC Agent):

   ${m[0]}

   Token: ${TOKEN}
-------------------------------------------------
`);
    }
  };
  p.stdout.on("data", (d) => {
    buf += d;
    buf.split("\n").forEach(onLine);
  });
  p.stderr.on("data", (d) => {
    buf += d;
    buf.split("\n").forEach(onLine);
  });
  p.on("close", () => console.log("tunnel closed"));
}
