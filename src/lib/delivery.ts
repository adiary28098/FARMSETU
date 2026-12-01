import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

function encryptionKey(): Buffer {
  const raw = process.env.OTP_ENCRYPTION_KEY ?? "";
  const key = /^[a-f0-9]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("OTP_ENCRYPTION_KEY must encode 32 random bytes as hex or base64");
  return key;
}
export function newDeliveryOtp(): string { return randomInt(0, 1_000_000).toString().padStart(6, "0"); }
export function hashDeliveryOtp(otp: string): string { return createHmac("sha256", encryptionKey()).update(otp).digest("hex"); }
export function verifyDeliveryOtp(otp: string, hash: string): boolean {
  if (!/^\d{6}$/.test(otp) || !/^[a-f0-9]{64}$/i.test(hash)) return false;
  return timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(hashDeliveryOtp(otp), "hex"));
}
export function encryptDeliveryOtp(otp: string): string {
  const iv = randomBytes(12); const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(otp, "utf8"), cipher.final()]);
  return `${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${ciphertext.toString("base64url")}`;
}
export function decryptDeliveryOtp(value: string): string {
  const [ivPart, tagPart, encryptedPart] = value.split(".");
  if (!ivPart || !tagPart || !encryptedPart) throw new Error("INVALID_ENCRYPTED_OTP");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivPart, "base64url"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedPart, "base64url")), decipher.final()]).toString("utf8");
}

const transitions: Record<string, readonly string[]> = {
  ASSIGNED: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["PICKED_UP", "FAILED", "CANCELLED"],
  PICKED_UP: ["IN_TRANSIT", "FAILED"],
  IN_TRANSIT: ["OUT_FOR_DELIVERY", "FAILED"],
  OUT_FOR_DELIVERY: ["DELIVERED", "FAILED"],
  FAILED: ["ASSIGNED", "CANCELLED"],
  DELIVERED: [],
  RETURNED: [],
  CANCELLED: [],
  UNASSIGNED: ["ASSIGNED", "CANCELLED"],
};
export function canTransitionDelivery(from: string, to: string): boolean { return transitions[from]?.includes(to) ?? false; }
