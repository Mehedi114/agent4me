// Copy the single-thread ffmpeg.wasm core into public/ at build time
// (kept out of git — ~30 MB).
import { cpSync, existsSync, mkdirSync } from "node:fs";

const src = "node_modules/@ffmpeg/core/dist/umd";
const dst = "public/ffmpeg";
if (!existsSync(src)) {
  console.log("[copy-ffmpeg] @ffmpeg/core not installed — skipping");
  process.exit(0);
}
mkdirSync(dst, { recursive: true });
cpSync(`${src}/ffmpeg-core.js`, `${dst}/core.js`);
cpSync(`${src}/ffmpeg-core.wasm`, `${dst}/core.wasm`);
console.log("[copy-ffmpeg] core.js + core.wasm -> public/ffmpeg/");
