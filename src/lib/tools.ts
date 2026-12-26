export interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  /** Executed on the user's device (Android app), never on the server. */
  local?: boolean;
}

export const TOOL_CATALOG: (ToolDef & { label: string; emoji: string })[] = [
  {
    name: "get_current_time",
    label: "Clock",
    emoji: "🕒",
    description: "Get the current date and time (with timezone).",
    parameters: { type: "object", properties: {}, required: [] },
  },
  {
    name: "calculate",
    label: "Calculator",
    emoji: "🧮",
    description:
      "Evaluate a math expression such as '12 * (3 + 4) / 2'. Supports + - * / % ^ and parentheses.",
    parameters: {
      type: "object",
      properties: { expression: { type: "string", description: "The math expression to evaluate" } },
      required: ["expression"],
    },
  },
  {
    name: "fetch_page",
    label: "Web fetch",
    emoji: "🌐",
    description:
      "Download a web page URL and return its readable text content (up to ~6000 characters).",
    parameters: {
      type: "object",
      properties: { url: { type: "string", description: "Absolute http(s) URL to fetch" } },
      required: ["url"],
    },
  },
  {
    name: "image_generate",
    label: "Generate image",
    emoji: "🎨",
    description:
      "Generate one to four images from a text prompt. Uses FreeLLMAPI when its key is configured, otherwise Pollinations (keyed or free keyless, rate-limited). Returns image URLs and shows the image on the tool card. args: prompt, optional provider (freellmapi or pollinations), model, size (for example 1024x1024), n (1-4).",
    parameters: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "Detailed image prompt" },
        provider: { type: "string", enum: ["freellmapi", "pollinations"] },
        model: { type: "string", description: "Optional image model id; auto for FreeLLMAPI" },
        size: { type: "string", description: "Width x height, e.g. 1024x1024" },
        n: { type: "number", description: "Number of images, 1-4" },
      },
      required: ["prompt"],
    },
  },
  {
    name: "tavily_search",
    label: "Tavily web search",
    emoji: "🔎",
    description:
      "Search the live web with Tavily and return cited results plus an optional answer. Uses the Tavily key from the admin panel when configured; keyless fair-use access is attempted otherwise.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query" },
        max_results: { type: "number", description: "Results to return, 1-20 (default 5)" },
        search_depth: { type: "string", enum: ["basic", "advanced", "fast", "ultra-fast"] },
      },
      required: ["query"],
    },
  },
  {
    name: "tavily_extract",
    label: "Tavily page extract",
    emoji: "📄",
    description: "Extract readable page content from one to ten URLs with Tavily.",
    parameters: {
      type: "object",
      properties: {
        urls: { type: "array", items: { type: "string" }, description: "HTTP(S) page URLs" },
        url: { type: "string", description: "A single page URL (alternative to urls)" },
      },
      required: [],
    },
  },
  {
    name: "apify_run_actor",
    label: "Run Apify Actor",
    emoji: "🕷️",
    description:
      "Run an Apify Actor by ID or username~name and optionally wait up to 60 seconds for its dataset. Uses the Apify token from the admin panel when configured; public actors can run anonymously.",
    parameters: {
      type: "object",
      properties: {
        actor: { type: "string", description: "Actor ID or username~actor-name" },
        input: { type: "object", description: "Actor input JSON" },
        wait: { type: "number", description: "Seconds to wait for completion, 0-60" },
      },
      required: ["actor"],
    },
  },
  {
    name: "apify_get_run",
    label: "Apify run status",
    emoji: "📊",
    description: "Get the current status and metadata of an Apify Actor run by run ID.",
    parameters: {
      type: "object",
      properties: { runId: { type: "string", description: "Apify Actor run ID" } },
      required: ["runId"],
    },
  },
  {
    name: "apify_dataset",
    label: "Apify dataset items",
    emoji: "📦",
    description: "Read up to 100 items from an Apify dataset by dataset ID.",
    parameters: {
      type: "object",
      properties: { datasetId: { type: "string", description: "Apify dataset ID" } },
      required: ["datasetId"],
    },
  },
  {
    name: "wikipedia_search",
    label: "Wikipedia search",
    emoji: "📚",
    description: "Search Wikipedia without an API key and return matching article titles, snippets and URLs.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Wikipedia search query" },
        lang: { type: "string", description: "Wikipedia language code, default en" },
      },
      required: ["query"],
    },
  },
  {
    name: "github_search",
    label: "GitHub search",
    emoji: "🐙",
    description:
      "Search GitHub repositories, issues or code. Uses the optional GitHub token from the admin panel; code search requires a token.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "GitHub search query" },
        kind: { type: "string", enum: ["repositories", "issues", "code"], description: "Search type, default repositories" },
      },
      required: ["query"],
    },
  },
  {
    name: "news_search",
    label: "News search",
    emoji: "📰",
    description: "Search current news articles with NewsAPI. Add the NewsAPI key in Models or the admin panel.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "News search query" },
        pageSize: { type: "number", description: "Number of articles, 1-20" },
      },
      required: ["query"],
    },
  },
  {
    name: "list_files",
    label: "List folder",
    emoji: "📁",
    local: true,
    description:
      "List the files and folders inside a directory on the user's device (available in the Android app only).",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Absolute folder path, e.g. /storage/emulated/0/Download" },
      },
      required: ["path"],
    },
  },
  {
    name: "read_file",
    label: "Read file",
    emoji: "📄",
    local: true,
    description:
      "Read a text file from the user's device (Android app only). Returns up to 20k characters.",
    parameters: {
      type: "object",
      properties: { path: { type: "string", description: "Absolute file path" } },
      required: ["path"],
    },
  },
  {
    name: "write_file",
    label: "Write file",
    emoji: "📝",
    local: true,
    description: "Write text content to a file on the user's device (Android app only).",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Absolute file path" },
        content: { type: "string", description: "Text content to write" },
      },
      required: ["path", "content"],
    },
  },
  {
    name: "video_info",
    label: "Video info",
    emoji: "ℹ️",
    local: true,
    description:
      "Inspect a video: duration, streams and format. Input = an attached video file name or a direct media URL.",
    parameters: {
      type: "object",
      properties: { input: { type: "string", description: "Attached file name or http(s) media URL" } },
      required: ["input"],
    },
  },
  {
    name: "video_trim",
    label: "Trim video",
    emoji: "✂️",
    local: true,
    description:
      "Cut a section out of a video (seconds, e.g. start 2.5 end 8). Runs in the user's browser; the result is a download link. Input max 100 MB.",
    parameters: {
      type: "object",
      properties: {
        input: { type: "string", description: "Attached file name or http(s) media URL" },
        start: { type: "number", description: "Start seconds" },
        end: { type: "number", description: "End seconds" },
      },
      required: ["input", "start", "end"],
    },
  },
  {
    name: "video_join",
    label: "Join videos",
    emoji: "🔗",
    local: true,
    description:
      "Concatenate 2-4 videos (same format works best) into one. Runs in the user's browser; result is a download link.",
    parameters: {
      type: "object",
      properties: {
        inputs: {
          type: "array",
          items: { type: "string" },
          description: "Attached file names or URLs, in order (2-4)",
        },
      },
      required: ["inputs"],
    },
  },
  {
    name: "video_extract_audio",
    label: "Extract audio",
    emoji: "🎵",
    local: true,
    description: "Pull the audio track out of a video as an .m4a file. Browser-side; returns a download link.",
    parameters: {
      type: "object",
      properties: { input: { type: "string", description: "Attached file name or http(s) media URL" } },
      required: ["input"],
    },
  },
  {
    name: "video_to_gif",
    label: "Video → GIF",
    emoji: "🎞️",
    local: true,
    description: "Convert a short video clip to GIF (480px wide, 12 fps). Browser-side; returns a download link.",
    parameters: {
      type: "object",
      properties: {
        input: { type: "string", description: "Attached file name or http(s) media URL" },
        start: { type: "number", description: "Optional start seconds" },
        end: { type: "number", description: "Optional end seconds" },
      },
      required: ["input"],
    },
  },
  {
    name: "video_render",
    label: "Render video",
    emoji: "🎬",
    local: true,
    description:
      "Render an HTML composition to MP4 with HyperFrames on the user's connected PC (1920x1080, 30fps). " +
      "args.files = map of project paths to content, at least index.html (e.g. {'index.html': '<html>...', 'compositions/scene.html': '...'}). " +
      "HyperFrames contract: root element carries data-duration (seconds, video length); every timed element has class=\"clip\", data-start and data-duration (seconds); " +
      "one paused GSAP timeline per composition registered as window.__timelines[\"<data-composition-id>\"] = tl; no Date.now(), no unseeded Math.random(), no network/timers/repeat:-1; " +
      "media/fonts under assets/ (relative paths); styles/markup/scripts of scenes live inside <template> in compositions/*.html with the root styled as #root. " +
      "Requires the PC Agent (Settings → PC Agent).",
    parameters: {
      type: "object",
      properties: {
        files: {
          type: "object",
          description: "Project files: { 'index.html': '...', 'compositions/scene.html': '...' }",
        },
      },
      required: ["files"],
    },
  },
];

/** True when the tool must run on the client (browser / phone), not the server. */
export function isLocalTool(name: string): boolean {
  return TOOL_CATALOG.some((t) => t.name === name && t.local);
}

export function toolsByName(names: string[]): ToolDef[] {
  return TOOL_CATALOG.filter((t) => names.includes(t.name));
}

/* ------------------------- safe expression evaluator ------------------------- */

function evalExpr(src: string): number {
  let i = 0;
  const s = src.replace(/\s+/g, "");

  function peek(): string {
    return s[i];
  }
  function eat(ch: string): boolean {
    if (s[i] === ch) {
      i++;
      return true;
    }
    return false;
  }

  function parseExpr(): number {
    let v = parseTerm();
    for (;;) {
      if (eat("+")) v += parseTerm();
      else if (eat("-")) v -= parseTerm();
      else return v;
    }
  }
  function parseTerm(): number {
    let v = parsePower();
    for (;;) {
      if (eat("*")) v *= parsePower();
      else if (eat("/")) v /= parsePower();
      else if (eat("%")) v %= parsePower();
      else return v;
    }
  }
  function parsePower(): number {
    const base = parseUnary();
    if (eat("^")) return Math.pow(base, parsePower());
    return base;
  }
  function parseUnary(): number {
    if (eat("-")) return -parseUnary();
    if (eat("+")) return parseUnary();
    return parseAtom();
  }
  function parseAtom(): number {
    if (eat("(")) {
      const v = parseExpr();
      if (!eat(")")) throw new Error("missing )");
      return v;
    }
    const start = i;
    while (i < s.length && /[0-9.]/.test(s[i])) i++;
    if (start === i) throw new Error(`unexpected character at ${i}`);
    const n = parseFloat(s.slice(start, i));
    if (Number.isNaN(n)) throw new Error("not a number");
    return n;
  }

  const out = parseExpr();
  if (i !== s.length) throw new Error("trailing characters");
  if (!Number.isFinite(out)) throw new Error("result is not finite");
  return out;
}

/* ------------------------------ html → text ------------------------------ */

function htmlToText(html: string): string {
  let t = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr|br|section|article)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const entities: Record<string, string> = {
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
    "&apos;": "'",
    "&nbsp;": " ",
    "&#x27;": "'",
    "&#x2F;": "/",
  };
  t = t.replace(/&[#a-z0-9]+;/gi, (m) => entities[m] ?? m);
  t = t
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .filter((l, idx, arr) => l || (idx > 0 && arr[idx - 1]))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return t;
}

/* ------------------------------ tool runner ------------------------------ */

export async function executeTool(name: string, rawInput?: string): Promise<string> {
  let input: any = {};
  try {
    input = rawInput ? JSON.parse(rawInput) : {};
  } catch {
    input = {};
  }

  switch (name) {
    case "list_files":
    case "read_file":
    case "write_file":
    case "video_info":
    case "video_trim":
    case "video_join":
    case "video_extract_audio":
    case "video_to_gif":
    case "video_render":
      throw new Error("This tool runs in the user's browser / device, not on the server.");
    case "get_current_time": {
      const now = new Date();
      return JSON.stringify(
        {
          iso: now.toISOString(),
          local: now.toLocaleString(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          unix_ms: now.getTime(),
        },
        null,
        2
      );
    }
    case "calculate": {
      const expr = String(input.expression ?? input.expr ?? "");
      if (!expr) throw new Error("expression is required");
      const value = evalExpr(expr);
      return JSON.stringify({ expression: expr, value });
    }
    case "fetch_page": {
      const url = String(input.url ?? "");
      if (!/^https?:\/\//i.test(url)) throw new Error("url must start with http(s)://");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const res = await fetch(url, {
          signal: controller.signal,
          headers: {
            "user-agent":
              "Mozilla/5.0 (compatible; Agent4Me/1.0; +https://github.com/Mehedi114/agent4me)",
            accept: "text/html,application/xhtml+xml,application/json,text/plain,*/*",
          },
          redirect: "follow",
        });
        if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
        const contentType = res.headers.get("content-type") ?? "";
        const raw = await res.text();
        const text = contentType.includes("json") ? raw : htmlToText(raw);
        const clipped = text.slice(0, 6000);
        return (
          clipped +
          (text.length > clipped.length ? "\n\n…[page truncated]" : "")
        );
      } finally {
        clearTimeout(timer);
      }
    }
    default:
      throw new Error(`unknown tool: ${name}`);
  }
}
