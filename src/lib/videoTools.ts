/**
 * Browser-side video editing with ffmpeg.wasm (single-thread core, self-hosted
 * in /ffmpeg — copied from node_modules at build time).
 *
 * Inputs: an attached file registered by the chat composer, or a direct
 * media URL (subject to CORS). Outputs become blob download links shown on
 * the tool card. Guardrails: 100 MB input cap (phone RAM safety).
 */

const MAX_INPUT = 100 * 1024 * 1024;

type Attached = { file: File };
const attached = new Map<string, Attached>();

/** Called by the chat composer whenever the user attaches/updates files. */
export function registerVideoFiles(files: { name: string; file: File }[]) {
  attached.clear();
  for (const f of files) attached.set(f.name, f);
}

export function getAttached(name: string): File | null {
  return attached.get(name)?.file ?? null;
}

/** Register an externally-produced output (e.g. from the PC Agent). */
export function registerOutput(callId: string, blob: Blob, filename: string) {
  const prev = outputs.get(callId);
  if (prev) URL.revokeObjectURL(prev.url);
  outputs.set(callId, { url: URL.createObjectURL(blob), filename });
}

/** callId → output blob, so the tool card can show a download button. */
const outputs = new Map<string, { url: string; filename: string }>();
export function videoOutputFor(callId: string) {
  return outputs.get(callId);
}
export function clearVideoOutputs() {
  for (const o of outputs.values()) URL.revokeObjectURL(o.url);
  outputs.clear();
}

let ffmpegP: Promise<any> | null = null;
async function getFFmpeg() {
  if (!ffmpegP) {
    ffmpegP = (async () => {
      const { FFmpeg } = await import("@ffmpeg/ffmpeg");
      const ff = new FFmpeg();
      await ff.load({
        coreURL: "/ffmpeg/core.js",
        wasmURL: "/ffmpeg/core.wasm",
      });
      return ff;
    })().catch((e) => {
      ffmpegP = null;
      throw e;
    });
  }
  return ffmpegP;
}

async function resolveInput(input: string, idx = 0): Promise<{ name: string; data: Uint8Array }> {
  const key = String(input ?? "").trim();
  if (!key) throw new Error("input is required");
  const att = attached.get(key);
  if (att) {
    if (att.file.size > MAX_INPUT)
      throw new Error(`${key} is ${Math.round(att.file.size / 1e6)} MB — over the 100 MB browser limit`);
    return { name: sanitize(key), data: new Uint8Array(await att.file.arrayBuffer()) };
  }
  if (/^https?:\/\//i.test(key)) {
    const res = await fetch(key, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > MAX_INPUT)
      throw new Error(`${Math.round(buf.byteLength / 1e6)} MB — over the 100 MB browser limit`);
    const urlName = key.split("?")[0].split("/").pop() || `input${idx}.mp4`;
    return { name: sanitize(urlName), data: buf };
  }
  throw new Error(`"${key}" is not an attached file and not a URL`);
}

function sanitize(n: string) {
  return n.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || "input.bin";
}

function extOf(name: string) {
  const m = /\.([a-z0-9]+)$/i.exec(name);
  return m ? m[1].toLowerCase() : "mp4";
}

async function storeOutput(ff: any, outName: string, callId: string, mime: string) {
  const data = await ff.readFile(outName);
  const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime });
  const prev = outputs.get(callId);
  if (prev) URL.revokeObjectURL(prev.url);
  const url = URL.createObjectURL(blob);
  const filename = outName.replace(/^out\./, "agent4me_");
  outputs.set(callId, { url, filename });
  return { outName, size: blob.size, filename };
}

/**
 * Execute one video_* tool. Returns the result text (JSON) for the model;
 * the download blob is registered under `callId` for the tool card UI.
 */
export async function runVideoTool(
  name: string,
  rawArgs: string | undefined,
  callId: string
): Promise<string> {
  let args: any = {};
  try {
    args = rawArgs ? JSON.parse(rawArgs) : {};
  } catch {
    args = {};
  }

  const ff = await getFFmpeg();

  const loadIn = async (input: string, idx = 0) => {
    const { name: inName, data } = await resolveInput(input, idx);
    await ff.writeFile(inName, data);
    return inName;
  };

  switch (name) {
    case "video_info": {
      const inName = await loadIn(String(args.input ?? ""));
      let err = "";
      const onLog = (ev: any) => {
        err += (ev?.message ?? "") + "\n";
      };
      ff.on("log", onLog);
      try {
        await ff.exec(["-i", inName]);
      } catch {
        // ffmpeg exits non-zero for `-i` info-only runs — logs are what we want
      } finally {
        ff.off("log", onLog);
      }
      const info = err
        .split("\n")
        .filter((l: string) => /Duration|Stream|Input|Video|Audio/.test(l))
        .slice(0, 12)
        .join("\n");
      return JSON.stringify({ input: args.input, info: info || "no info" }, null, 1);
    }

    case "video_trim": {
      const inName = await loadIn(String(args.input ?? ""));
      const start = Number(args.start ?? 0);
      const end = Number(args.end ?? 0);
      if (!(end > start)) throw new Error("end must be greater than start");
      const outName = `out.${extOf(inName)}`;
      await ff.exec([
        "-ss", String(start), "-to", String(end), "-i", inName,
        "-c", "copy", "-avoid_negative_ts", "make_zero", outName,
      ]);
      const r = await storeOutput(ff, outName, callId, "video/mp4");
      return JSON.stringify({ ok: true, ...r, seconds: `${start} → ${end}` });
    }

    case "video_join": {
      const list: string[] = Array.isArray(args.inputs) ? args.inputs.slice(0, 4) : [];
      if (list.length < 2) throw new Error("need 2-4 inputs");
      const names: string[] = [];
      for (let i = 0; i < list.length; i++) names.push(await loadIn(String(list[i]), i));
      const listTxt = names.map((n) => `file '${n}'`).join("\n");
      await ff.writeFile("concat.txt", new TextEncoder().encode(listTxt));
      const outName = `out.${extOf(names[0])}`;
      await ff.exec([
        "-f", "concat", "-safe", "0", "-i", "concat.txt",
        "-c", "copy", outName,
      ]);
      const r = await storeOutput(ff, outName, callId, "video/mp4");
      return JSON.stringify({ ok: true, ...r, joined: list.length });
    }

    case "video_extract_audio": {
      const inName = await loadIn(String(args.input ?? ""));
      const outName = "out.m4a";
      await ff.exec(["-i", inName, "-vn", "-c:a", "aac", "-b:a", "128k", outName]);
      const r = await storeOutput(ff, outName, callId, "audio/mp4");
      return JSON.stringify({ ok: true, ...r });
    }

    case "video_to_gif": {
      const inName = await loadIn(String(args.input ?? ""));
      const start = Number(args.start ?? 0);
      const end = args.end !== undefined ? Number(args.end) : NaN;
      const outName = "out.gif";
      const vf = "fps=12,scale=480:-1:flags=lanczos";
      const argsArr = ["-y"];
      if (start > 0) argsArr.push("-ss", String(start));
      if (Number.isFinite(end)) argsArr.push("-to", String(end));
      argsArr.push("-i", inName, "-vf", vf, "-loop", "0", outName);
      await ff.exec(argsArr);
      const r = await storeOutput(ff, outName, callId, "image/gif");
      return JSON.stringify({ ok: true, ...r });
    }

    default:
      throw new Error(`unknown video tool: ${name}`);
  }
}
