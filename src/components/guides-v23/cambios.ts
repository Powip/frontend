import type { BorradorCambio, CalculoCambio, Cambio, Devolucion, EtapaDevolucion, EtiquetaCambio, ItemPedidoCambio, MomentoPago, ParteCambio, ProductoNuevo, QuePaso, ReglaPrecio, Solucion, TipoCambio } from "@/services/cambiosService";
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
/** Necesitan recoger un producto: hoy a domicilio; en agencia llegan con T4. */
export const conRecojo = (s: Solucion) => s === "cambiar" || s === "devolver";

export const MOTIVOS: Record<ParteCambio, string[]> = {
  negocio: ["Faltó en el empaque", "Se envió otra talla o producto", "Producto fallado", "Se perdió en el reparto"],
  cliente: ["Eligió mal la talla", "No le gustó o se arrepintió", "Quiere otro color o modelo"],
};
export const PARTES: Record<ParteCambio, string> = { negocio: "Negocio", cliente: "Cliente" };

export const cambioAbierto = (c: Pick<Cambio, "estado">) => c.estado === "abierto" || c.estado === "procesando" || c.estado === "por_definir";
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

/** Cada estado con su color, su grupo en la bandeja y si espera a alguien del negocio. */
const ESTADO_CAMBIO: Record<string, [Tono, GrupoCambio, boolean?]> = {
  "Por definir": ["rojo", "Por definir", true],
  "No se hizo el cambio": ["rojo", "Por definir", true],
  "Pago por validar": ["naranja", "Con el cliente"],
  "Procesando con inventario": ["naranja", "Por enviar"],
  "En Preparados": ["morado", "Por enviar"],
  "En ruta": ["azul", "En ruta"],
  "Entrega por validar": ["naranja", "En ruta", true],
  "Por recibir en almacén": ["naranja", "Por recibir", true],
  "Recepción con diferencia": ["rojo", "Por recibir", true],
  "Dinero por devolver": ["naranja", "Por devolver dinero", true],
  Cerrado: ["verde", "Cerrados"],
  "Cerrado sin cambio": ["gris", "Cerrados"],
  Anulado: ["gris", "Cerrados"],
};
export type GrupoCambio = "Por definir" | "Con el cliente" | "Por enviar" | "En ruta" | "Por recibir" | "Por devolver dinero" | "Cerrados";
export const GRUPOS_CAMBIO: GrupoCambio[] = ["Por definir", "Con el cliente", "Por enviar", "En ruta", "Por recibir", "Por devolver dinero"];
type ConEstado = Pick<Cambio, "estadoTexto">;
export const tonoCambio = (c: ConEstado): Tono => ESTADO_CAMBIO[c.estadoTexto]?.[0] ?? "azul";
export const grupoCambio = (c: ConEstado): GrupoCambio => ESTADO_CAMBIO[c.estadoTexto]?.[1] ?? "En ruta";
/** Lo que espera a alguien del negocio; lo demás está en manos del courier o del cliente. */
export const esperaAlNegocio = (c: ConEstado & Pick<Cambio, "aviso">) => !!ESTADO_CAMBIO[c.estadoTexto]?.[2] || !!c.aviso;

export const loReporto = (c: Pick<Cambio, "origen" | "creadoNombre">) => `Lo reportó ${c.origen === "repartidor" ? "el repartidor" : c.creadoNombre ?? "Ventas"}`;

/** Lo que se abre dentro del caso; lo demás se hace en otra pantalla. */
export type PasoCambio = "recibir" | "devolver" | "resolver" | "definir";
export type PermisoPaso = "admin" | "recibir" | "crear" | "dinero";
export interface SiguientePaso { texto: string; quien: PermisoPaso; href?: string; paso?: PasoCambio }
const enPedidos = (tab: string, c: Pick<Cambio, "vinculado">) => `/operaciones/pedidos?tab=${tab}&q=${encodeURIComponent(c.vinculado ?? "")}`;
/** §10: el único botón que hace avanzar el caso; null si ya no falta nada o hay que esperar. */
export function siguientePaso(c: Pick<Cambio, "estadoTexto" | "vinculado" | "vinculadoEstado" | "puedeCerrarSinCambio" | "revision" | "recibiendo">): SiguientePaso | null {
  if (c.recibiendo) return null;
  switch (c.estadoTexto) {
    case "Por definir": return { texto: "Definir solución", quien: "crear", paso: "definir" };
    case "Pago por validar": return { texto: "Validar pago", quien: "dinero", href: "/finanzas/validar-pagos" };
    case "En Preparados": return c.vinculadoEstado === "ASIGNADO_A_GUIA"
      ? { texto: "Ver guía", quien: "recibir", href: enPedidos("camino", c) }
      : { texto: "Asignar guía", quien: "recibir", href: enPedidos("preparados", c) };
    case "En ruta": return { texto: "Ver guía", quien: "crear", href: enPedidos(c.vinculadoEstado === "DESPACHADO" ? "despachados" : "camino", c) };
    case "Entrega por validar": return { texto: "Validar entrega", quien: "recibir", href: "/operaciones/entregas-por-validar" };
    case "No se hizo el cambio": return { texto: c.revision === "mal" && c.puedeCerrarSinCambio ? "Cerrar sin cambio" : "Reprogramar", quien: "crear", paso: "resolver" };
    case "Por recibir en almacén": return { texto: "Recibir en almacén", quien: "recibir", paso: "recibir" };
    case "Recepción con diferencia": return { texto: "Resolver diferencia", quien: "recibir", paso: "recibir" };
    case "Dinero por devolver": return { texto: "Registrar devolución de dinero", quien: "dinero", paso: "devolver" };
    default: return null;
  }
}

/* ---------- Devoluciones por llegar (§7) ---------- */

export const ETAPAS: Record<EtapaDevolucion, { texto: string; boton: string }> = {
  espera: { texto: "El cliente aún no lo envía", boton: "Recordar al cliente" },
  transito: { texto: "En camino a tu agencia", boton: "Reclamar a Shalom" },
  agencia: { texto: "Llegó a tu agencia, por recoger", boton: "Avisar para recoger" },
  puerta: { texto: "El repartidor debe recogerlo", boton: "Avisar al repartidor" },
  repartidor: { texto: "Lo tiene el repartidor", boton: "Avisar al repartidor" },
  diferencia: { texto: "Con diferencia", boton: "Copiar detalle" },
};
export const diasTexto = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;
export const listaRecoge = (c: Pick<Cambio, "recoge">) => listar(c.recoge ?? []);
/** Lo que se copia para avisarle a quien tiene el producto. */
export function mensajeAviso(d: Pick<Devolucion, "etapa" | "orderNumber" | "codigo" | "cliente" | "recoge" | "devNota">): string {
  const productos = listaRecoge(d);
  if (d.etapa === "puerta") return `${d.orderNumber}: falta recoger ${productos}${d.cliente ? ` de ${d.cliente}` : ""}.`;
  if (d.etapa === "diferencia") return `Revisar ${d.codigo}: ${d.devNota || `la recepción de ${productos} quedó con diferencia`}.`;
  if (d.etapa === "repartidor") return `Tienes pendiente entregar en almacén: ${productos}, del cambio ${d.codigo}.`;
  return `${d.codigo}: ${ETAPAS[d.etapa].texto.toLowerCase()}, ${productos}.`;
}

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
  nuevo: Pick<ProductoNuevo, "variantId" | "nombre" | "variante" | "precio" | "stock" | "mismoProducto"> | null;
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
  reglaPrecio: ReglaPrecio;
  momentoPago: MomentoPago;
}
export const lineaVacia = (libres: number): LineaForm => ({ quePaso: "", solucion: "", cantidad: libres, ubicacion: "", llego: null, nuevo: null });
export const FORM_VACIO: CambioForm = { lineas: {}, causa: "", motivo: "", costo: "", paga: "", nota: "", medio: "", aFavor: "", reglaPrecio: "respeta", momentoPago: "al_recibir" };

/** Un caso «Por definir» abre el formulario con lo que marcó el repartidor. */
export const formDeFaltan = (caso: Pick<Cambio, "faltan"> | undefined): CambioForm => !caso?.faltan?.length ? FORM_VACIO : {
  ...FORM_VACIO, causa: "negocio", motivo: MOTIVOS.negocio[0],
  lineas: Object.fromEntries(caso.faltan.map((x) => [x.itemId, { ...lineaVacia(x.cantidad), quePaso: "falto" as const }])),
};
export const nombreNuevo = (n: Pick<ProductoNuevo, "nombre" | "variante">) => [n.nombre, n.variante].filter(Boolean).join(" · ");
/** Cambia un producto por otro que se elige; si llegó otro, se le manda el que pidió. */
export const pideNuevo = (l: LineaForm) => l.quePaso === "quiere_cambiar" && l.solucion === "cambiar";
/** El nuevo cuesta más: hay que decidir si se respeta lo que pagó. Otra talla o color del mismo producto no cambia el precio. */
export const nuevoCuestaMas = (f: CambioForm, items: ItemPedidoCambio[]) => marcadas(f, items).some(({ item, l }) =>
  pideNuevo(l) && !!l.nuevo && !l.nuevo.mismoProducto && l.nuevo.precio > item.pagado / (item.cantidad || 1) + 0.004);

const lineaLista = (l: LineaForm) =>
  !!l.solucion && (!pideNuevo(l) || !!l.nuevo) && (l.quePaso !== "falto" || !!l.ubicacion) && (l.quePaso !== "llego_otro" || !!l.llego);
const marcadas = (f: CambioForm, items: ItemPedidoCambio[]) => items.flatMap((i) => (f.lineas[i.id]?.quePaso ? [{ item: i, l: f.lineas[i.id] }] : []));
/** Todos los productos marcados están completos: ya se puede calcular y pedir lo demás. */
export const lineasListas = (f: CambioForm, items: ItemPedidoCambio[]) => {
  const m = marcadas(f, items);
  return m.length > 0 && m.every(({ l }) => lineaLista(l));
};
export const conEnvio = (f: CambioForm, items: ItemPedidoCambio[]) => marcadas(f, items).some(({ l }) => l.solucion === "enviar" || conRecojo(l.solucion as Solucion));
/** Qué sale y qué se recoge con lo que va marcado. */
export function movimientos(f: CambioForm, items: ItemPedidoCambio[]) {
  const m = marcadas(f, items);
  return {
    entrega: m.flatMap(({ item, l }) => l.solucion !== "enviar" && l.solucion !== "cambiar" ? []
      : [`${l.cantidad} × ${pideNuevo(l) && l.nuevo ? nombreNuevo(l.nuevo) : item.nombre}`]),
    recoge: m.flatMap(({ item, l }) => conRecojo(l.solucion as Solucion) ? [`${l.cantidad} × ${l.quePaso === "llego_otro" && l.llego ? l.llego.nombre : item.nombre}`] : []),
  };
}

/** §8: el dinero se devuelve solo si algo se canceló o se devolvió; en un cambio por algo más barato queda como saldo. */
export const puedeDevolverDinero = (f: Pick<CambioForm, "lineas">, items: ItemPedidoCambio[]) =>
  items.some((i) => { const l = f.lineas[i.id]; return !!l?.quePaso && ["cancelar", "devolver"].includes(l.solucion); });

/** Lo que se manda a ms-ventas; `costo` ya leído. Lo que no corresponde al caso no se manda. */
export function armarCambio(f: CambioForm, items: ItemPedidoCambio[], costo: number | undefined | null, dinero: { aFavor: number; cobrar: number }): BorradorCambio {
  const envio = conEnvio(f, items);
  const paga = f.paga || f.causa;
  return {
    lineas: marcadas(f, items).map(({ item, l }) => ({
      itemId: item.id, quePaso: l.quePaso as QuePaso, solucion: l.solucion as Solucion, cantidad: l.cantidad,
      ...(l.quePaso === "falto" && l.ubicacion ? { ubicacion: l.ubicacion } : {}),
      ...(l.quePaso === "llego_otro" && l.llego ? { varianteLlegoId: l.llego.id } : {}),
      ...(pideNuevo(l) && l.nuevo ? { varianteNuevaId: l.nuevo.variantId } : {}),
    })),
    ...(f.causa ? { causa: f.causa } : {}),
    ...(f.motivo ? { motivo: f.motivo } : {}),
    ...(envio && typeof costo === "number" ? { costoEnvio: costo } : {}),
    ...(envio && paga ? { pagaEnvio: paga } : {}),
    ...(envio && f.causa && paga !== f.causa && f.nota.trim() ? { notaAcuerdo: f.nota.trim() } : {}),
    ...(envio && f.medio ? { acuerdoMedio: f.medio } : {}),
    ...(dinero.aFavor > 0 && f.aFavor ? { aFavor: f.aFavor } : {}),
    ...(nuevoCuestaMas(f, items) ? { reglaPrecio: f.reglaPrecio } : {}),
    ...(dinero.cobrar > 0 ? { momentoPago: f.momentoPago } : {}),
  };
}

/** Lo primero que falta para poder guardar; vacío si está completo. */
export function faltaCambio(f: CambioForm, items: ItemPedidoCambio[], costo: number | undefined | null, calculo: Pick<CalculoCambio, "aFavor"> | undefined): string {
  const m = marcadas(f, items);
  if (!m.length) return "Marca qué pasó con cada producto.";
  for (const { item, l } of m) {
    if (!l.solucion) return `Elige qué quiere el cliente con ${item.nombre}.`;
    if (l.quePaso === "llego_otro" && !l.llego) return `Elige qué le llegó en lugar de ${item.nombre}.`;
    if (pideNuevo(l) && !l.nuevo) return `Elige el producto nuevo en lugar de ${item.nombre}.`;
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
  recoge: string[];
  /** No pasó la revisión: se queda con el que tiene. */
  sinCambio?: boolean;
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
  if (d.sinCambio) return `${partes[0]} el producto no pasó la revisión, por eso no se hizo el cambio y te quedas con el que tienes.`;
  if (d.entrega.length) partes.push(`Te enviaremos ${listar(d.entrega)}.`);
  if (d.recoge.length)
    partes.push(`El repartidor recogerá ${listar(d.recoge)}. Debe estar tal como lo recibiste, sin uso, con etiqueta y empaque. Si no pasa la revisión, no hay cambio ni devolución.`);
  if (d.entrega.length || d.recoge.length) {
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
export const seEntrega = (c: Pick<Cambio, "lineas" | "entrega">) =>
  c.entrega ?? c.lineas.filter((l) => l.solucion === "enviar").map((l) => `${l.cantidad} × ${l.nombre}`);
/** Lo que entregó o debe entregar el cliente. */
export const productoQueVuelve = (l: Cambio["lineas"][number]) => (l.quePaso === "llego_otro" && l.llego ? l.llego : l.nombre);

/** Por qué precio se acordó el cambio por otro producto; vacío si no hubo diferencia. */
export function precioAcordado(c: Pick<Cambio, "lineas" | "reglaPrecio">): string {
  if (c.lineas.some((l) => (l.diferencia ?? 0) < 0)) return "Diferencia a favor del cliente";
  return c.reglaPrecio === "cobra_diferencia" ? "Se cobra la diferencia" : c.reglaPrecio === "respeta" ? "Se respeta lo que pagó" : "";
}
/** Qué entra y qué sale del almacén por este caso. */
export function movimientosStock(c: Pick<Cambio, "lineas" | "codigo">): string[] {
  return c.lineas.flatMap((l) => {
    const n = l.cantidad;
    const pide = l.nuevo ?? l.nombre;
    return [
      l.quePaso === "falto" && (l.ubicacion === "perdido" ? `${n} × ${l.nombre}: merma, salió y se perdió` : `+${n} ${l.nombre}: no había salido`),
      l.quePaso === "llego_otro" && `+${n} ${l.nombre}: no había salido`,
      l.quePaso === "llego_otro" && l.llego && `−${n} ${l.llego}: salió por error`,
      (l.solucion === "enviar" || l.solucion === "cambiar") && `−${n} ${pide}: sale con ${c.codigo}`,
      conRecojo(l.solucion) && (
        l.recepcion === "stock" ? `+${n} ${productoQueVuelve(l)}: volvió al stock`
        : l.recepcion === "merma" ? `${n} × ${productoQueVuelve(l)}: volvió fallado, merma`
        : l.recepcion === "perdida" ? `${n} × ${productoQueVuelve(l)}: no volvió, pérdida`
        : `${n} × ${productoQueVuelve(l)}: por recibir`),
    ].filter((x): x is string => !!x);
  });
}
