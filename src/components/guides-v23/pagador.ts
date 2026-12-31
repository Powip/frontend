import axiosAuth from "@/lib/axiosAuth";
import { API } from "@/lib/api";
import { parseSoles } from "@/components/modals/guideCostForm";

/** FEAT-43 T2 (§5.8 y §10) — quién paga el flete de cada pedido y cuánto se le cobra al cliente. */
export type FletePaga = "negocio" | "cliente";
export type YaCobrado = "restar" | "devolver";

/** Lo que la persona cambió en la ventana, por pedido. */
export interface PagadorEdicion {
  paga?: FletePaga;
  /** Envío cobrado al cliente, tal como se escribió. */
  envio?: string;
  yaCobrado?: YaCobrado;
}

export interface PagadorBase {
  id: string;
  /** Según la venta; null = sin definir (lo paga el negocio). */
  fletePaga: FletePaga | null;
  /** Envío cobrado en la venta. */
  envioCents: number;
  /** Lo que falta cobrar del pedido. */
  saldoCents: number;
  /** Con este courier el cliente recoge en una agencia. */
  enAgencia: boolean;
  /** Tarifa del courier; null = no se sabe. */
  tarifaCents: number | null;
}

export interface PagadorFila {
  paga: FletePaga;
  /** El cliente le paga el flete al courier en la agencia: no se cobra en la venta ni es costo del negocio. */
  pagaEnAgencia: boolean;
  envioCents: number;
  /** Texto del campo «Envío cobrado al cliente». */
  envioTexto: string;
  saldoCents: number;
  porDevolverCents: number;
  /** La venta ya cobró el envío y ahora se paga en la agencia: qué corresponde hacer con ese monto. */
  yaCobrado: { cents: number; corresponde: YaCobrado; elegido: boolean } | null;
  error: string | null;
  cambiaPagador: boolean;
  cambia: boolean;
}

export const PAGADOR_LABEL: Record<FletePaga, string> = { negocio: "Negocio", cliente: "Cliente" };

export function calcularPagador(base: PagadorBase, edicion: PagadorEdicion = {}): PagadorFila {
  const antes = base.fletePaga ?? "negocio";
  const paga = edicion.paga ?? antes;
  const pagaEnAgencia = paga === "cliente" && base.enAgencia;
  // La tarifa solo se propone al pasar a «Cliente»: si la venta ya se guardó así sin monto, no se cobra sola.
  const porDefecto = paga === "cliente" && antes !== "cliente" ? base.envioCents || base.tarifaCents || 0 : base.envioCents;
  const envioTexto = edicion.envio ?? (porDefecto / 100).toFixed(2);

  let envioCents = porDefecto;
  let error: string | null = null;
  let yaCobrado: PagadorFila["yaCobrado"] = null;
  if (pagaEnAgencia) {
    envioCents = 0;
    if (base.envioCents > 0) {
      const corresponde: YaCobrado = base.saldoCents >= base.envioCents ? "restar" : "devolver";
      const elegido = edicion.yaCobrado === corresponde;
      yaCobrado = { cents: base.envioCents, corresponde, elegido };
      if (!elegido) envioCents = base.envioCents;
    }
  } else {
    const escrito = parseSoles(envioTexto);
    // Con «Cliente» el monto es opcional: vacío = S/ 0.
    if (escrito === "invalid" || (escrito === null && paga !== "cliente")) error = "Escribe un monto válido";
    else envioCents = Math.round((escrito ?? 0) * 100);
    if (error) envioCents = base.envioCents;
  }

  const saldo = base.saldoCents + envioCents - base.envioCents;
  const cambiaPagador = paga !== antes;
  return {
    paga,
    pagaEnAgencia,
    envioCents,
    envioTexto,
    saldoCents: Math.max(0, saldo),
    porDevolverCents: Math.max(0, -saldo),
    yaCobrado,
    error,
    cambiaPagador,
    cambia: cambiaPagador || envioCents !== base.envioCents || (yaCobrado !== null && !yaCobrado.elegido),
  };
}

export interface PagadorPedidoInput {
  id: string;
  fletePaga: FletePaga;
  envioCobrado?: number;
  yaCobrado?: YaCobrado;
}

/** Solo los pedidos que cambian, con lo que espera ms-ventas. */
export function pagadorPayload(filas: ReadonlyMap<string, PagadorFila>): PagadorPedidoInput[] {
  return [...filas]
    .filter(([, fila]) => fila.cambia)
    .map(([id, fila]) => ({
      id,
      fletePaga: fila.paga,
      ...(fila.pagaEnAgencia ? (fila.yaCobrado ? { yaCobrado: fila.yaCobrado.corresponde } : {}) : { envioCobrado: fila.envioCents / 100 }),
    }));
}

export interface PagadorGuardado {
  id: string;
  orderNumber: string;
  fletePaga: FletePaga;
  envioCobrado: number;
  grandTotal: number;
  saldo: number;
  porDevolver: number;
}

export interface PagadorRespuesta {
  cambiados: PagadorGuardado[];
  omitidos: { id: string; motivo: string }[];
}

/** El servidor acepta hasta 100 pedidos por llamada. */
const LOTE = 100;

export async function guardarPagador(
  orders: PagadorPedidoInput[],
  opciones: { motivo?: string; courier?: string; guiaNueva?: boolean },
): Promise<PagadorRespuesta> {
  const total: PagadorRespuesta = { cambiados: [], omitidos: [] };
  for (let i = 0; i < orders.length; i += LOTE) {
    const { data } = await axiosAuth.post<PagadorRespuesta>(`${API.ventas}/order-header/envio-pagador`, {
      orders: orders.slice(i, i + LOTE),
      ...opciones,
    });
    total.cambiados.push(...data.cambiados);
    total.omitidos.push(...data.omitidos);
  }
  return total;
}
