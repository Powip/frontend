import { tokenStore } from "@/lib/tokenStore";

// FEAT-37 T5-8 — token de paso de la 2FA del superadmin. ms-auth lo da a cambio del código de 6 dígitos (o uno de
// respaldo) y ms-subscription lo pide en el header `X-Step-Up` de las acciones con dinero cuando `MONEY_2FA_MODE` está
// en `enforce` (403 `STEP_UP_REQUIRED` si falta o no vale). Dura 10 minutos y sirve para varias acciones.
//
// Se guarda SOLO en esta variable del módulo: nunca en localStorage, sessionStorage ni una cookie. Se pierde al
// recargar, se borra al cerrar sesión (`AuthContext.logout`) y deja de valer solo si cambia la sesión (otro login u
// otra empresa: cambia la época de `tokenStore`). Un XSS dentro del panel igual podría usarlo mientras vive: la 2FA
// protege de una clave o una sesión robadas, no de código que corre dentro de la sesión (relevamiento §4.6).

export const CABECERA_TOKEN_DE_PASO = "X-Step-Up";
export const CODIGO_TOKEN_DE_PASO_REQUERIDO = "STEP_UP_REQUIRED";

/** Un token que vence en menos de esto ya no se manda: la acción llegaría vencida y el backend la rechazaría. */
export const MARGEN_VENCIMIENTO_MS = 15_000;
/** Sin una fecha de vencimiento legible, alcanza para el reintento inmediato de la acción. */
const SIN_FECHA_MS = 60_000;
/** Nunca más de lo que permite ms-auth (`STEP_UP_TTL_MINUTES` va de 1 a 15; ms-subscription rechaza un token más largo). */
const TOPE_MS = 15 * 60_000;

let token: string | null = null;
let venceEn = 0;
let epoca: number | null = null;

function limpiar(): void {
  token = null;
  venceEn = 0;
  epoca = null;
}

export const tokenDePaso = {
  /**
   * Guarda el token que acaba de dar ms-auth, atado a la sesión de ahora. `expiresAt` es el ISO que manda el backend,
   * con su reloj: si acá ya parece vencido (la compu adelantada) o no se puede leer, vale para el reintento inmediato.
   */
  guardar(stepUpToken: string, expiresAt: string | null | undefined, ahora: number = Date.now()): void {
    if (!stepUpToken) return limpiar();
    const restante = typeof expiresAt === "string" ? Date.parse(expiresAt) - ahora : Number.NaN;
    venceEn = ahora + (restante > MARGEN_VENCIMIENTO_MS ? Math.min(restante, TOPE_MS) : SIN_FECHA_MS + MARGEN_VENCIMIENTO_MS);
    token = stepUpToken;
    epoca = tokenStore.snapshot().epoch;
  },
  /** El token si todavía vale para esta sesión (con el margen); si no, lo borra y devuelve null. */
  vigente(ahora: number = Date.now()): string | null {
    if (token === null) return null;
    if (epoca !== tokenStore.snapshot().epoch || ahora >= venceEn - MARGEN_VENCIMIENTO_MS) {
      limpiar();
      return null;
    }
    return token;
  },
  limpiar,
};

type CabeceraDePaso = { [CABECERA_TOKEN_DE_PASO]: string };

/** `{ "X-Step-Up": token }` con un token vigente; `{}` sin él. Para sumar a headers que ya existen. */
export function cabecerasDePaso(): CabeceraDePaso | Record<string, never> {
  const vigente = tokenDePaso.vigente();
  return vigente ? { [CABECERA_TOKEN_DE_PASO]: vigente } : {};
}

/** `{ headers: { "X-Step-Up": token } }` con un token vigente; `{}` sin él. Para sumar a una config de axios (`delete`). */
export function configDePaso(): { headers?: CabeceraDePaso } {
  const vigente = tokenDePaso.vigente();
  return vigente ? { headers: { [CABECERA_TOKEN_DE_PASO]: vigente } } : {};
}

/**
 * La config como argumento opcional: `[config]` con un token vigente y `[]` sin él, para
 * `axiosAuth.post(url, body, ...argsDePaso())`. Sin token, la llamada queda exactamente igual que antes.
 */
export function argsDePaso(): [] | [{ headers: CabeceraDePaso }] {
  const { headers } = configDePaso();
  return headers ? [{ headers }] : [];
}

/** El 403 `STEP_UP_REQUIRED` de ms-subscription (o del reset de ms-auth): falta el token de paso o ya no vale. */
export function esTokenDePasoRequerido(error: unknown): boolean {
  const response = (error as { response?: { status?: number; data?: unknown } } | null)?.response;
  const data = response?.data;
  return (
    response?.status === 403 &&
    typeof data === "object" &&
    data !== null &&
    (data as { code?: unknown }).code === CODIGO_TOKEN_DE_PASO_REQUERIDO
  );
}

/** Abre el diálogo del código y resuelve `true` cuando ya hay un token de paso guardado, `false` si se canceló. */
export type PedirCodigo = () => Promise<boolean>;

/**
 * Corre `intento`; si el backend pide el token de paso, borra el que había (vencido o rechazado), pide el código y
 * corre `intento` UNA vez más. Quien llama arma `intento` con el mismo requestId, así que el reintento es la misma
 * acción. Si se cancela o no hay quien pida el código, sube el 403 tal cual (`mensajeError` lo traduce). Un segundo
 * 403 también sube: no se pide el código en bucle (por ejemplo, con `STEP_UP_SECRET` distinto entre servicios).
 */
export async function conTokenDePaso<T>(intento: () => Promise<T>, pedirCodigo: PedirCodigo | null): Promise<T> {
  try {
    return await intento();
  } catch (error) {
    if (!esTokenDePasoRequerido(error)) throw error;
    tokenDePaso.limpiar();
    if (!pedirCodigo || !(await pedirCodigo())) throw error;
    try {
      return await intento();
    } catch (otro) {
      if (esTokenDePasoRequerido(otro)) tokenDePaso.limpiar();
      throw otro;
    }
  }
}
