/**
 * Resuelve la sesión de superadmin con `/auth/user/me` de ms-auth, que valida la firma del token y dice
 * `platformAdmin` (la lista única de superadmins, FEAT-37 T3-1). Si ms-auth no responde, no se deja pasar.
 */
export type SuperadminSessionResult = { ok: true; userId: string } | { ok: false; status: 401 | 403 | 503 };

/**
 * El texto del 503 cuando ms-auth no responde (tanda-3-diseno §5.2: «Si ms-auth no responde, la sección dice …»). Es el
 * mismo en el middleware y en las rutas de servidor, que lo muestran tal cual en la pantalla: el middleware contesta
 * primero, así que si el texto fuera otro allí, el de la ruta nunca llegaría al navegador.
 */
export const SESION_NO_VALIDADA = "No se pudo validar la sesión: ms-auth no responde";

interface SuperadminSessionDeps {
  fetcher?: typeof fetch;
  usersBaseUrl?: string;
}

const AUTH_TIMEOUT_MS = 5000;

export async function resolveSuperadminSession(
  authorization: string,
  deps: SuperadminSessionDeps = {},
): Promise<SuperadminSessionResult> {
  const fetcher = deps.fetcher ?? fetch;
  const baseUrl = deps.usersBaseUrl ?? process.env.NEXT_PUBLIC_API_USERS;

  if (!baseUrl) {
    console.error("[superadmin] Falta NEXT_PUBLIC_API_USERS: no se puede verificar la sesión.");
    return { ok: false, status: 503 };
  }

  let response: Response;
  try {
    response = await fetcher(`${baseUrl}/auth/user/me`, {
      headers: { Authorization: authorization },
      signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    return { ok: false, status: 503 };
  }

  if (response.status === 401 || response.status === 403) return { ok: false, status: 401 };
  if (!response.ok) return { ok: false, status: 503 };

  let me: unknown;
  try {
    me = await response.json();
  } catch {
    return { ok: false, status: 503 };
  }

  const body = me as { id?: unknown; platformAdmin?: unknown } | null;
  const userId = typeof body?.id === "string" ? body.id.toLowerCase() : "";
  // Solo el booleano true que firma ms-auth: un texto "true" o la falta del dato dan 403.
  if (!userId || body?.platformAdmin !== true) return { ok: false, status: 403 };
  return { ok: true, userId };
}
