import axiosAuth from "@/lib/axiosAuth";
import { argsDePaso } from "@/lib/superadmin/tokenDePaso";
import type {
  AdminAction,
  AltaEmpresaBody,
  AltaSuscripcionBody,
  AltaSuscripcionResultado,
  AsegurarDueñoBody,
  CuentaEncontrada,
  DueñoAsegurado,
  EmpresaAltaCreada,
  InvitacionEnviada,
  VistaPreviaAlta,
  VistaPreviaAltaBody,
} from "@/lib/superadmin/types";

// FEAT-37 E2 — alta completa del cliente desde el panel (solo superadmin). Llama a ms-auth (cuenta del dueño y link
// para la clave), ms-subscription (suscripción manual) y ms-company (empresa). Todo con axiosAuth. Los pasos que
// escriben llevan un requestId: repetirlo devuelve lo ya hecho sin aplicarlo de nuevo.

const auth = () => `${process.env.NEXT_PUBLIC_API_USERS?.replace("/api/v1", "") || "http://localhost:8080"}/api/v1/auth/admin`;
const subs = () => `${process.env.NEXT_PUBLIC_API_SUBS || "http://localhost:8081/api/v1"}/subscriptions/admin`;
const company = () => process.env.NEXT_PUBLIC_API_COMPANY;
const id = (valor: string) => encodeURIComponent(valor);

/** Paso 1: busca cuentas por correo, documento o teléfono (coincidencia exacta; mínimo 3 caracteres; hasta 10). */
export async function buscarCuentas(q: string): Promise<CuentaEncontrada[]> {
  const { data } = await axiosAuth.get(`${auth()}/users/lookup`, { params: { q } });
  return data;
}

/** Paso 1: crea la cuenta del dueño o promueve una que ya existe y no tiene empresa. */
export async function asegurarDueño(body: AsegurarDueñoBody): Promise<DueñoAsegurado> {
  const { data } = await axiosAuth.post(`${auth()}/owners`, body);
  return data;
}

/**
 * Paso 2: la suscripción manual del cliente (con su pago o como cortesía) y el canal por el que llegó. Mueve dinero:
 * suma `X-Step-Up` si hay un token de paso vigente (FEAT-37 T5-8). Los demás pasos (ms-auth y ms-company) no lo piden.
 */
export async function crearSuscripcionManual(userId: string, body: AltaSuscripcionBody): Promise<AltaSuscripcionResultado> {
  const { data } = await axiosAuth.post(`${subs()}/clients/${id(userId)}/manual-subscription`, body, ...argsDePaso());
  return data;
}

/**
 * D5-6: vista previa del paso 2 (montos, total, total por mes, período y avisos), calculada por el backend con las mismas
 * funciones que el alta. Sin `userId` (la cuenta todavía no se creó) va a la ruta sin cliente: no cambia ningún número.
 */
export async function previsualizarAlta(
  userId: string | null,
  body: VistaPreviaAltaBody,
  signal?: AbortSignal,
): Promise<VistaPreviaAlta> {
  const url = userId ? `${subs()}/clients/${id(userId)}/manual-subscription/preview` : `${subs()}/manual-subscription/preview`;
  const { data } = await axiosAuth.post(url, body, { timeout: 10_000, signal });
  return data;
}

/**
 * Paso 3: la empresa del dueño (con su tienda por defecto). Con 200 la empresa ya está guardada aunque
 * `ownerSync` o `warehouse` digan `failed`: quien llama decide qué mostrar y reintenta con la misma llamada.
 */
export async function crearEmpresaAlta(body: AltaEmpresaBody): Promise<EmpresaAltaCreada> {
  const { data } = await axiosAuth.post(`${company()}/company`, {
    user_id: body.userId,
    name: body.name,
    ...(body.ruc?.trim() ? { cuit: body.ruc.trim() } : {}),
    billing_address: body.billingAddress,
    phone: body.phone,
    billing_email: body.billingEmail,
  });
  return data;
}

/** Paso 4: manda (o reenvía) al correo del dueño el link de 72 h para crear su contraseña. */
export async function invitar(userId: string, body: { requestId: string }): Promise<InvitacionEnviada> {
  const { data } = await axiosAuth.post(`${auth()}/users/${id(userId)}/invite`, body);
  return data;
}

/**
 * Historial de acciones sobre cuentas (alta del dueño, links, acciones de Usuarios). ms-auth no conoce la suscripción: va
 * en null. Con `userId` y `companyId` juntos trae lo del usuario Y lo de cualquier cuenta de esa empresa; sin `companyId`,
 * solo lo del usuario.
 */
export async function getAuthActions(filtro: { userId?: string; companyId?: string; limit?: number } = {}): Promise<AdminAction[]> {
  const { data } = await axiosAuth.get(`${auth()}/actions`, { params: filtro });
  return (data as Omit<AdminAction, "source" | "subscriptionId">[]).map((a) => ({
    ...a,
    subscriptionId: null,
    source: "usuarios" as const,
  }));
}
