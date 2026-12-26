import { PROVIDER_MAP } from "./providers";
import { executeTool as executeBaseTool } from "./tools";
import { bearerHeaders, resolveProviderCredentials } from "./serverKeys";
import { saveMedia } from "./mediaStore";

function parseInput(rawInput?: string): Record<string, any> {
  try {
    const value = rawInput ? JSON.parse(rawInput) : {};
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function result(value: unknown): string {
  return JSON.stringify(value);
}

function errorText(status: number, body: string, label: string): string {
  try {
    const j = JSON.parse(body);
    const detail =
      j?.error?.message ??
      j?.message ??
      (typeof j?.error === "string" ? j.error : undefined) ??
      body;
    return `${label} HTTP ${status}: ${String(detail).slice(0, 500)}`;
  } catch {
    return `${label} HTTP ${status}: ${body.slice(0, 500)}`;
  }
}

async function fetchJson(url: string, init: RequestInit = {}, label = "API"): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(120000),
      cache: "no-store",
    });
  } catch (e: any) {
    throw new Error(`Could not reach ${label}: ${e?.message ?? e}`);
  }
  const text = await res.text();
  if (!res.ok) throw new Error(errorText(res.status, text, label));
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${label} returned a non-JSON response`);
  }
}

function providerBase(providerId: string, baseUrl?: string): string {
  return (baseUrl || PROVIDER_MAP[providerId]?.baseUrl || "").replace(/\/+$/, "");
}

function requiredString(value: unknown, label: string): string {
  const text = String(value ?? "").trim();
  if (!text) throw new Error(`${label} is required`);
  return text;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}

/* ------------------------------- images ------------------------------- */

interface GeneratedImage {
  url: string;
  model?: string;
  revisedPrompt?: string;
}

function imageFromBase64(value: string, model?: string): GeneratedImage {
  const match = /^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/s.exec(value);
  if (!match) throw new Error("Unsupported image data URL");
  const ext = match[1] === "jpeg" || match[1] === "jpg" ? "jpg" : match[1];
  const data = Buffer.from(match[2], "base64");
  if (data.byteLength > 16 * 1024 * 1024) throw new Error("Generated image is larger than 16 MB");
  const saved = saveMedia(data, `image/${ext === "jpg" ? "jpeg" : ext}`);
  return { url: saved.url, model };
}

function normalizeImages(raw: any, model?: string): GeneratedImage[] {
  const rows = Array.isArray(raw?.data) ? raw.data : Array.isArray(raw) ? raw : [];
  const images: GeneratedImage[] = [];
  for (const item of rows) {
    if (typeof item === "string") {
      if (item.startsWith("data:image/")) images.push(imageFromBase64(item, model));
      else if (/^https?:\/\//i.test(item)) images.push({ url: item, model });
      continue;
    }
    const modelName = item?.model || model;
    if (item?.b64_json) {
      const saved = saveMedia(Buffer.from(String(item.b64_json), "base64"), "image/png");
      images.push({ url: saved.url, model: modelName, revisedPrompt: item.revised_prompt });
      continue;
    }
    if (typeof item?.url === "string" && item.url.startsWith("data:image/")) {
      images.push(imageFromBase64(item.url, modelName));
      continue;
    }
    if (typeof item?.url === "string" && /^https?:\/\//i.test(item.url)) {
      images.push({ url: item.url, model: modelName, revisedPrompt: item.revised_prompt });
    }
  }
  return images;
}

async function freeLlmImage(input: Record<string, any>): Promise<{ images: GeneratedImage[]; model?: string }> {
  const credentials = await resolveProviderCredentials("freellmapi");
  if (!credentials.key) throw new Error("FreeLLMAPI key is not configured");
  const base = providerBase("freellmapi", credentials.baseUrl);
  const body = {
    model: String(input.model || "auto"),
    prompt: requiredString(input.prompt, "prompt"),
    size: String(input.size || "1024x1024"),
    n: clampNumber(input.n, 1, 4, 1),
    response_format: "url",
  };
  const raw = await fetchJson(
    `${base}/images/generations`,
    {
      method: "POST",
      headers: { ...bearerHeaders(credentials.key), "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120000),
    },
    "FreeLLMAPI image generation"
  );
  const images = normalizeImages(raw, String(raw?.model || body.model));
  if (!images.length) throw new Error("FreeLLMAPI returned no image");
  return { images, model: raw?.model || body.model };
}

function pollinationsKeylessImage(input: Record<string, any>): { images: GeneratedImage[]; model?: string; keyless: true } {
  const prompt = requiredString(input.prompt, "prompt");
  const [widthRaw, heightRaw] = String(input.size || "1024x1024").toLowerCase().split("x");
  const width = Math.min(2048, Math.max(128, Number(widthRaw) || 1024));
  const height = Math.min(2048, Math.max(128, Number(heightRaw) || 1024));
  const model = input.model ? String(input.model) : undefined;
  const params = new URLSearchParams({
    width: String(width),
    height: String(height),
    safe: "true",
    nologo: "true",
  });
  if (model) params.set("model", model);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${params.toString()}`;
  return { images: [{ url, model }], model, keyless: true };
}

async function pollinationsImage(
  input: Record<string, any>
): Promise<{ images: GeneratedImage[]; model?: string; keyless?: boolean }> {
  const credentials = await resolveProviderCredentials("pollinations");
  if (!credentials.key) return pollinationsKeylessImage(input);

  const prompt = requiredString(input.prompt, "prompt");
  const model = input.model ? String(input.model) : "black-forest-labs/flux.1-schnell";
  const raw = await fetchJson(
    `${providerBase("pollinations", credentials.baseUrl)}/images/generations`,
    {
      method: "POST",
      headers: { ...bearerHeaders(credentials.key), "content-type": "application/json" },
      body: JSON.stringify({
        model,
        prompt,
        size: String(input.size || "1024x1024"),
        n: clampNumber(input.n, 1, 4, 1),
        response_format: "url",
      }),
      signal: AbortSignal.timeout(120000),
    },
    "Pollinations image generation"
  );
  const images = normalizeImages(raw, String(raw?.model || model));
  if (!images.length) throw new Error("Pollinations returned no image");
  return { images, model: raw?.model || model };
}

async function generateImage(input: Record<string, any>): Promise<string> {
  const requestedProvider = String(input.provider || "freellmapi").toLowerCase();
  let lastError = "";

  if (requestedProvider !== "pollinations") {
    try {
      const r = await freeLlmImage(input);
      return result({
        ok: true,
        provider: "freellmapi",
        imageUrl: r.images[0].url,
        images: r.images,
        model: r.model,
      });
    } catch (e: any) {
      lastError = e?.message ?? String(e);
    }
  }

  try {
    const r = await pollinationsImage(input);
    return result({
      ok: true,
      provider: "pollinations",
      keyless: r.keyless,
      imageUrl: r.images[0].url,
      images: r.images,
      model: r.model,
    });
  } catch (e: any) {
    lastError = e?.message ?? String(e);
  }

  // A configured but failing keyed Pollinations account should not prevent the
  // anonymous, rate-limited free endpoint from being tried.
  try {
    const r = pollinationsKeylessImage(input);
    return result({
      ok: true,
      provider: "pollinations",
      keyless: true,
      imageUrl: r.images[0].url,
      images: r.images,
      model: r.model,
      fallback: lastError,
    });
  } catch (e: any) {
    lastError = e?.message ?? String(e);
  }
  throw new Error(`Image generation failed: ${lastError || "no provider available"}`);
}

/* ------------------------------- Tavily ------------------------------- */

async function tavilySearch(input: Record<string, any>): Promise<string> {
  const credentials = await resolveProviderCredentials("tavily");
  const query = requiredString(input.query ?? input.q, "query");
  const body: Record<string, unknown> = {
    query,
    max_results: clampNumber(input.max_results ?? input.maxResults, 1, 20, 5),
    search_depth: ["basic", "advanced", "fast", "ultra-fast"].includes(String(input.search_depth))
      ? String(input.search_depth)
      : "basic",
    include_answer: input.include_answer !== false,
  };
  const raw = await fetchJson(
    `${providerBase("tavily", credentials.baseUrl)}/search`,
    {
      method: "POST",
      headers: { ...bearerHeaders(credentials.key), "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60000),
    },
    "Tavily Search"
  );
  const rows = Array.isArray(raw?.results) ? raw.results : [];
  return result({
    ok: true,
    answer: raw?.answer || undefined,
    results: rows.slice(0, 10).map((r: any) => ({
      title: r?.title,
      url: r?.url,
      content: String(r?.content || "").slice(0, 1200),
    })),
  });
}

async function tavilyExtract(input: Record<string, any>): Promise<string> {
  const credentials = await resolveProviderCredentials("tavily");
  const urls = Array.isArray(input.urls)
    ? input.urls.map(String).filter((u) => /^https?:\/\//i.test(u)).slice(0, 10)
    : [];
  if (!urls.length && input.url) urls.push(String(input.url));
  if (!urls.length) throw new Error("urls is required");
  const raw = await fetchJson(
    `${providerBase("tavily", credentials.baseUrl)}/extract`,
    {
      method: "POST",
      headers: { ...bearerHeaders(credentials.key), "content-type": "application/json" },
      body: JSON.stringify({ urls }),
      signal: AbortSignal.timeout(60000),
    },
    "Tavily Extract"
  );
  return result({
    ok: true,
    results: (Array.isArray(raw?.results) ? raw.results : []).map((r: any) => ({
      url: r?.url,
      title: r?.title,
      text: String(r?.raw_content ?? r?.content ?? r?.text ?? "").slice(0, 5000),
    })),
  });
}

/* --------------------- Wikipedia / GitHub / NewsAPI --------------------- */

async function wikipediaSearch(input: Record<string, any>): Promise<string> {
  const query = requiredString(input.query ?? input.q, "query");
  const lang = String(input.lang || "en").toLowerCase();
  if (!/^[a-z]{2,3}$/.test(lang)) throw new Error("lang must be a Wikipedia language code");
  const url = new URL(`https://${lang}.wikipedia.org/w/api.php`);
  url.searchParams.set("action", "query");
  url.searchParams.set("list", "search");
  url.searchParams.set("srsearch", query);
  url.searchParams.set("format", "json");
  url.searchParams.set("utf8", "1");
  url.searchParams.set("srlimit", "5");
  const raw = await fetchJson(url.toString(), { signal: AbortSignal.timeout(30000) }, "Wikipedia");
  return result({
    ok: true,
    results: (raw?.query?.search || []).map((r: any) => ({
      title: r?.title,
      snippet: String(r?.snippet || "").replace(/<[^>]+>/g, ""),
      url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(String(r?.title || "").replace(/ /g, "_"))}`,
    })),
  });
}

async function githubSearch(input: Record<string, any>): Promise<string> {
  const query = requiredString(input.query ?? input.q, "query");
  const kind = ["repositories", "issues", "code"].includes(String(input.kind)) ? String(input.kind) : "repositories";
  const credentials = await resolveProviderCredentials("github");
  if (kind === "code" && !credentials.key) throw new Error("GitHub code search requires a GitHub token");
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
    ...bearerHeaders(credentials.key),
  };
  const url = new URL(`${providerBase("github", credentials.baseUrl)}/search/${kind}`);
  url.searchParams.set("q", query);
  url.searchParams.set("per_page", "10");
  const raw = await fetchJson(url.toString(), { headers, signal: AbortSignal.timeout(30000) }, "GitHub Search");
  return result({
    ok: true,
    results: (Array.isArray(raw?.items) ? raw.items : []).slice(0, 10).map((r: any) => ({
      name: r?.full_name || r?.name || r?.title,
      url: r?.html_url,
      description: r?.description || r?.body || undefined,
      state: r?.state,
    })),
  });
}

async function newsSearch(input: Record<string, any>): Promise<string> {
  const query = requiredString(input.query ?? input.q, "query");
  const credentials = await resolveProviderCredentials("newsapi");
  if (!credentials.key) throw new Error("NewsAPI key is required — add it in Models or the admin panel");
  const url = new URL(`${providerBase("newsapi", credentials.baseUrl)}/everything`);
  url.searchParams.set("q", query);
  url.searchParams.set("pageSize", String(clampNumber(input.pageSize, 1, 20, 5)));
  url.searchParams.set("sortBy", "publishedAt");
  const raw = await fetchJson(
    url.toString(),
    { headers: { "x-api-key": credentials.key, accept: "application/json" }, signal: AbortSignal.timeout(30000) },
    "NewsAPI"
  );
  return result({
    ok: true,
    articles: (Array.isArray(raw?.articles) ? raw.articles : []).slice(0, 20).map((a: any) => ({
      title: a?.title,
      url: a?.url,
      description: a?.description,
      source: a?.source?.name,
      publishedAt: a?.publishedAt,
    })),
  });
}

/* ------------------------------- Apify ------------------------------- */

function validId(value: unknown, label: string, actor = false): string {
  const id = requiredString(value, label);
  const pattern = actor ? /^[a-zA-Z0-9_~.%-]+$/ : /^[a-zA-Z0-9_-]+$/;
  if (!pattern.test(id)) throw new Error(`${label} contains invalid characters`);
  return id;
}

async function apifyRequest(path: string, input: Record<string, any>, label: string, timeoutMs = 70000): Promise<any> {
  const credentials = await resolveProviderCredentials("apify");
  const headers: Record<string, string> = { accept: "application/json" };
  if (credentials.key) headers.authorization = `Bearer ${credentials.key}`;
  const init: RequestInit = { headers, signal: AbortSignal.timeout(timeoutMs) };
  if (input.method === "POST") {
    init.method = "POST";
    init.headers = { ...headers, "content-type": "application/json" };
    init.body = JSON.stringify(input.body ?? {});
  }
  return fetchJson(`${providerBase("apify", credentials.baseUrl)}${path}`, init, label);
}

async function apifyRunActor(input: Record<string, any>): Promise<string> {
  const actor = validId(input.actor ?? input.actorId, "actor", true);
  const wait = clampNumber(input.wait ?? input.waitForFinish, 0, 60, 60);
  const raw = await apifyRequest(
    `/actors/${encodeURIComponent(actor)}/runs?waitForFinish=${wait}`,
    {
      method: "POST",
      body: input.input && typeof input.input === "object" ? input.input : {},
    },
    "Apify Actor run",
    Math.min(65000, (wait + 5) * 1000)
  );
  const run = raw?.data ?? raw;
  const datasetId = run?.defaultDatasetId;
  let items: any[] = [];
  if (datasetId && wait > 0) {
    try {
      const dataset = await apifyRequest(
        `/datasets/${encodeURIComponent(datasetId)}/items`,
        { method: "GET" },
        "Apify dataset",
        30000
      );
      items = Array.isArray(dataset)
        ? dataset.slice(0, 100)
        : Array.isArray(dataset?.data)
          ? dataset.data.slice(0, 100)
          : [];
    } catch {
      // The run object is still useful when its dataset is not ready yet.
    }
  }
  return result({ ok: true, run: { id: run?.id, status: run?.status, defaultDatasetId: datasetId }, items });
}

async function apifyGetRun(input: Record<string, any>): Promise<string> {
  const runId = validId(input.runId ?? input.id, "runId");
  const raw = await apifyRequest(
    `/actor-runs/${encodeURIComponent(runId)}`,
    { method: "GET" },
    "Apify run status"
  );
  return result({ ok: true, run: raw?.data ?? raw });
}

async function apifyDataset(input: Record<string, any>): Promise<string> {
  const datasetId = validId(input.datasetId ?? input.id, "datasetId");
  const raw = await apifyRequest(
    `/datasets/${encodeURIComponent(datasetId)}/items`,
    { method: "GET" },
    "Apify dataset"
  );
  const items = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : Array.isArray(raw?.items) ? raw.items : [];
  return result({ ok: true, count: items.length, items: items.slice(0, 100) });
}

/** Server-only executor for chat tools. Local/browser tools are filtered earlier. */
export async function executeTool(name: string, rawInput?: string): Promise<string> {
  const input = parseInput(rawInput);
  switch (name) {
    case "image_generate":
    case "generate_image":
      return generateImage(input);
    case "tavily_search":
    case "web_search":
      return tavilySearch(input);
    case "tavily_extract":
      return tavilyExtract(input);
    case "wikipedia_search":
      return wikipediaSearch(input);
    case "github_search":
      return githubSearch(input);
    case "news_search":
      return newsSearch(input);
    case "apify_run_actor":
      return apifyRunActor(input);
    case "apify_get_run":
      return apifyGetRun(input);
    case "apify_dataset":
      return apifyDataset(input);
    default:
      return executeBaseTool(name, rawInput);
  }
}
