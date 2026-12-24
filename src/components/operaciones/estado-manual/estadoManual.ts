import { API } from "@/lib/api";
import axiosAuth from "@/lib/axiosAuth";

/** FEAT-43 T1d — «Cambiar estado» a mano (ms-ventas `order-header/estado-manual`). */
export type EstadoDestino = "DESPACHADO" | "ENTREGADO" | "DESHACER";
export type CobroMotorizado = "cobrado" | "no_cobrado";

export interface EstadoOmitido {
  id: string;
  orderNumber: string | null;
  codigo: string;
  motivo: string;
}

export interface EstadoManualResultado {
  cambiados: string[];
  omitidos: EstadoOmitido[];
  resumen: {
    deshacibles: number;
    sinIngreso: number;
    sinConfirmar: { total: number; couriers: string[] };
    motorizado: { total: number; saldo: number };
    conSaldo: { total: number; saldo: number };
  };
}

export interface MarcaManual {
  orderId: string;
  estado: "DESPACHADO" | "ENTREGADO";
  marcadoPor: string | null;
}

export interface CambioEstado {
  estado: EstadoDestino;
  fechaEntrega?: string;
  cobroMotorizado?: CobroMotorizado;
}

/** Tope del servidor para revisar una selección. */
export const MAX_PEDIDOS_ESTADO = 1000;
/** Cada pedido se guarda por separado: en partes chicas la pantalla muestra el avance y ninguna petición se corta. */
export const PEDIDOS_POR_PARTE = 25;

const url = () => `${API.ventas}/order-header/estado-manual`;

export const simularEstado = async (ids: string[], cambio: CambioEstado, signal?: AbortSignal) =>
  (await axiosAuth.post<EstadoManualResultado>(url(), { ids, ...cambio, simular: true }, { signal, timeout: 20_000 })).data;

export const leerMarcas = async (ids: string[], signal?: AbortSignal) =>
  (await axiosAuth.post<{ marcas: MarcaManual[] }>(`${url()}/vigentes`, { ids }, { signal, timeout: 15_000 })).data.marcas;

/** Una parte después de la otra. Si una falla, sus pedidos quedan sin confirmar y las demás siguen. */
export async function cambiarEstado(
  ids: string[],
  cambio: CambioEstado,
  onProgress: (hechos: number) => void,
): Promise<{ cambiados: string[]; omitidos: EstadoOmitido[]; sinRespuesta: number }> {
  const cambiados: string[] = [];
  const omitidos: EstadoOmitido[] = [];
  let sinRespuesta = 0;
  for (let start = 0; start < ids.length; start += PEDIDOS_POR_PARTE) {
    const parte = ids.slice(start, start + PEDIDOS_POR_PARTE);
    try {
      const { data } = await axiosAuth.post<EstadoManualResultado>(url(), { ids: parte, ...cambio }, { timeout: 90_000 });
      cambiados.push(...data.cambiados);
      omitidos.push(...data.omitidos);
    } catch {
      sinRespuesta += parte.length;
    }
    onProgress(Math.min(start + parte.length, ids.length));
  }
  return { cambiados, omitidos, sinRespuesta };
}

const ROLES = new Set(["ADMIN", "ADMINISTRADOR", "OWNER", "SUPERADMIN", "SUPER_ADMIN", "OPERACIONES"]);

/** La misma regla que ms-ventas: el Administrador y Operaciones. */
export const puedeCambiarEstado = (role: string | null | undefined): boolean =>
  ROLES.has((role ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase());

/** «Motivo: ORD-1, ORD-2»; con más de cuatro, solo la cantidad. */
export function agruparMotivos(omitidos: readonly EstadoOmitido[]): Array<{ motivo: string; pedidos: string }> {
  const groups = new Map<string, string[]>();
  for (const { motivo, orderNumber, id } of omitidos) groups.set(motivo, [...(groups.get(motivo) ?? []), orderNumber ?? id.slice(0, 8)]);
  return [...groups].map(([motivo, numbers]) => ({
    motivo,
    pedidos: numbers.length > 4 ? `${numbers.length} pedidos` : numbers.join(", "),
  }));
}

/** Nota de la fila del pedido marcado a mano. */
export function notaMarcado(
  marca: Pick<MarcaManual, "estado">,
  order: { shalomStatus?: string | null; saldo: number },
  courier: string | null | undefined,
  esShalom: boolean,
): string {
  const estado = (order.shalomStatus ?? "").trim().toUpperCase();
  if (marca.estado === "DESPACHADO")
    return esShalom && !["EN_TRANSITO", "EN_DESTINO", "ENTREGADO"].includes(estado)
      ? "Marcado a mano. Falta que Shalom confirme el ingreso. Si no lo confirma en 24 horas, el registro vence."
      : "Marcado a mano.";
  const parts = ["Marcado a mano."];
  if (esShalom && estado !== "ENTREGADO") parts.push(`${courier?.trim() || "El courier"} todavía no confirma la entrega.`);
  if (order.saldo > 0) parts.push(`Falta cobrar S/ ${order.saldo.toFixed(2)}.`);
  return parts.join(" ");
}
