/**
 * PC Agent connection (Settings -> PC Agent).
 * The agent runs on the user's PC (`node server.mjs --tunnel`) and exposes a
 * public tunnel URL + token; video tools prefer it (real FFmpeg, HyperFrames
 * render) and fall back to in-browser ffmpeg.wasm when it is unreachable.
 */

export type PcConfig = { url: string; token: string };

const KEY = "a4m_pcagent";

export function getPc(): PcConfig | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const c = JSON.parse(raw);
    if (c && typeof c.url === "string" && typeof c.token === "string" && c.url && c.token) {
      return { url: c.url.replace(/\/+$/, ""), token: c.token };
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function setPc(cfg: PcConfig) {
  localStorage.setItem(KEY, JSON.stringify({ url: cfg.url.replace(/\/+$/, ""), token: cfg.token }));
}

export function clearPc() {
  localStorage.removeItem(KEY);
}

export function pcConfigured(): boolean {
  return !!getPc();
}

export async function pcStatus(): Promise<{
  ok: boolean;
  node?: string;
  ffmpeg?: boolean;
  hyperframes?: boolean;
  workspace?: boolean;
  error?: string;
}> {
  const pc = getPc();
  if (!pc) return { ok: false, error: "not configured" };
  try {
    const r = await fetch(`${pc.url}/status`, {
      headers: { "x-agent-token": pc.token },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return { ok: false, error: r.status === 401 ? "wrong token" : `HTTP ${r.status}` };
    return await r.json();
  } catch (e: any) {
    return { ok: false, error: e?.message ?? "unreachable" };
  }
}

/** Upload a file to the PC agent; returns its id for use as a tool input. */
export async function pcUpload(file: File): Promise<string> {
  const pc = getPc();
  if (!pc) throw new Error("PC Agent not configured");
  const r = await fetch(`${pc.url}/upload`, {
    method: "POST",
    headers: {
      "x-agent-token": pc.token,
      "x-filename": file.name,
      "content-type": "application/octet-stream",
    },
    body: file,
    signal: AbortSignal.timeout(300000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.id) throw new Error(j.error || `upload failed (HTTP ${r.status})`);
  return j.id;
}

export type PcExecResult =
  | { kind: "json"; text: string }
  | { kind: "file"; blob: Blob; filename: string; note: string };

/** Run a tool on the PC agent (JSON or raw-file input). */
export async function pcExecute(
  tool: string,
  args: Record<string, unknown>,
  file?: File
): Promise<PcExecResult> {
  const pc = getPc();
  if (!pc) throw new Error("PC Agent not configured");

  let r: Response;
  if (file) {
    r = await fetch(`${pc.url}/execute`, {
      method: "POST",
      headers: {
        "x-agent-token": pc.token,
        "x-tool": tool,
        "x-args": JSON.stringify(args),
        "x-filename": file.name,
        "content-type": "application/octet-stream",
      },
      body: file,
      signal: AbortSignal.timeout(15 * 60 * 1000),
    });
  } else {
    r = await fetch(`${pc.url}/execute`, {
      method: "POST",
      headers: { "x-agent-token": pc.token, "content-type": "application/json" },
      body: JSON.stringify({ tool, args }),
      signal: AbortSignal.timeout(15 * 60 * 1000),
    });
  }

  if (!r.ok) {
    const e = await r.json().catch(() => ({} as any));
    throw new Error(e.error || `PC agent HTTP ${r.status}`);
  }

  const ct = r.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    const j = await r.json();
    if (j.file && j.outName) {
      const fr = await fetch(`${pc.url}/file/${j.outName}`, {
        headers: { "x-agent-token": pc.token },
        signal: AbortSignal.timeout(5 * 60 * 1000),
      });
      if (!fr.ok) throw new Error("output fetch failed");
      return {
        kind: "file",
        blob: await fr.blob(),
        filename: `agent4me_${tool}_${j.outName}`,
        note: j.note || "",
      };
    }
    return { kind: "json", text: typeof j.text === "string" ? j.text : JSON.stringify(j) };
  }

  return {
    kind: "file",
    blob: await r.blob(),
    filename: r.headers.get("x-output-name") || `agent4me_${tool}.bin`,
    note: decodeURIComponent(r.headers.get("x-output-note") || ""),
  };
}
