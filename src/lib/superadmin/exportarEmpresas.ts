/**
 * FEAT-37 T6-2a — el Excel de Empresas, sacado de `ClientesView` para que el «Exportar» del Directorio y el del Dashboard
 * bajen el mismo archivo. Pide al servidor TODO lo filtrado (`page_size=all`) con los filtros, la búsqueda y el orden que
 * recibe, y arma la hoja «Filtros» con los mismos nombres que la pantalla (los chips y el uso viven acá por eso). El
 * teléfono de la empresa, cuando el dueño no tiene, sale de `GET /company`: lo pasa quien ya lo leyó y, si no, se pide
 * acá (sin él, el del dueño o vacío, como siempre). Nada se calcula: estados, uso y montos vienen del servidor.
 */
import { toast } from "sonner";
import { ESTADO_CLIENTE, ESTADO_USO } from "@/app/superadmin/_components/ui";
import { getClientesPagina } from "@/services/superadminListas";
import { getSuperadminCompanies } from "@/services/superadminService";
import { descargarTabla } from "./excel";
import { limaDay } from "./fechas";
import { fullName, gatewayLabel } from "./model";
import type { ChipClientes, InsightsRow, ParamsClientes, UsoClientes } from "./types";

export interface FiltroEmpresas {
  id: ChipClientes;
  label: string;
  /** Depende del bloque de integraciones: sin él, el chip no se ofrece y el servidor no lo aplica. */
  integraciones?: boolean;
}

/** Id del filtro que también usa el aviso «N empresas sin acceso siguen conectadas» del Resumen (`?filtro=`). */
export const FILTRO_CONECTADA_SIN_ACCESO = "conectada-sin-acceso";

/**
 * Los chips. Qué filas entran en cada uno y su cuenta (`filterCounts`) lo decide el servidor. «Activos» es `PAYING` y
 * «Sin pago» es `NEVER_PAID` (FilterCounts de ms-subscription): dicen lo mismo que la pastilla de estado.
 */
export const FILTROS_EMPRESAS: FiltroEmpresas[] = [
  { id: "todos", label: "Todos" },
  { id: "pagan", label: "Activos" },
  { id: "mora", label: "En mora" },
  { id: "se-fueron", label: "Se fueron" },
  { id: "sin-plan", label: "Sin pago" },
  { id: "cortesia", label: "Cortesía" },
  { id: "sin-empresa", label: "Sin empresa" },
  { id: "sin-canal", label: "Sin canal" },
  { id: "suspendidas", label: "Suspendidas" },
  // Plan 18 F2: lo que cortaría INTEGRATIONS_ENFORCEMENT. Sin el bloque de integraciones el chip no se muestra y un enlace
  // a este filtro se ve como «Todos» (el servidor tampoco lo aplica).
  { id: FILTRO_CONECTADA_SIN_ACCESO, label: "Conectada y sin acceso", integraciones: true },
  { id: "en-riesgo", label: "En riesgo" },
  { id: "con-oportunidad", label: "Con oportunidad" },
];

/**
 * Filtros que solo se abren desde un enlace (los avisos de «Qué atender hoy»): no tienen chip fijo; mientras están activos
 * aparece uno con su cuenta y una ✕ para quitarlo.
 */
export const FILTROS_DE_ENLACE: FiltroEmpresas[] = [
  { id: "renovacion-apagada", label: "Renovación apagada" },
  { id: "baja-programada", label: "Baja programada" },
];

export type UsoEmpresas = "todas" | UsoClientes;

export const USOS_EMPRESAS: { id: UsoEmpresas; label: string }[] = [
  { id: "todas", label: "Todo uso" },
  { id: "activa", label: "Activa" },
  { id: "fria", label: "Fría" },
  { id: "abandonada", label: "Abandonada" },
  { id: "recibe-sin-uso", label: "Recibe pedidos y nadie entra" },
];

/** Lo que se suma al plan: sus add-ons y los RUC extra («2 RUC extra»). */
export function extrasDelPlan(r: InsightsRow): string[] {
  if (!r.client) return [];
  const extras = r.client.addOns.map((a) => a.name);
  if (r.client.extraRucs.length > 0) extras.push(`${r.client.extraRucs.length} RUC extra`);
  return extras;
}

/** «Plan + add-ons + N RUC extra», o «—» sin plan. */
export function planYAddOns(r: InsightsRow): string {
  if (!r.client?.plan) return "—";
  return [r.client.plan, ...extrasDelPlan(r)].join(" + ");
}

export const nombresIntegraciones = (r: InsightsRow): string => (r.integrations ?? []).map((i) => i.name).join(", ");

/** Lo mismo que dice la pantalla: «Ninguna» si el servicio respondió sin nada, «sin datos» si no llegó. */
const integracionesParaExcel = (r: InsightsRow): string =>
  r.integrations === null ? "sin datos" : r.integrations.length === 0 ? "Ninguna" : nombresIntegraciones(r);

const etiquetaFiltro = (id: ChipClientes | null): string =>
  [...FILTROS_EMPRESAS, ...FILTROS_DE_ENLACE].find((f) => f.id === (id ?? "todos"))?.label ?? id ?? "Todos";

const etiquetaUso = (id: UsoClientes | null): string => USOS_EMPRESAS.find((u) => u.id === (id ?? "todas"))?.label ?? id ?? "Todo uso";

/** Lo que el Excel lee de cada empresa de `GET /company`. */
type EmpresaConTelefono = { id: string; phone?: string | null };

/**
 * Baja el Excel de Empresas con lo que el servidor devuelve para esos filtros (todos opcionales: sin nada, todo). Si no se
 * puede traer la lista, lo dice con un aviso y no baja nada; nunca rechaza.
 */
export async function exportarEmpresas(
  pedido: Partial<Omit<ParamsClientes, "page" | "pageSize">> = {},
  opciones: { empresas?: readonly EmpresaConTelefono[] } = {},
): Promise<void> {
  const params: ParamsClientes = {
    page: 1,
    pageSize: "all",
    filtro: pedido.filtro ?? null,
    uso: pedido.uso ?? null,
    exentas: pedido.exentas ?? false,
    q: pedido.q ?? "",
    sort: pedido.sort ?? null,
    dir: pedido.dir ?? "desc",
  };
  try {
    const [todo, empresas] = await Promise.all([
      getClientesPagina(params),
      // Sin las empresas el Excel sale igual (con el teléfono del dueño): no es motivo para no bajarlo.
      opciones.empresas ?? getSuperadminCompanies().catch((): EmpresaConTelefono[] => []),
    ]);
    const telefonoDeEmpresa = new Map(empresas.map((e) => [e.id, e.phone ?? undefined]));
    await descargarTabla({
      titulo: "Superadmin - Clientes",
      filtros: [
        ["Estado", etiquetaFiltro(params.filtro)],
        ["Uso", etiquetaUso(params.uso)],
        ["Solo exentas", params.exentas ? "Sí" : "No"],
        ["Búsqueda", params.q || "—"],
      ],
      hoja: "Clientes",
      columnas: [
        { header: "Empresa", key: "empresa", width: 32 },
        { header: "Dueño", key: "dueno", width: 28 },
        { header: "Correo", key: "correo", width: 30 },
        { header: "Teléfono", key: "telefono", width: 16 },
        { header: "Estado", key: "estado", width: 12 },
        { header: "Plan y add-ons", key: "plan", width: 30 },
        { header: "S/ por mes", key: "mrr", width: 12, numFmt: '"S/" #,##0.00' },
        { header: "Vence", key: "vence", width: 12 },
        { header: "Pago", key: "pago", width: 10 },
        { header: "Uso", key: "uso", width: 12 },
        { header: "Último ingreso", key: "ingreso", width: 16 },
        { header: "Creados 30 d", key: "creados", width: 12 },
        { header: "Leads 30 d", key: "leads", width: 12 },
        { header: "Trabajados 30 d", key: "trabajados", width: 14 },
        { header: "Entregados 30 d", key: "entregados", width: 14 },
        { header: "Integraciones", key: "integraciones", width: 32 },
      ],
      filas: todo.rows.map((r) => ({
        empresa: r.name,
        dueno: fullName(r.owner),
        correo: r.owner?.email ?? "",
        telefono: r.owner?.phoneNumber ?? (r.companyId ? telefonoDeEmpresa.get(r.companyId) : undefined) ?? "",
        estado: r.state ? ESTADO_CLIENTE[r.state].texto : "sin datos",
        plan: planYAddOns(r),
        mrr: r.client?.mrr ?? null,
        vence: r.client?.endDate ?? "",
        pago: gatewayLabel(r.client?.gateway),
        uso: r.usageState ? ESTADO_USO[r.usageState].texto : "",
        ingreso: r.signInKnown ? (r.lastSignInAt ? limaDay(r.lastSignInAt) : "nunca") : "sin datos",
        creados: r.usage?.created ?? null,
        leads: r.usage?.leads ?? null,
        trabajados: r.usage?.worked ?? null,
        entregados: r.usage?.delivered ?? null,
        integraciones: integracionesParaExcel(r),
      })),
    });
  } catch {
    toast.error("No se pudo armar el Excel de clientes");
  }
}
