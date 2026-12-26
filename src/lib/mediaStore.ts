import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DIR = path.join(process.cwd(), ".data", "media");
const memory = new Map<string, { data: Buffer; contentType: string }>();

function extensionFor(contentType: string, data: Buffer): string {
  const type = contentType.toLowerCase();
  if (type.includes("png") || data.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "png";
  if (type.includes("webp") || data.subarray(0, 4).toString("ascii") === "RIFF") return "webp";
  if (type.includes("gif") || data.subarray(0, 3).toString("ascii") === "GIF") return "gif";
  return "jpg";
}

/** Store a generated image and return a same-origin URL for the chat UI. */
export function saveMedia(data: Buffer, contentType = "image/png"): { id: string; url: string } {
  const ext = extensionFor(contentType, data);
  const id = `${randomBytes(12).toString("hex")}.${ext}`;
  const type = contentType || `image/${ext === "jpg" ? "jpeg" : ext}`;
  try {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(path.join(DIR, id), data);
  } catch {
    // Serverless/read-only hosts still work for the lifetime of this instance.
    memory.set(id, { data, contentType: type });
  }
  return { id, url: `/api/media/${id}` };
}

export function readMedia(id: string): { data: Buffer; contentType: string } | null {
  const safe = path.basename(id);
  if (!safe || safe !== id) return null;
  try {
    const file = path.join(DIR, safe);
    if (fs.existsSync(file)) {
      const data = fs.readFileSync(file);
      return { data, contentType: `image/${safe.split(".").pop() === "jpg" ? "jpeg" : safe.split(".").pop()}` };
    }
  } catch {
    /* fall through to memory */
  }
  return memory.get(safe) ?? null;
}
