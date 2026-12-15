import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { logSuperadminAccess } from "@/lib/server/superadminAccessLog";
import { resolveSuperadminSession, SESION_NO_VALIDADA } from "@/lib/server/superadminSession";

/**
 * Decodifica el payload de un JWT sin verificar la firma: solo para el filtro previo (vencimiento y pista
 * `platformAdmin`) antes de llamar a ms-auth.
 * La sesión la valida ms-auth en `resolveSuperadminSession`.
 */
function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    // Base64url → Base64 → JSON
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = atob(base64);
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/** Rutas API del panel, con la ruta normalizada igual que el `matcher` de Next. */
function isSuperadminApi(pathname: string): boolean {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    // Ruta mal codificada: se evalúa la cruda.
  }
  return [pathname, decoded].some((path) => path.toLowerCase().startsWith("/api/superadmin"));
}

/** FEAT-23 T9: deja el acceso registrado sin demorar la respuesta (`waitUntil`). */
function recordAccess(request: NextRequest, event: NextFetchEvent | undefined, userId: string | null, status: number) {
  const pending = logSuperadminAccess({
    userId,
    method: request.method,
    path: request.nextUrl.pathname,
    outcome: userId ? "allowed" : "denied",
    status,
    ip: request.headers.get("x-forwarded-for")?.split(",")[0].trim() || null,
    userAgent: request.headers.get("user-agent"),
  });
  event?.waitUntil(pending);
}

export async function middleware(request: NextRequest, event?: NextFetchEvent) {
  const hostname = request.nextUrl.hostname.toLowerCase();
  const match = /^([a-z0-9][a-z0-9-]{1,48}[a-z0-9])\.powip\.lat$/.exec(hostname);
  if (match && !["www", "app", "api", "admin"].includes(match[1]) && ["/live", "/catalogo", "/vendedor"].includes(request.nextUrl.pathname)) {
    const url = request.nextUrl.clone(); url.pathname = `${url.pathname}/${match[1]}`;
    return NextResponse.rewrite(url);
  }
  // Protect /api/superadmin routes using the custom JWT from the backend
  if (isSuperadminApi(request.nextUrl.pathname)) {
    const authHeader = request.headers.get("Authorization");

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const token = authHeader.substring(7);
    const payload = decodeJwtPayload(token);

    if (!payload) {
      return NextResponse.json({ error: "Unauthorized: invalid token" }, { status: 401 });
    }

    // Filtro previo, sin consultar a ms-auth ni registrar nada: un token vigente que dice platformAdmin.
    // Es solo una pista (el middleware no verifica la firma); quién es superadmin lo decide ms-auth en
    // resolveSuperadminSession (FEAT-37 T3-1: ya no hay lista de correos).
    const exp = payload.exp;
    if (typeof exp !== "number" || Math.floor(Date.now() / 1000) > exp) {
      return NextResponse.json({ error: "Unauthorized: token expired" }, { status: 401 });
    }
    if (payload.platformAdmin !== true) {
      return NextResponse.json({ error: "Forbidden: Superadmin access required" }, { status: 403 });
    }

    // La sesión la confirma ms-auth
    const session = await resolveSuperadminSession(authHeader);
    recordAccess(request, event, session.ok ? session.userId : null, session.ok ? 200 : session.status);
    if (!session.ok) {
      const error =
        session.status === 401
          ? "Unauthorized"
          : session.status === 403
            ? "Forbidden: Superadmin access required"
            : SESION_NO_VALIDADA;
      return NextResponse.json({ error }, { status: session.status });
    }
  }

  return NextResponse.next({
    request: {
      headers: request.headers,
    },
  });
}

export const config = {
  matcher: [
    "/api/superadmin/:path*",
    "/live",
    "/catalogo",
    "/vendedor",
  ],
};
