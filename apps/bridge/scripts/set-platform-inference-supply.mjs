/**
 * Encrypt a provider API key into Cloud platform_meta for GodMode Inference.
 * Env: GM_INFERENCE_PROVIDER=openrouter|groq|google_ai|deepseek|zai|zai_coding|dashscope
 *      GM_INFERENCE_KEY_FILE=path (key plaintext; not argv)
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import Database from "better-sqlite3";

const META = {
  deepseek: "godmode_inference.deepseek_api_key_enc",
  zai: "godmode_inference.zai_api_key_enc",
  zai_coding: "godmode_inference.zai_coding_api_key_enc",
  dashscope: "godmode_inference.dashscope_api_key_enc",
  openrouter: "godmode_inference.openrouter_api_key_enc",
  groq: "godmode_inference.groq_api_key_enc",
  google_ai: "godmode_inference.google_ai_api_key_enc",
};

const ALGO = "aes-256-gcm";
const IV_LEN = 12;

function appDataDir() {
  if (process.env.GODMODE_DATA_DIR) return process.env.GODMODE_DATA_DIR;
  const base =
    process.platform === "win32"
      ? process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming")
      : process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
  return path.join(base, "GodMode");
}

function loadKey(dataDir) {
  if (process.env.HOLDINGS_SECRET_KEY?.trim()) {
    const hex = process.env.HOLDINGS_SECRET_KEY.trim();
    if (hex.length !== 64) throw new Error("HOLDINGS_SECRET_KEY must be 64 hex chars");
    return Buffer.from(hex, "hex");
  }
  const keyPath = path.join(dataDir, ".holdings-key");
  if (!fs.existsSync(keyPath)) throw new Error(`Missing holdings key at ${keyPath}`);
  return Buffer.from(fs.readFileSync(keyPath, "utf8").trim(), "hex");
}

function encryptSecret(plaintext, key) {
  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString("base64");
}

function decryptSecret(payload, key) {
  const buf = Buffer.from(payload, "base64");
  const iv = buf.subarray(0, IV_LEN);
  const tag = buf.subarray(IV_LEN, IV_LEN + 16);
  const data = buf.subarray(IV_LEN + 16);
  const decipher = crypto.createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

function mask(value) {
  return value.length > 8 ? `${value.slice(0, 4)}…${value.slice(-4)}` : "****";
}

const provider = (process.env.GM_INFERENCE_PROVIDER || "").trim();
const metaKey = META[provider];
if (!metaKey) {
  console.error(
    `Set GM_INFERENCE_PROVIDER to one of: ${Object.keys(META).join(", ")}`
  );
  process.exit(2);
}

const keyFile = process.env.GM_INFERENCE_KEY_FILE;
if (!keyFile) {
  console.error("Set GM_INFERENCE_KEY_FILE to a file containing the API key");
  process.exit(2);
}
const plain = fs.readFileSync(keyFile, "utf8").trim();
if (plain.length < 8) {
  console.error("Key file looks empty");
  process.exit(2);
}

const dataDir = appDataDir();
const cloudPath = path.join(dataDir, "Cloud.sqlite");
if (!fs.existsSync(cloudPath)) {
  console.error(`Cloud DB not found at ${cloudPath}`);
  process.exit(1);
}

const holdingsKey = loadKey(dataDir);
const enc = encryptSecret(plain, holdingsKey);
const db = new Database(cloudPath);
db.prepare(
  `INSERT INTO platform_meta (key, value, updated_at) VALUES (?, ?, datetime('now'))
   ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=datetime('now')`
).run(metaKey, enc);

const stored = db.prepare(`SELECT value FROM platform_meta WHERE key=?`).get(metaKey);
const roundtrip = decryptSecret(stored.value, holdingsKey);
db.close();

if (roundtrip !== plain) {
  console.error("Round-trip decrypt mismatch");
  process.exit(1);
}

console.log(
  JSON.stringify({
    ok: true,
    provider,
    groq: undefined,
    status: { connected: true, source: "platform", masked: mask(plain) },
  })
);
