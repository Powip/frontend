import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Identidad firmada de la cuenta con sesión abierta, para el registro de visitas del rastreo público.
 * Formato `v1.<payload base64url>.<firma base64url>` con payload `{u, e, x}`; la verifica ms-ventas con el mismo
 * `TRACKING_IDENTITY_SECRET` (mín. 32 caracteres). Sin secreto no se emite nada.
 */
export const IDENTITY_COOKIE = "powip_who";
export const IDENTITY_COOKIE_PATH = "/api/auth/whoami";
export const IDENTITY_COOKIE_MAX_AGE = 7 * 24 * 60 * 60;
/** Vigencia de lo que recibe la landing: cubre una sesión de rastreo con consultas cada 30 s. */
export const IDENTITY_ASSERTION_TTL = 12 * 60 * 60;

type Identity = { userId: string; email: string | null };

function key(): Buffer | null {
  const value = process.env.TRACKING_IDENTITY_SECRET?.trim();
  return value && value.length >= 32 ? Buffer.from(value, "utf8") : null;
}

function sign(payload: string, secret: Buffer): string {
  return createHmac("sha256", secret).update(`tracking-identity-v1|${payload}`).digest("base64url");
}

export function signIdentity(identity: Identity, expiresAt: number): string | null {
  const secret = key();
  if (!secret) return null;
  const payload = Buffer.from(
    JSON.stringify({ u: identity.userId, e: identity.email, x: expiresAt }),
  ).toString("base64url");
  return `v1.${payload}.${sign(payload, secret)}`;
}

export function verifyIdentity(token: unknown, now = Math.floor(Date.now() / 1000)): Identity | null {
  const secret = key();
  if (!secret || typeof token !== "string" || token.length === 0 || token.length > 1024) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  const expected = Buffer.from(sign(parts[1], secret));
  const given = Buffer.from(parts[2]);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as {
      u?: unknown;
      e?: unknown;
      x?: unknown;
    };
    if (typeof data.u !== "string" || !data.u || typeof data.x !== "number" || data.x < now) return null;
    return { userId: data.u, email: typeof data.e === "string" ? data.e : null };
  } catch {
    return null;
  }
}

/** Identidad (id y correo) tomada del access token que acaba de entregar ms-auth, nunca del navegador. */
export function identityFromAccessToken(accessToken: string): Identity | null {
  try {
    const payload = JSON.parse(Buffer.from(accessToken.split(".")[1] ?? "", "base64url").toString("utf8")) as {
      id?: unknown;
      email?: unknown;
    };
    if (typeof payload.id !== "string" || !payload.id) return null;
    return { userId: payload.id, email: typeof payload.email === "string" ? payload.email : null };
  } catch {
    return null;
  }
}

/** Orígenes de landing que pueden pedir la identidad (cookie incluida). */
export function allowedIdentityOrigins(): string[] {
  const raw = [process.env.NEXT_PUBLIC_LANDING_URL, ...(process.env.TRACKING_IDENTITY_ALLOWED_ORIGINS ?? "").split(",")];
  const out: string[] = [];
  for (const item of raw) {
    try {
      if (item?.trim()) out.push(new URL(item.trim()).origin);
    } catch {
      /* origen inválido: se ignora */
    }
  }
  return out;
}
