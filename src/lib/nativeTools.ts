/**
 * On-device tool execution for the Android app (Capacitor).
 *
 * The chat page detects a native runtime and asks the server for
 * `clientTools: true` — the server streams tool calls back and THIS module
 * executes them on the phone (file access) or in JS (clock/calc/fetch).
 * Results are appended to the conversation and the request is re-posted.
 *
 * In a normal browser none of this runs: the server executes tools itself.
 */

export function isNativeApp(): boolean {
  try {
    return !!(window as any).Capacitor?.isNativePlatform?.();
  } catch {
    return false;
  }
}

function cap() {
  return (window as any).Capacitor;
}

function fs() {
  return cap()?.Plugins?.Filesystem;
}

function requirePath(p: unknown): string {
  const path = String(p ?? "").trim();
  if (!path.startsWith("/")) throw new Error("path must be absolute (start with /)");
  return path;
}

async function safeCalc(expr: string): Promise<string> {
  const clean = String(expr ?? "").trim();
  if (!/^[0-9+\-*/%^().\s]+$/.test(clean)) throw new Error("unsupported characters in expression");
  // eslint-disable-next-line no-new-func
  const value = Function(`"use strict"; return (${clean});`)();
  if (typeof value !== "number" || !isFinite(value)) throw new Error("not a finite number");
  return JSON.stringify({ expression: clean, value });
}

async function browserFetch(url: string): Promise<string> {
  if (!/^https?:\/\//i.test(url)) throw new Error("url must start with http(s)://");
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  const text = await res.text();
  return text
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 6000);
}

/** Execute one tool call on the device / in the browser. Returns the result string. */
export async function runLocalTool(name: string, rawArgs?: string, callId = ""): Promise<string> {
  if (name.startsWith("video_")) {
    // 1) PC Agent preferred — real FFmpeg (2 GB), HyperFrames render
    const { getPc, pcExecute, pcUpload } = await import("./pcAgent");
    const pc = getPc();
    if (pc || name === "video_render") {
      if (!pc)
        throw new Error("video_render needs the PC Agent — run it on your PC (node server.mjs --tunnel) and save URL + token in Settings → PC Agent");
      try {
        let args2: any = {};
        try {
          args2 = rawArgs ? JSON.parse(rawArgs) : {};
        } catch {
          args2 = {};
        }
        // attached files → upload to the PC first, use returned ids
        const { getAttached, registerOutput } = await import("./videoTools");
        const resolveOne = async (v: string): Promise<string> => {
          const f = getAttached(v);
          if (!f) return v;
          return pcUpload(f);
        };
        if (Array.isArray(args2.inputs)) {
          args2.inputs = await Promise.all(args2.inputs.map((x: unknown) => resolveOne(String(x))));
        } else if (typeof args2.input === "string") {
          args2.input = await resolveOne(args2.input);
        }
        const res = await pcExecute(name, args2);
        if (res.kind === "file") {
          registerOutput(callId, res.blob, res.filename);
          return JSON.stringify({
            ok: true,
            output: res.filename,
            size: res.blob.size,
            note: res.note,
            via: "pc",
          });
        }
        return res.text;
      } catch (e) {
        if (name === "video_render") throw e; // no browser fallback for render
        // otherwise fall through to in-browser ffmpeg.wasm
        console.warn("PC agent unreachable, using browser ffmpeg:", e);
      }
    }
    // 2) browser fallback (ffmpeg.wasm)
    const { runVideoTool } = await import("./videoTools");
    return runVideoTool(name, rawArgs, callId);
  }
  let args: any = {};
  try {
    args = rawArgs ? JSON.parse(rawArgs) : {};
  } catch {
    args = {};
  }

  switch (name) {
    case "get_current_time":
      return JSON.stringify(
        {
          iso: new Date().toISOString(),
          local: new Date().toLocaleString(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          unix_ms: Date.now(),
        },
        null,
        2
      );

    case "calculate":
      return safeCalc(String(args.expression ?? args.expr ?? ""));

    case "fetch_page":
      return browserFetch(String(args.url ?? ""));

    case "list_files": {
      const F = fs();
      if (!F) throw new Error("file tools need the Agent4Me Android app");
      const r = await F.readdir({ path: requirePath(args.path) });
      const files = (r?.files ?? []).map((f: any) => ({
        name: f.name,
        type: f.type,
        size: f.size,
        mtime: f.mtime,
      }));
      return JSON.stringify({ path: args.path, count: files.length, files }, null, 1).slice(0, 8000);
    }

    case "read_file": {
      const F = fs();
      if (!F) throw new Error("file tools need the Agent4Me Android app");
      const r = await F.readFile({ path: requirePath(args.path), encoding: "utf8" });
      return String(r?.data ?? "").slice(0, 20000);
    }

    case "write_file": {
      const F = fs();
      if (!F) throw new Error("file tools need the Agent4Me Android app");
      const path = requirePath(args.path);
      const data = String(args.content ?? "");
      await F.writeFile({ path, data, encoding: "utf8" });
      return `wrote ${data.length} characters to ${path}`;
    }

    default:
      throw new Error(`unknown local tool: ${name}`);
  }
}
