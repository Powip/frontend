/**
 * FEAT-37 T6-2a — el Perfil 360 de una empresa en página propia (`/superadmin/clientes/[id]`): su enlace, la clave que
 * llega en la ruta, las 12 pestañas del mockup y lo que la ficha arma con lo que ya está en la lista de Clientes. Nada de
 * esto calcula plata ni estados: los trae `admin/insights`.
 */
import type { AdminInsights, AdminInsightsFicha, EmpresaDelDueño, InsightsRow } from "./types";

type ClientRow = InsightsRow;

export type ClavePestaña =
  | "salud"
  | "ventas"
  | "pedidos"
  | "productos"
  | "facturacion"
  | "pagos"
  | "envios"
  | "integraciones"
  | "suscripcion"
  | "usuarios"
  | "soporte"
  | "actividad";

/** Las pestañas del mockup (más «Actividad», que suma Powip), en su orden. */
export const PESTAÑAS_PERFIL: readonly { clave: ClavePestaña; etiqueta: string }[] = [
  { clave: "salud", etiqueta: "Salud" },
  { clave: "ventas", etiqueta: "Ventas & GMV" },
  { clave: "pedidos", etiqueta: "Pedidos" },
  { clave: "productos", etiqueta: "Productos & SKUs" },
  { clave: "facturacion", etiqueta: "Facturación" },
  { clave: "pagos", etiqueta: "Pagos & Recaudos" },
  { clave: "envios", etiqueta: "Envíos & Couriers" },
  { clave: "integraciones", etiqueta: "Integraciones & Upsell" },
  { clave: "suscripcion", etiqueta: "Suscripción" },
  { clave: "usuarios", etiqueta: "Usuarios" },
  { clave: "soporte", etiqueta: "Soporte" },
  { clave: "actividad", etiqueta: "Actividad" },
];

export function esPestaña(v: unknown): v is ClavePestaña {
  return typeof v === "string" && PESTAÑAS_PERFIL.some((p) => p.clave === v);
}

/** El enlace al Perfil 360 de una fila (`c1`, `user:u9`), con la pestaña si se pide una. */
export function hrefPerfil(key: string, pestaña?: ClavePestaña): string {
  return `/superadmin/clientes/${encodeURIComponent(key)}${pestaña ? `?pestana=${pestaña}` : ""}`;
}

/** La clave de la fila tal como llega en la ruta: escapada o no. Una mal escapada se usa tal cual (el servidor dirá 404). */
export function claveDeRuta(id: string): string {
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
}

/**
 * La ficha armada con lo que ya está en una lista de Clientes (con las empresas del dueño que están en ella): se muestra
 * en el acto mientras llega la del servidor. Sin la fila en la lista, nada.
 */
export function fichaDesdeFilas(datos: AdminInsights | undefined, key: string): AdminInsightsFicha | undefined {
  const rows = datos?.rows ?? [];
  const filaDeLaPagina = rows.find((r) => r.key === key);
  if (!datos || !filaDeLaPagina) return undefined;
  const delDueño = filaDeLaPagina.ownerId ? rows.filter((r) => r.ownerId === filaDeLaPagina.ownerId && r.companyId) : [];
  return {
    generatedAt: datos.generatedAt,
    today: datos.today,
    sources: datos.sources,
    thresholds: datos.thresholds,
    riskHelp: datos.riskHelp,
    row: filaDeLaPagina,
    ownerCompanies: delDueño.map((r) => ({ key: r.key, companyId: r.companyId as string, name: r.name })),
  };
}

/**
 * Las empresas del dueño de la ficha abierta: «Cortar ahora» pide elegir cuál si tiene más de una. La ficha solo lee de
 * cada una `companyId`, `name`, `exempt` y `suspended`; el backend no manda la exención ni la suspensión de las otras:
 * salen de las filas que se conocen si están en ellas (si no, no se avisa que sigue entrando).
 */
export function empresasDelDueñoDe(
  abierta: ClientRow | null,
  ownerCompanies: EmpresaDelDueño[] | undefined,
  filas: ClientRow[],
): ClientRow[] {
  if (!abierta) return [];
  return (ownerCompanies ?? []).map((e) => {
    const conocida = e.key === abierta.key ? abierta : filas.find((r) => r.key === e.key);
    return {
      ...abierta,
      key: e.key,
      companyId: e.companyId,
      name: e.name,
      exempt: conocida?.exempt ?? false,
      suspended: conocida?.suspended ?? false,
    };
  });
}

/**
 * «Cambiar plan» se ofrece en una suscripción manual o de Flow que sigue viva y sin baja programada. Sin un plan vivo
 * («Se fue» o «Sin plan») cada acción sobre ella da SUBSCRIPTION_ENDED.
 */
export function puedeCambiarPlan(row: ClientRow): boolean {
  const client = row.client?.subscriptionId ? row.client : null;
  const manual = client?.gateway === "MANUAL";
  const enFlow = client?.gateway === "FLOW";
  const terminada = row.state === "LOST" || row.state === "NEVER_PAID";
  return !!client && (manual || enFlow) && !row.cancelScheduled && !terminada;
}
