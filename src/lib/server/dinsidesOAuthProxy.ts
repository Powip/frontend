import { GATEWAY } from "../gateway";

/** Pantalla a la que vuelve la tienda después de autorizar en Dinsides. */
export const DINSIDES_RETURN_PATH = "/configuracion/integraciones/dinsides";
const CALLBACK = "/dinsides/oauth/callback";
const STATE = /^[A-Za-z0-9_-]{43}$/;
const REASON = /^[a-z_]{1,40}$/;
const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

/** Vuelta a Powip con un resultado fijo; ruta relativa para no depender del dominio detrás del proxy. */
function back(result: "ok" | "error", reason?: string): Response {
  const query = new URLSearchParams({ conexion: result });
  if (result === "error" && reason && REASON.test(reason)) query.set("motivo", reason);
  return new Response(null, {
    status: 302,
    headers: { ...PRIVATE_HEADERS, Location: `${DINSIDES_RETURN_PATH}?${query.toString()}` },
  });
}

/** Base fija de ms-integrations (directa o por el gateway). */
function integrationsEndpoint(path: string): URL {
  const base = new URL(
    process.env.DINSIDES_API_INTEGRATIONS ||
      process.env.NEXT_PUBLIC_API_INTEGRATIONS ||
      GATEWAY.integrations,
  );
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  if (
    base.username ||
    base.password ||
    base.hash ||
    base.search ||
    (process.env.NODE_ENV === "production" && local) ||
    (base.protocol !== "https:" &&
      !(local && base.protocol === "http:" && process.env.NODE_ENV !== "production"))
  ) {
    throw new Error("Integrations API unavailable");
  }
  base.pathname = base.pathname.replace(/\/+$/, "") + path;
  return base;
}

/**
 * Retorno de la autorización de Dinsides (`DINSIDES_REDIRECT_URI`). Pasa `code`/`state`/`error`/`iss` a ms-integrations,
 * que canjea el código en el servidor (el `client_secret` y los tokens nunca llegan al navegador), y devuelve a la
 * tienda a la pantalla de Dinsides con `conexion=ok|error`.
 */
export async function proxyDinsidesCallback(request: Request): Promise<Response> {
  const incoming = new URL(request.url);
  const query = incoming.searchParams;
  const allowed = new Set(["state", "code", "error", "error_description", "iss"]);
  if (
    incoming.search.length > 8192 ||
    !STATE.test(query.get("state") || "") ||
    [...query.keys()].some((key) => !allowed.has(key) || query.getAll(key).length !== 1) ||
    query.has("code") === query.has("error")
  )
    return back("error", "enlace_invalido");
  try {
    const endpoint = integrationsEndpoint(CALLBACK);
    const forward = new URLSearchParams();
    for (const key of ["state", "code", "error", "iss"]) {
      const value = query.get(key);
      if (value) forward.set(key, value);
    }
    endpoint.search = forward.toString();
    const upstream = await fetch(endpoint, {
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
    });
    const location = upstream.headers.get("location");
    if (![302, 303].includes(upstream.status) || !location) return back("error", "dinsides_error");
    const target = new URL(location);
    if (target.pathname !== DINSIDES_RETURN_PATH) return back("error", "dinsides_error");
    const result = target.searchParams.get("conexion");
    if (result === "ok") return back("ok");
    return back("error", target.searchParams.get("motivo") || "dinsides_error");
  } catch {
    return back("error", "dinsides_error");
  }
}
