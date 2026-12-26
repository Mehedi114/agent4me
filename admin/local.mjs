/**
 * Local runner — runs the exact same Cloudflare Worker handler
 * on plain Node (file-backed KV shim). For preview / development.
 *
 *   node local.mjs            → http://localhost:4000
 *   ADMIN_PASSWORD=... ADMIN_API_KEY=... node local.mjs
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import handler from "./src/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(HERE, ".data.json");

let store = {};
try {
  store = JSON.parse(fs.readFileSync(DATA, "utf8"));
} catch {
  /* fresh */
}
const save = () => fs.writeFileSync(DATA, JSON.stringify(store, null, 2));

const KV = {
  async get(k) {
    return store[k] ?? null;
  },
  async put(k, v) {
    store[k] = v;
    save();
  },
  async delete(k) {
    delete store[k];
    save();
  },
  async list() {
    return { keys: Object.keys(store).map((name) => ({ name })) };
  },
};

const env = {
  KEYS: KV,
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || "admin123",
  ADMIN_API_KEY: process.env.ADMIN_API_KEY || "change-me-admin-key",
};

const PORT = Number(process.env.PORT || 4000);

const readBody = (req) =>
  new Promise((resolve) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });

http
  .createServer(async (req, res) => {
    try {
      const url = `http://localhost:${PORT}${req.url}`;
      const body = ["POST", "PUT", "PATCH"].includes(req.method) ? await readBody(req) : undefined;
      const request = new Request(url, {
        method: req.method,
        headers: req.headers,
        body: body && body.length ? new Uint8Array(body) : undefined,
        redirect: "manual",
      });
      const resp = await handler.fetch(request, env);
      const headers = {};
      resp.headers.forEach((v, k) => {
        headers[k] = v;
      });
      const setCookies = typeof resp.headers.getSetCookie === "function" ? resp.headers.getSetCookie() : [];
      if (setCookies.length) headers["set-cookie"] = setCookies;
      const buf = Buffer.from(await resp.arrayBuffer());
      res.writeHead(resp.status, headers);
      res.end(buf);
    } catch (e) {
      res.writeHead(500, { "content-type": "text/plain" });
      res.end(String(e?.stack || e));
    }
  })
  .listen(PORT, "0.0.0.0", () => {
    console.log(`Agent4Me admin (local) → http://0.0.0.0:${PORT}`);
    console.log("Set ADMIN_PASSWORD and ADMIN_API_KEY in the environment before starting.");
  });
