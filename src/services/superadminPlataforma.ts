import axiosAuth from "@/lib/axiosAuth";
import type { Bloque, ComprobantesEmpresa, IntegracionesDeEmpresa, RespuestaMonitor, Servicios } from "@/lib/server/plataforma";

// FEAT-37 T4-2 — datos de la plataforma que no salen de ms-subscription. Los pide la ruta de servidor
// `/api/superadmin/plataforma` (la que guarda el token interno hacia ms-sunat), con el `Bearer` de la sesión.

export interface UsoAddOns {
  /** `ok: false` = ms-sunat no respondió: el uso de SUNAT se muestra «—», no 0. */
  sunat: { ok: boolean; from?: string; to?: string; rows?: { companyId: string; count: number }[] };
}

export async function getUsoAddOns(): Promise<UsoAddOns> {
  const { data } = await axiosAuth.get("/api/superadmin/plataforma?parte=uso-addons");
  return data;
}

/** Plan 11: la salud de cada servicio y los problemas abiertos. Cada bloque llega con `ok`: uno caído no tumba al resto. */
export async function getServicios(): Promise<Servicios> {
  const { data } = await axiosAuth.get("/api/superadmin/plataforma?parte=servicios");
  return data;
}

/** Plan 18: volumen, uptime y estado de cada integración, ya armados por el servidor. */
export async function getMonitor(): Promise<RespuestaMonitor> {
  const { data } = await axiosAuth.get("/api/superadmin/plataforma?parte=monitor");
  return data;
}

/**
 * Plan 18 F2: lo que cada empresa tiene conectado. `{ ok: false }` = ms-integrations no respondió: Clientes dice «—»
 * en esa columna, no «ninguna».
 */
export async function getIntegracionesPorEmpresa(): Promise<Bloque<IntegracionesDeEmpresa[]>> {
  const { data } = await axiosAuth.get("/api/superadmin/plataforma?parte=integraciones");
  return data;
}

/**
 * T5-4: los comprobantes SUNAT de una empresa en 30 días (por tipo y estado, la suma aceptada en soles y en dólares, los
 * últimos 10). `{ ok: false }` = ms-sunat no respondió: la ficha lo dice con «Reintentar».
 */
export async function getComprobantesEmpresa(companyId: string): Promise<Bloque<ComprobantesEmpresa>> {
  const { data } = await axiosAuth.get("/api/superadmin/plataforma", { params: { parte: "comprobantes", companyId } });
  return data;
}
