import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const gmailSetupCookieName = "finorra-gmail-setup";
export const gmailStateCookieName = "finorra-gmail-state";
export const gmailOAuthLifetimeSeconds = 10 * 60;

function getSetupSecret() {
  return process.env.GMAIL_SETUP_SECRET;
}

export function createSetupSession() {
  const secret = getSetupSecret();
  if (!secret) throw new Error("GMAIL_SETUP_SECRET is not configured.");
  const issuedAt = Math.floor(Date.now() / 1000);
  const nonce = randomBytes(32).toString("hex");
  const payload = `${issuedAt}.${nonce}`;
  const signature = createHmac("sha256", secret).update(payload).digest("hex");
  return `${payload}.${signature}`;
}

export function isValidSetupSession(value: string | undefined) {
  if (!value) return false;
  const secret = getSetupSecret();
  if (!secret) return false;
  const [issuedAtText, nonce, signature, extra] = value.split(".");
  if (!issuedAtText || !nonce || !signature || extra) return false;
  if (!/^\d+$/.test(issuedAtText) || !/^[a-f\d]{64}$/.test(nonce)) return false;

  const issuedAt = Number(issuedAtText);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(issuedAt) || issuedAt > now || now - issuedAt > gmailOAuthLifetimeSeconds) {
    return false;
  }

  const payload = `${issuedAtText}.${nonce}`;
  const expected = createHmac("sha256", secret).update(payload).digest();
  const actual = Buffer.from(signature, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function createOAuthState() {
  return randomBytes(32).toString("hex");
}

export function isValidOAuthState(candidate: string | null, expected: string | undefined) {
  if (!candidate || !expected || !/^[a-f\d]{64}$/.test(candidate) || !/^[a-f\d]{64}$/.test(expected)) {
    return false;
  }

  const candidateBuffer = Buffer.from(candidate, "hex");
  const expectedBuffer = Buffer.from(expected, "hex");
  return timingSafeEqual(candidateBuffer, expectedBuffer);
}

export function getGoogleOAuthRedirectUri() {
  const baseUrl = process.env.AUTH_URL;
  if (!baseUrl) throw new Error("AUTH_URL must be configured for Gmail OAuth.");
  return new URL("/api/gmail/oauth/callback", baseUrl).toString();
}

export function isRequestFromSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    const allowedOrigin = process.env.AUTH_URL
      ? new URL(process.env.AUTH_URL).origin
      : new URL(request.url).origin;
    return new URL(origin).origin === allowedOrigin;
  } catch {
    return false;
  }
}
