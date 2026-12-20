import crypto from "crypto";

const SECRET = process.env.APP_SECRET || "agent4me-dev-secret-change-me";

function key(): Buffer {
  return crypto.createHash("sha256").update(SECRET).digest();
}

/** AES-256-GCM encrypt — used for API keys at rest. */
export function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${tag.toString("hex")}:${enc.toString("hex")}`;
}

export function decrypt(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") return payload; // legacy/plain
  const [, ivHex, tagHex, dataHex] = parts;
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
}

/** "sk-abcdef…wxyz" style hint safe to show in the UI. */
export function maskKey(k: string): string {
  if (!k) return "";
  if (k.length <= 8) return "••••••";
  return `${k.slice(0, 4)}…${k.slice(-4)}`;
}
