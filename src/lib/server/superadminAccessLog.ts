/**
 * FEAT-23 T9 — registro de accesos al panel superadmin (`public.superadmin_access_log`).
 *
 * Shopify pide guardar quién accede a datos protegidos. El middleware llama a esta función por cada request a
 * `/api/superadmin/*` cuyo token dice ser de un superadmin: permitida (con el id que confirmó ms-auth) o rechazada.
 * Guarda la ruta sin la query (la búsqueda puede traer un email) y nunca el token.
 *
 * Va por la API REST de Supabase con `fetch` porque corre en el middleware. No lanza: si falla, queda una línea
 * `SUPERADMIN_ACCESS_LOG_FAIL` en los logs y el panel sigue andando.
 */
export interface SuperadminAccess {
  userId: string | null;
  method: string;
  path: string;
  outcome: "allowed" | "denied";
  status: number;
  ip: string | null;
  userAgent: string | null;
}

interface AccessLogDeps {
  fetcher?: typeof fetch;
  supabaseUrl?: string;
  serviceRoleKey?: string;
}

const TIMEOUT_MS = 3000;

export async function logSuperadminAccess(access: SuperadminAccess, deps: AccessLogDeps = {}): Promise<void> {
  const fetcher = deps.fetcher ?? fetch;
  const url = deps.supabaseUrl ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = deps.serviceRoleKey ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  const fail = (reason: string) =>
    console.error(
      `SUPERADMIN_ACCESS_LOG_FAIL ${access.method} ${access.path} user=${access.userId ?? "-"} outcome=${access.outcome} motivo="${reason}"`,
    );

  if (!url || !key) return fail("faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY");

  try {
    const response = await fetcher(`${url}/rest/v1/superadmin_access_log`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({
        user_id: access.userId,
        method: access.method,
        path: access.path.slice(0, 500),
        outcome: access.outcome,
        status: access.status,
        ip: access.ip,
        user_agent: access.userAgent?.slice(0, 300) ?? null,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) fail(`la base respondió ${response.status}`);
  } catch (error) {
    fail(error instanceof Error ? error.name : "error de red");
  }
}
