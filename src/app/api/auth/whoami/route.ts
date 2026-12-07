import { type NextRequest, NextResponse } from "next/server";
import {
  IDENTITY_ASSERTION_TTL,
  IDENTITY_COOKIE,
  allowedIdentityOrigins,
  signIdentity,
  verifyIdentity,
} from "@/lib/server/trackingIdentity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * La landing (otro origen del mismo sitio) pregunta quién tiene sesión en este navegador para el registro de
 * visitas del rastreo. Solo responde a orígenes permitidos; devuelve una afirmación firmada de corta vida, nunca
 * tokens de sesión. Sin sesión o sin secreto: `{ w: null }`.
 */
function headers(origin: string | null): Record<string, string> {
  return {
    "Cache-Control": "private, no-store, max-age=0",
    Vary: "Origin",
    "X-Content-Type-Options": "nosniff",
    ...(origin
      ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true" }
      : {}),
  };
}

export function GET(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin || !allowedIdentityOrigins().includes(origin)) {
    return NextResponse.json({ w: null }, { status: 403, headers: headers(null) });
  }
  const identity = verifyIdentity(request.cookies.get(IDENTITY_COOKIE)?.value);
  const w = identity
    ? signIdentity(identity, Math.floor(Date.now() / 1000) + IDENTITY_ASSERTION_TTL)
    : null;
  return NextResponse.json({ w }, { headers: headers(origin) });
}
