/**
 * Código con el que la app de Powip en Shopify abre `/shopify/vincular`.
 *
 * Llega en el fragmento del enlace (`#c=<código>`), que no viaja al servidor. Se lee una vez, se guarda
 * un rato en `sessionStorage` (así sobrevive a un inicio de sesión o a una recarga) y se quita de la
 * barra de direcciones. Nunca se muestra ni se escribe en logs.
 */

export const LINK_CODE_STORAGE_KEY = "powip.shopify.vincular";
/** El código vence a los 10 minutos; el mismo límite se aplica a lo guardado. */
export const LINK_CODE_TTL_MS = 10 * 60_000;
/** 32 bytes en base64url, sin relleno. */
export const LINK_CODE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

// Texto a revisar (Octa)
const EXPIRED_MESSAGE =
  "El código venció o ya se usó. Vuelve a Shopify y toca «Vincular con mi cuenta de Powip» otra vez.";
// Texto a revisar (Octa)
const GENERIC_MESSAGE = "No pudimos vincular la tienda. Inténtalo de nuevo.";

type LinkWindow = Pick<Window, "location" | "history" | "sessionStorage">;

function codeFromHash(hash: string): string | null {
  const code = new URLSearchParams(hash.replace(/^#/, "")).get("c");
  return code !== null && LINK_CODE_PATTERN.test(code) ? code : null;
}

function readStored(storage: Pick<Storage, "getItem" | "removeItem">, nowMs: number): string | null {
  const raw = storage.getItem(LINK_CODE_STORAGE_KEY);
  if (raw === null) return null;
  try {
    const saved: unknown = JSON.parse(raw);
    const { code, savedAt } = (saved ?? {}) as { code?: unknown; savedAt?: unknown };
    if (
      typeof code === "string" &&
      LINK_CODE_PATTERN.test(code) &&
      typeof savedAt === "number" &&
      nowMs >= savedAt &&
      nowMs - savedAt < LINK_CODE_TTL_MS
    ) {
      return code;
    }
  } catch {
    // Un guardado ilegible se trata igual que uno vencido.
  }
  storage.removeItem(LINK_CODE_STORAGE_KEY);
  return null;
}

/**
 * Devuelve el código de vinculación o `null`. Si el enlace trae uno válido, lo guarda y deja la URL sin
 * fragmento; si no, devuelve el guardado mientras tenga menos de 10 minutos. Si `sessionStorage` no se
 * puede usar, igual devuelve el del fragmento.
 */
export function takeLinkCode(win: LinkWindow, nowMs: number = Date.now()): string | null {
  const fromHash = codeFromHash(win.location.hash);
  if (fromHash) {
    try {
      win.sessionStorage.setItem(LINK_CODE_STORAGE_KEY, JSON.stringify({ code: fromHash, savedAt: nowMs }));
    } catch {
      // Sin almacenamiento, el código vale solo mientras esta página siga abierta.
    }
    win.history.replaceState(null, "", win.location.pathname + win.location.search);
    return fromHash;
  }
  try {
    return readStored(win.sessionStorage, nowMs);
  } catch {
    return null;
  }
}

export function clearLinkCode(storage: Pick<Storage, "removeItem">): void {
  try {
    storage.removeItem(LINK_CODE_STORAGE_KEY);
  } catch {
    // Nada que borrar si el almacenamiento no está disponible.
  }
}

function backendMessage(error: unknown): string | null {
  const message = (error as { response?: { data?: { message?: unknown } } } | null)?.response?.data?.message;
  const first = Array.isArray(message) ? message[0] : message;
  return typeof first === "string" && first.trim() !== "" ? first : null;
}

/** Mensaje para quien intentó vincular. Nunca incluye el código ni el cuerpo de la solicitud. */
export function linkErrorMessage(error: unknown): string {
  const status = (error as { response?: { status?: unknown } } | null)?.response?.status;
  if (status === 410) return EXPIRED_MESSAGE;
  if (status === 403 || status === 404 || status === 409 || status === 503) {
    return backendMessage(error) ?? GENERIC_MESSAGE;
  }
  return GENERIC_MESSAGE;
}
