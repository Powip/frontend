import type { BorradorCambio, CalculoCambio, Cambio, EtiquetaCambio, ItemPedidoCambio, ParteCambio, QuePaso, Solucion, TipoCambio } from "@/services/cambiosService";
import { soles } from "@/components/liquidaciones-courier/liquidationFormat";
import type { Tono } from "./piezas";

// FEAT-44 T2 — textos y reglas de los faltantes y cambios, sin pantalla. Quien decide es ms-ventas.

export const TIPO_CAMBIO: Record<TipoCambio, { nombre: string; icono: string; tuvo: string; clase: string }> = {
  CAMBIO: { nombre: "Cambio", icono: "⇄", tuvo: "Tuvo cambio", clase: "bg-[#7a1fb5] text-white" },
  FALTANTE: { nombre: "Faltante", icono: "＋", tuvo: "Tuvo faltante", clase: "bg-[#1f4fc7] text-white" },
  RECOJO: { nombre: "Recojo", icono: "↩", tuvo: "Tuvo recojo", clase: "bg-[#b4520c] text-white" },
  CANCELACION: { nombre: "Cancelación parcial", icono: "−", tuvo: "Tuvo cancelación parcial", clase: "bg-[#4b5563] text-white" },
};

export type FiltroTipo = "" | "ventas" | "abierto" | TipoCambio;
export const FILTRO_TIPO: Array<[FiltroTipo, string]> = [
  ["", "Tipo: todos"], ["ventas", "Solo ventas"], ["abierto", "Con cambio o faltante abierto"],
  ["CAMBIO", "Cambios"], ["FALTANTE", "Faltantes"], ["RECOJO", "Recojos"], ["CANCELACION", "Cancelación parcial"],
];

export const QUE_PASO: Array<[QuePaso, string]> = [["falto", "No llegó"], ["llego_otro", "Llegó otro"], ["quiere_cambiar", "Quiere cambiarlo"]];
export const quePasoTexto = (q: QuePaso) => QUE_PASO.find(([id]) => id === q)![1];
export const SOLUCIONES: Record<QuePaso, Array<[Solucion, string]>> = {
  falto: [["enviar", "Enviárselo"], ["cancelar", "Ya no lo quiere"]],
  llego_otro: [["cambiar", "Cambiarlo por el correcto"], ["quedar", "Se queda con lo que llegó"], ["devolver", "Devolverlo y cancelar"]],
  quiere_cambiar: [["cambiar", "Cambiarlo por otro"], ["devolver", "Devolverlo y cancelar"]],
};
/** Necesitan recoger un producto: llegan con T3 (motorizado) y T4 (agencia). */
export const conRecojo = (s: Solucion) => s === "cambiar" || s === "devolver";

export const MOTIVOS: Record<ParteCambio, string[]> = {
  negocio: ["Faltó en el empaque", "Se envió otra talla o producto", "Producto fallado", "Se perdió en el reparto"],
  cliente: ["Eligió mal la talla", "No le gustó o se arrepintió", "Quiere otro color o modelo"],
};
export const PARTES: Record<ParteCambio, string> = { negocio: "Negocio", cliente: "Cliente" };

export const cambioAbierto = (c: Pick<Cambio, "estado">) => c.estado === "abierto" || c.estado === "procesando";
export interface PedidoConCambios { cambios?: EtiquetaCambio[] | null; parentOrderNumber?: string | null }
/** El caso abierto donde este pedido es el original: el menú ofrece «Ver cambio» en vez de «Faltante o cambio». */
export const casoAbierto = (cambios?: EtiquetaCambio[] | null) => cambios?.find((c) => c.abierto && !c.esVinculado);
const SALIO = new Set(["EN_ENVIO", "DESPACHADO", "ENTREGADO"]);
export type AccionCambio = { texto: "Faltante o cambio" } | { texto: "Ver cambio"; id: string };
/** Qué ofrece el menú de un pedido; null si no corresponde (no salió, o es él mismo el cambio). */
export function accionCambio(o: { status: string; cambios?: EtiquetaCambio[] | null }): AccionCambio | null {
  const propio = o.cambios?.find((c) => c.esVinculado);
  if (propio) return { texto: "Ver cambio", id: propio.id };
  const abierto = casoAbierto(o.cambios);
  if (abierto) return { texto: "Ver cambio", id: abierto.id };
  return SALIO.has(o.status) ? { texto: "Faltante o cambio" } : null;
}

/** El pedido lleva un cambio con recojo: qué deja el courier y qué se lleva. null si solo entrega. */
export function recojoDe(cambios?: EtiquetaCambio[] | null) {
  const c = cambios?.find((x) => x.esVinculado && x.recoge?.length);
  return c ? { origen: c.origen, entrega: c.entrega, recoge: c.recoge! } : null;
}
/** §5: la indicación que lee el courier en las observaciones, recortada a lo que acepta su API. */
export function indicacionRecojo(cambios: EtiquetaCambio[] | null | undefined, max: number): string {
  const r = recojoDe(cambios);
  if (!r) return "";
  const texto = r.entrega.length
    ? `CAMBIO: recoger ${r.recoge.join(", ")} antes de entregar ${r.entrega.join(", ")}. Si no lo tiene, no entregar.`
    : `RECOJO: recoger ${r.recoge.join(", ")}. No se entrega nada.`;
  return texto.length > max ? `${texto.slice(0, max - 1)}…` : texto;
}

export const tonoCambio = (c: Pick<Cambio, "estadoTexto">): Tono =>
  c.estadoTexto === "Cerrado" ? "verde"
  : c.estadoTexto === "Anulado" ? "gris"
  : c.estadoTexto === "No se hizo el cambio" || c.estadoTexto === "Dinero por devolver" ? "rojo"
  : c.estadoTexto === "Procesando con inventario" ? "naranja" : "azul";

/** Columnas «Tipo» y «Pedido de origen» del Excel; vacío si la empresa no tiene v2.3 (los pedidos llegan sin `cambios`). */
export function columnasCambio({ cambios, parentOrderNumber }: PedidoConCambios): { tipoCambio?: string; pedidoOrigen?: string } {
  if (!cambios) return {};
  const propio = cambios.find((c) => c.esVinculado);
  if (propio) return { tipoCambio: TIPO_CAMBIO[propio.tipo].nombre, pedidoOrigen: propio.origen };
  // Cambio hecho antes de FEAT-44 (H12): tiene pedido original pero no un caso.
  if (parentOrderNumber) return { tipoCambio: "Cambio", pedidoOrigen: parentOrderNumber };
  const casos = cambios.map((c) => (c.abierto ? `${TIPO_CAMBIO[c.tipo].nombre} abierto` : TIPO_CAMBIO[c.tipo].tuvo));
  return { tipoCambio: ["Venta", ...new Set(casos)].join(" · "), pedidoOrigen: "" };
}

/* ---------- Formulario ---------- */

export interface LineaForm {
  quePaso: QuePaso | "";
  solucion: Solucion | "";
  cantidad: number;
  ubicacion: "almacen" | "perdido" | "";
  llego: { id: string; nombre: string } | null;
}
export interface CambioForm {
  lineas: Record<string, LineaForm>;
  causa: ParteCambio | "";
  motivo: string;
  costo: string;
  paga: ParteCambio | "";
  nota: string;
  medio: "whatsapp" | "llamada" | "";
  aFavor: "devolver" | "saldo" | "";
}
export const lineaVacia = (libres: number): LineaForm => ({ quePaso: "", solucion: "", cantidad: libres, ubicacion: "", llego: null });
export const FORM_VACIO: CambioForm = { lineas: {}, causa: "", motivo: "", costo: "", paga: "", nota: "", medio: "", aFavor: "" };

const lineaLista = (l: LineaForm) =>
  !!l.solucion && !conRecojo(l.solucion) && (l.quePaso !== "falto" || !!l.ubicacion) && (l.quePaso !== "llego_otro" || !!l.llego);
const marcadas = (f: CambioForm, items: ItemPedidoCambio[]) => items.flatMap((i) => (f.lineas[i.id]?.quePaso ? [{ item: i, l: f.lineas[i.id] }] : []));
/** Todos los productos marcados están completos: ya se puede calcular y pedir lo demás. */
export const lineasListas = (f: CambioForm, items: ItemPedidoCambio[]) => {
  const m = marcadas(f, items);
  return m.length > 0 && m.every(({ l }) => lineaLista(l));
};
export const conEnvio = (f: CambioForm, items: ItemPedidoCambio[]) => marcadas(f, items).some(({ l }) => l.solucion === "enviar");

/** Lo que se manda a ms-ventas; `costo` ya leído. Lo que no corresponde al caso no se manda. */
export function armarCambio(f: CambioForm, items: ItemPedidoCambio[], costo: number | undefined | null, aFavor: number): BorradorCambio {
  const envio = conEnvio(f, items);
  const paga = f.paga || f.causa;
  return {
    lineas: marcadas(f, items).map(({ item, l }) => ({
      itemId: item.id, quePaso: l.quePaso as QuePaso, solucion: l.solucion as Solucion, cantidad: l.cantidad,
      ...(l.quePaso === "falto" && l.ubicacion ? { ubicacion: l.ubicacion } : {}),
      ...(l.quePaso === "llego_otro" && l.llego ? { varianteLlegoId: l.llego.id } : {}),
    })),
    ...(f.causa ? { causa: f.causa } : {}),
    ...(f.motivo ? { motivo: f.motivo } : {}),
    ...(envio && typeof costo === "number" ? { costoEnvio: costo } : {}),
    ...(envio && paga ? { pagaEnvio: paga } : {}),
    ...(envio && f.causa && paga !== f.causa && f.nota.trim() ? { notaAcuerdo: f.nota.trim() } : {}),
    ...(envio && f.medio ? { acuerdoMedio: f.medio } : {}),
    ...(aFavor > 0 && f.aFavor ? { aFavor: f.aFavor } : {}),
  };
}

/** Lo primero que falta para poder guardar; vacío si está completo. */
export function faltaCambio(f: CambioForm, items: ItemPedidoCambio[], costo: number | undefined | null, calculo: Pick<CalculoCambio, "aFavor"> | undefined): string {
  const m = marcadas(f, items);
  if (!m.length) return "Marca qué pasó con cada producto.";
  for (const { item, l } of m) {
    if (!l.solucion) return `Elige qué quiere el cliente con ${item.nombre}.`;
    if (l.quePaso === "llego_otro" && !l.llego) return `Elige qué le llegó en lugar de ${item.nombre}.`;
    if (l.quePaso === "falto" && !l.ubicacion) return `Indica dónde está ${item.nombre}.`;
  }
  if (!f.causa) return "Indica de quién fue el error.";
  if (!f.motivo) return "Elige el motivo.";
  if (conEnvio(f, items)) {
    if (costo === undefined) return "Escribe el costo del envío (0 si no cuesta).";
    if (costo === null) return "Revisa el costo del envío.";
    if (f.paga && f.paga !== f.causa && !f.nota.trim()) return "Explica por qué se acordó así el envío.";
    if (!f.medio) return "Indica por dónde aceptó el cliente.";
  }
  if (!calculo) return "Calculando...";
  if (calculo.aFavor > 0 && !f.aFavor) return "Elige qué se hace con el dinero a favor del cliente.";
  return "";
}

/* ---------- Mensaje al cliente ---------- */

const listar = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} y ${l[l.length - 1]}`);
export interface DatosMensaje {
  cliente: string | null;
  orderNumber: string;
  entrega: string[];
  pagaEnvio: ParteCambio | null;
  costoEnvio: number;
  enAgencia: boolean;
  cobrar: number;
  aFavor: number;
  destinoAFavor: "devolver" | "saldo" | null;
}
export function mensajeCliente(d: DatosMensaje): string {
  const nombre = d.cliente?.trim().split(/\s+/)[0];
  const partes = [`Hola${nombre ? ` ${nombre}` : ""}, sobre tu pedido ${d.orderNumber}:`];
  if (d.entrega.length) {
    partes.push(`Te enviaremos ${listar(d.entrega)}.`);
    partes.push(
      d.pagaEnvio !== "cliente" || !d.costoEnvio ? "El envío lo asumimos nosotros."
      : d.enAgencia ? "El envío va por tu cuenta, como acordamos."
      : `El envío de ${soles(d.costoEnvio)} va por tu cuenta, como acordamos.`,
    );
  } else partes.push("Actualizamos tu pedido con lo que te quedaste.");
  if (d.cobrar > 0) partes.push(`Total a pagar: ${soles(d.cobrar)}.`);
  if (d.aFavor > 0) partes.push(d.destinoAFavor === "saldo" ? `Te quedan ${soles(d.aFavor)} de saldo para tu próxima compra.` : `Te devolveremos ${soles(d.aFavor)}.`);
  return partes.join(" ");
}
export const seEntrega = (c: Pick<Cambio, "lineas">) => c.lineas.filter((l) => l.solucion === "enviar").map((l) => `${l.cantidad} × ${l.nombre}`);
