import { NextResponse, type NextRequest } from "next/server";
import { SUPERADMIN_EMAILS } from "@/config/permissions.config";
import { resolveSuperadminSession } from "@/lib/server/superadminSession";

/**
 * Decodifica el payload de un JWT (solo para leer el email y filtrar antes de llamar a ms-auth).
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

export async function middleware(request: NextRequest) {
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

    const email = (payload.email as string | undefined)?.toLowerCase();
    const exp = payload.exp as number | undefined;

    // Verify token is not expired
    if (exp && Math.floor(Date.now() / 1000) > exp) {
      return NextResponse.json({ error: "Unauthorized: token expired" }, { status: 401 });
    }

    // Filtro previo
    if (!email || !SUPERADMIN_EMAILS.includes(email)) {
      return NextResponse.json({ error: "Forbidden: Superadmin access required" }, { status: 403 });
    }

    // La sesión la confirma ms-auth
    const session = await resolveSuperadminSession(authHeader);
    if (!session.ok) {
      const error =
        session.status === 401
          ? "Unauthorized"
          : session.status === 403
            ? "Forbidden: Superadmin access required"
            : "No se pudo verificar la sesión";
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
