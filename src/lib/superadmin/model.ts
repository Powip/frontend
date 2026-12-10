// FEAT-37 — lo que queda del modelo del superadmin en el navegador. Desde T5-1 (regla de oro) las filas de Clientes, el
// estado de uso, las señales, los add-ons, la red de Oportunidades, los conteos y los avisos llegan calculados en
// `GET /subscriptions/admin/insights` (ms-subscription), y desde T5-3 la cola de Altas en `admin/onboarding`. Acá quedan
// nombres, etiquetas y las listas de las pestañas que no pasaron a insights (Usuarios, Ingresos), que solo cruzan por
// userId/companyId lo que ya llega calculado.

import type { Company } from "@/services/companyService";
import { addDays, limaMonth } from "./fechas";
import type { AdminClient, AdminClients, AdminExpiring, AdminMonth, ClientState, InsightsAlert, UserSummary } from "./types";

const CUSTOM_PREFIX = "CUSTOM_";

export const isCustomRole = (roleName: string | null | undefined): boolean => !!roleName?.startsWith(CUSTOM_PREFIX);

export function roleLabel(roleName: string | null | undefined): string {
  if (!roleName) return "Sin rol";
  return isCustomRole(roleName) ? "Rol propio" : roleName;
}

export function fullName(user: UserSummary | null | undefined): string {
  if (!user) return "";
  const nombre = [user.name, user.surname].filter((p) => p?.trim()).join(" ").trim();
  return nombre || user.email;
}

export interface RegistradoSinPagar {
  user: UserSummary;
  /** "yyyy-MM" de Lima en que se registró. */
  mes: string;
  intento: boolean;
}

/** Usuario sin empresa, con rol USUARIO y sin pagos de plan. «Intentó» si abrió un pago de Flow sin terminarlo. */
export function registradosSinPagar(
  users: UserSummary[],
  companies: Company[] | null,
  clients: AdminClients | null,
): RegistradoSinPagar[] {
  const dueños = new Set((companies ?? []).map((c) => c.userId));
  const clientePorUsuario = new Map((clients?.clients ?? []).map((c) => [c.userId, c]));
  return users
    .filter((u) => u.roleName === "USUARIO" && !u.companyId && !dueños.has(u.id))
    .filter((u) => (clientePorUsuario.get(u.id)?.paymentsCount ?? 0) === 0)
    .map((u) => ({
      user: u,
      mes: u.createdAt ? limaMonth(u.createdAt) : "",
      intento: (clientePorUsuario.get(u.id)?.checkoutAttempts ?? 0) > 0,
    }));
}

/** Los estados de un cliente con un plan vivo (paga, debe o está de cortesía). */
export const CON_PLAN: ClientState[] = ["PAYING", "OVERDUE", "COURTESY"];

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

const HREF_SERVICIOS = "/superadmin/integraciones#servicios";

/**
 * Los dueños con la baja programada: se van al vencer, no hay a quién cobrarle ni a quién renovar. Solo PAYING o
 * COURTESY, como `cancelScheduled` de insights: una baja ya vigente o cortada también trae `cancelRequestedAt`.
 */
export function usuariosConBaja(clients: AdminClient[]): Set<string> {
  return new Set(
    clients.filter((c) => c.cancelRequestedAt != null && (c.state === "PAYING" || c.state === "COURTESY")).map((c) => c.userId),
  );
}

/**
 * Lo que vence desde hoy hasta dentro de `dias` días, sin quien tiene la baja programada. Es la cuenta de «N vencen en 7
 * días» y las filas de la tabla de Vencimientos a 7 días: las dos salen de acá para que el número del aviso y el de la
 * tabla a la que lleva sean el mismo.
 */
export function vencenEn(expiring: AdminExpiring[], hoy: string, dias: number, conBaja: ReadonlySet<string>): AdminExpiring[] {
  const limite = addDays(hoy, dias);
  return expiring.filter((e) => e.endDate <= limite && !conBaja.has(e.userId));
}

/**
 * El único aviso de «Qué atender hoy» que arma el navegador (T5-1, D5-4): los servicios de Powip que no responden, de
 * `/api/superadmin/plataforma?parte=servicios`. El resto llega calculado en `alerts` de `admin/insights`. «Lento» y «sin
 * configurar» no son una caída.
 */
export function avisoServicios(servicios: ReadonlyArray<{ estado: string }> | null | undefined): InsightsAlert | null {
  const caidos = (servicios ?? []).filter((s) => s.estado === "caido").length;
  if (caidos === 0) return null;
  return {
    id: "servicios",
    tone: "bad",
    text: `${caidos} ${plural(caidos, "servicio no responde", "servicios no responden")}`,
    href: HREF_SERVICIOS,
    count: caidos,
    amount: null,
  };
}

/** Lo que cambió en el formulario de edición. null/undefined y "" son lo mismo: no se manda. */
export function changedUserFields(
  original: Record<string, string | null | undefined>,
  form: Record<string, string>,
): Partial<Record<string, string>> {
  const cambios: Partial<Record<string, string>> = {};
  for (const [clave, valor] of Object.entries(form)) {
    const antes = (original[clave] ?? "").trim();
    const despues = (valor ?? "").trim();
    if (antes !== despues) cambios[clave] = despues;
  }
  return cambios;
}

/** 401/403 → la cuenta no tiene permiso; cualquier otra falla (404 durante un despliegue, 5xx, red) → no disponible. */
export function blockProblem(error: unknown): "permiso" | "no-disponible" {
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  return status === 401 || status === 403 ? "permiso" : "no-disponible";
}

const PASARELA: Record<string, string> = { FLOW: "Flow", MANUAL: "Manual", MERCADOPAGO: "Mercado Pago", SHOPIFY: "Shopify" };

/** "FLOW" → "Flow". */
export function gatewayLabel(gateway: string | null | undefined): string {
  if (!gateway) return "—";
  return PASARELA[gateway.toUpperCase()] ?? gateway;
}

/** Meses desde el primero con algún movimiento (no se muestran meses anteriores al primer pago registrado). */
export function mesesConMovimiento(meses: AdminMonth[]): AdminMonth[] {
  const primero = meses.findIndex(
    (m) =>
      m.collectedPlan + m.collectedOther + m.newCustomers + m.renewed + m.returned + m.lost + m.failed + m.closingCustomers > 0,
  );
  return primero < 0 ? [] : meses.slice(primero);
}
