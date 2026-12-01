import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const LOCAL_DEMO_COOKIE = "farmsetu_local_demo";
const MAX_AGE_SECONDS = 12 * 60 * 60;
type LocalCredential = { userId: string; email: string; salt: string; hash: string };

export function isLocalDemoMode() {
  return process.env.NODE_ENV !== "production"
    && process.env.DEMO_MODE === "local"
    && (process.env.NODE_ENV === "development" || process.env.LOCAL_DEMO_SEED === "1")
    && (process.env.DEMO_AUTH_SECRET?.length ?? 0) >= 32;
}

export function isLoopbackHost(host: string | null) {
  if (!host) return false;
  const value = host.toLowerCase();
  if (value === "::1" || value.startsWith("[::1]:") || value === "[::1]") return true;
  const hostname = value.startsWith("[") ? value.slice(1, value.indexOf("]")) : value.replace(/:\d+$/, "");
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

function credentialsPath() {
  return path.join(process.cwd(), ".farmsetu-demo-accounts.json");
}

function readCredentials(): LocalCredential[] {
  try {
    const parsed: unknown = JSON.parse(readFileSync(credentialsPath(), "utf8"));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is LocalCredential => Boolean(item && typeof item === "object" && "userId" in item && "email" in item && "salt" in item && "hash" in item && typeof item.userId === "string" && typeof item.email === "string" && typeof item.salt === "string" && typeof item.hash === "string"));
  } catch {
    return [];
  }
}

function writeCredentials(credentials: LocalCredential[]) {
  writeFileSync(credentialsPath(), `${JSON.stringify(credentials, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
}

export function setLocalDemoPassword(userId: string, email: string, password: string) {
  if (!isLocalDemoMode()) throw new Error("Local demo authentication is disabled");
  const credentials = readCredentials();
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  const entry = { userId, email: email.toLowerCase(), salt, hash };
  const existingIndex = credentials.findIndex(item => item.email === entry.email);
  if (existingIndex >= 0) credentials[existingIndex] = entry;
  else credentials.push(entry);
  writeCredentials(credentials);
}

export function verifyLocalDemoPassword(email: string, password: string) {
  if (!isLocalDemoMode()) return null;
  const credential = readCredentials().find(item => item.email === email.toLowerCase());
  if (!credential || !/^[a-f0-9]{32}$/i.test(credential.salt) || !/^[a-f0-9]{128}$/i.test(credential.hash)) return null;
  const supplied = scryptSync(password, credential.salt, 64);
  const expected = Buffer.from(credential.hash, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected) ? credential.userId : null;
}

export function createLocalDemoSession(userId: string) {
  if (!isLocalDemoMode()) throw new Error("Local demo authentication is disabled");
  const payload = Buffer.from(JSON.stringify({ userId, expiresAt: Date.now() + MAX_AGE_SECONDS * 1000 })).toString("base64url");
  const signature = createHmac("sha256", process.env.DEMO_AUTH_SECRET!).update(payload).digest("base64url");
  return { token: `${payload}.${signature}`, maxAge: MAX_AGE_SECONDS };
}

export function verifyLocalDemoSession(token: string | undefined) {
  if (!isLocalDemoMode() || !token) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra) return null;
  const expected = createHmac("sha256", process.env.DEMO_AUTH_SECRET!).update(payload).digest();
  let supplied: Buffer;
  try { supplied = Buffer.from(signature, "base64url"); } catch { return null; }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { userId?: unknown; expiresAt?: unknown };
    return typeof data.userId === "string" && typeof data.expiresAt === "number" && data.expiresAt > Date.now() ? data.userId : null;
  } catch {
    return null;
  }
}
