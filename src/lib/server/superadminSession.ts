import { SUPERADMIN_USER_IDS } from "@/lib/server/superadminUsers";

/** Resuelve la sesión de superadmin con `/auth/user/me` de ms-auth. Si ms-auth no responde, no se deja pasar. */
export type SuperadminSessionResult = { ok: true; userId: string } | { ok: false; status: 401 | 403 | 503 };

interface SuperadminSessionDeps {
  fetcher?: typeof fetch;
  usersBaseUrl?: string;
  superadminUserIds?: readonly string[];
}

const AUTH_TIMEOUT_MS = 5000;

export async function resolveSuperadminSession(
  authorization: string,
  deps: SuperadminSessionDeps = {},
): Promise<SuperadminSessionResult> {
  const fetcher = deps.fetcher ?? fetch;
  const baseUrl = deps.usersBaseUrl ?? process.env.NEXT_PUBLIC_API_USERS;
  const allowed = new Set((deps.superadminUserIds ?? SUPERADMIN_USER_IDS).map((id) => id.toLowerCase()));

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

  const raw = (me as { id?: unknown } | null)?.id;
  const userId = typeof raw === "string" ? raw.toLowerCase() : "";
  if (!userId || !allowed.has(userId)) return { ok: false, status: 403 };
  return { ok: true, userId };
}
