#!/usr/bin/env node
/**
 * Agent4Me PC Agent — one-time setup.
 *   node setup.mjs [--skip-tunnel]
 *
 * Installs FFmpeg (bundled binary) + HyperFrames CLI, creates the access
 * token, scaffolds the render workspace and (unless skipped) downloads
 * cloudflared so the web app can reach this PC.
 */
import { execFileSync, execSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";

const dir = path.dirname(fileURLToPath(import.meta.url));
const skipTunnel = process.argv.includes("--skip-tunnel");
const ok = (m) => console.log(`  ✅ ${m}`);
const warn = (m) => console.log(`  ⚠️  ${m}`);
const step = (m) => console.log(`\n▸ ${m}`);

console.log("Agent4Me PC Agent — setup");

// 1) Node version
step("Checking Node.js");
const major = Number(process.versions.node.split(".")[0]);
const minor = Number(process.versions.node.split(".")[1]);
if (major < 22 || (major === 22 && minor < 19)) {
  warn(`Node ${process.versions.node} found — HyperFrames needs 22.19+. FFmpeg tools will work; video render needs an update (nodejs.org).`);
} else {
  ok(`Node ${process.versions.node}`);
}

// 2) npm install (ffmpeg-static + hyperframes)
step("Installing dependencies (FFmpeg + HyperFrames) — first run only, ~1 min");
if (!existsSync(path.join(dir, "node_modules", "ffmpeg-static"))) {
  execSync("npm install --no-audit --no-fund", { cwd: dir, stdio: "inherit" });
}
ok("npm packages installed");

// 3) verify ffmpeg
step("Verifying FFmpeg");
try {
  const { default: ffmpegPath } = await import("ffmpeg-static");
  const out = execFileSync(ffmpegPath, ["-version"], { encoding: "utf8" }).split("\n")[0];
  ok(out);
} catch (e) {
  warn(`ffmpeg check failed: ${e.message}`);
}

// 4) verify hyperframes CLI
step("Verifying HyperFrames CLI");
try {
  const out = execSync("npx hyperframes --version", { cwd: dir, encoding: "utf8", timeout: 120000 }).trim();
  ok(`hyperframes ${out}`);
} catch {
  warn("hyperframes CLI not runnable yet (Node 22.19+ required for render)");
}

// 5) token
step("Access token");
const tokenFile = path.join(dir, "token.txt");
if (!existsSync(tokenFile)) {
  const token = randomBytes(18).toString("hex");
  writeFileSync(tokenFile, token + "\n", { mode: 0o600 });
  ok(`created token.txt`);
} else {
  ok("token.txt already exists");
}

// 6) render workspace (hyperframes project)
step("Preparing render workspace");
const ws = path.join(dir, "workspace");
if (!existsSync(path.join(ws, "index.html"))) {
  mkdirSync(ws, { recursive: true });
  try {
    execSync("npx hyperframes init . --skip-skills --skill=hyperframes", { cwd: ws, stdio: "inherit", timeout: 300000 });
    ok("workspace initialized");
  } catch {
    warn("hyperframes init failed — render will retry on first use (needs Node 22.19+)");
  }
} else {
  ok("workspace exists");
}

// 7) cloudflared (tunnel so the web app can reach this PC)
step("Tunnel binary (cloudflared)");
const cfName =
  process.platform === "win32"
    ? "cloudflared-windows-amd64.exe"
    : process.platform === "darwin"
      ? "cloudflared-darwin-amd64.tgz"
      : "cloudflared-linux-amd64";
const cfPath = path.join(dir, process.platform === "win32" ? "cloudflared.exe" : "cloudflared");
if (skipTunnel) {
  warn("skipped (--skip-tunnel)");
} else if (existsSync(cfPath)) {
  ok("cloudflared already downloaded");
} else {
  try {
    const url = `https://github.com/cloudflare/cloudflared/releases/latest/download/${cfName}`;
    console.log(`  downloading ${url}`);
    if (process.platform === "darwin") {
      execSync(`curl -sL "${url}" -o /tmp/cf.tgz && tar -xzf /tmp/cf.tgz -C "${dir}" cloudflared`, { stdio: "inherit" });
    } else {
      execSync(`curl -sL "${url}" -o "${cfPath}"`, { stdio: "inherit" });
    }
    if (process.platform !== "win32") execSync(`chmod +x "${cfPath}"`);
    ok("cloudflared ready");
  } catch {
    warn("cloudflared download failed — local-only mode (same-WiFi use still works)");
  }
}

console.log(`
─────────────────────────────────────
Setup done. Start the agent:

    node server.mjs            (local only)
    node server.mjs --tunnel   (public URL for the web app) ✅ recommended

Then in Agent4Me: Settings → PC Agent → paste URL + token.
Token is in: ${path.join(dir, "token.txt")}
`);
