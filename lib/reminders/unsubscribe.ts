// Signed unsubscribe links (no login needed). The token is an HMAC-SHA256 of the login id, keyed with a
// key derived from SECRETS_ENCRYPTION_KEY for this purpose only ("oct:unsubscribe:v1"), so a link
// cannot be forged for someone else and rotating the secret voids every old link. Pure (the secret is
// passed in), tested.
import { createHmac, timingSafeEqual } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{32}$/;

function key(secret: string | undefined): Buffer {
  const raw = (secret ?? "").trim();
  if (raw.length < 16) throw new Error("SECRETS_ENCRYPTION_KEY is not set");
  return createHmac("sha256", Buffer.from(raw, "base64")).update("oct:unsubscribe:v1").digest();
}

/** The token for this login id: 32 url-safe characters (192 bits). */
export function unsubscribeToken(userId: string, secret = process.env.SECRETS_ENCRYPTION_KEY): string {
  if (!UUID.test(userId)) throw new Error("unsubscribeToken: bad user id");
  return createHmac("sha256", key(secret)).update(`reminders:${userId.toLowerCase()}`).digest("base64url").slice(0, 32);
}

/** Constant-time check. False on any malformed input or a missing secret. */
export function verifyUnsubscribe(userId: unknown, token: unknown, secret = process.env.SECRETS_ENCRYPTION_KEY): boolean {
  if (typeof userId !== "string" || typeof token !== "string" || !UUID.test(userId) || !TOKEN.test(token)) return false;
  let expected: string;
  try {
    expected = unsubscribeToken(userId, secret);
  } catch {
    return false;
  }
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const query = (userId: string, token: string) => `u=${encodeURIComponent(userId)}&t=${encodeURIComponent(token)}`;

/** The page a person opens from the footer link: it asks to confirm. */
export function unsubscribePageUrl(appUrl: string, userId: string, secret?: string): string {
  return `${appUrl.replace(/\/$/, "")}/unsubscribe?${query(userId, unsubscribeToken(userId, secret))}`;
}

/** The one-click endpoint for List-Unsubscribe / List-Unsubscribe-Post (RFC 8058). */
export function unsubscribeOneClickUrl(appUrl: string, userId: string, secret?: string): string {
  return `${appUrl.replace(/\/$/, "")}/api/email/unsubscribe?${query(userId, unsubscribeToken(userId, secret))}`;
}
