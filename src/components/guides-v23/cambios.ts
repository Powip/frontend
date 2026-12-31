import type { RetornoEtiqueta } from "@/services/retornosService";
import type { BorradorCambio, CalculoCambio, Cambio, DatosDevolucion, Devolucion, EtapaDevolucion, EtiquetaCambio, ItemPedidoCambio, MomentoPago, ParteCambio, ProductoNuevo, QuePaso, ReglaPrecio, Solucion, TipoCambio } from "@/services/cambiosService";
import { soles } from "@/components/liquidaciones-courier/liquidationFormat";
import { agenciaParaCliente } from "./agenciaParaCliente";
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
/** El cliente devuelve un producto: lo recoge el courier o, si su pedido va a una agencia, lo manda él por Shalom. */
export const conRecojo = (s: Solucion) => s === "cambiar" || s === "devolver";

export const MOTIVOS: Record<ParteCambio, string[]> = {
  negocio: ["Faltó en el empaque", "Se envió otra talla o producto", "Producto fallado", "Se perdió en el reparto"],
  cliente: ["Eligió mal la talla", "No le gustó o se arrepintió", "Quiere otro color o modelo"],
};
export const PARTES: Record<ParteCambio, string> = { negocio: "Negocio", cliente: "Cliente" };

export const cambioAbierto = (c: Pick<Cambio, "estado">) => c.estado === "abierto" || c.estado === "procesando" || c.estado === "por_definir";
export interface PedidoConCambios { cambios?: EtiquetaCambio[] | null; parentOrderNumber?: string | null; retorno?: RetornoEtiqueta | null }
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
  const c = cambios?.find((x) => x.esVinculado && !x.porAgencia && x.recoge?.length);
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
  "Falta que el cliente acepte": ["naranja", "Con el cliente"],
  "Pago por validar": ["naranja", "Con el cliente"],
  "Procesando con inventario": ["naranja", "Por enviar"],
  "Esperando que el cliente lo envíe": ["naranja", "Con el cliente"],
  "Shalom no encuentra la guía": ["rojo", "Con el cliente", true],
  "Por consultar en Shalom": ["azul", "Con el cliente"],
  "En camino a tu agencia": ["azul", "Por recibir"],
  "Por recoger en Shalom": ["naranja", "Por recibir", true],
  "Falta la clave del cliente": ["naranja", "Por recibir", true],
  "Por pedir retorno en Shalom": ["rojo", "Por recibir", true],
  "Falta registrar en Shalom": ["naranja", "Por enviar", true],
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
/** «Falta la guía y el código del cliente»: cambia según lo que ya mandó. */
const FALTA_GUIA: [Tono, GrupoCambio] = ["naranja", "Con el cliente"];
const deEstado = (c: ConEstado) => ESTADO_CAMBIO[c.estadoTexto] ?? (/^Falta .* del cliente$/.test(c.estadoTexto) ? FALTA_GUIA : undefined);
export const tonoCambio = (c: ConEstado): Tono => deEstado(c)?.[0] ?? "azul";
export const grupoCambio = (c: ConEstado): GrupoCambio => deEstado(c)?.[1] ?? "En ruta";
/** Lo que espera a alguien del negocio; lo demás está en manos del courier o del cliente. */
export const esperaAlNegocio = (c: ConEstado & Pick<Cambio, "aviso">) => !!deEstado(c)?.[2] || !!c.aviso;

export const loReporto = (c: Pick<Cambio, "origen" | "creadoNombre">) => `Lo reportó ${c.origen === "repartidor" ? "el repartidor" : c.origen === "cliente_link" ? "el cliente en su link" : c.creadoNombre ?? "Ventas"}`;

/** Lo que se abre dentro del caso; lo demás se hace en otra pantalla. */
export type PasoCambio = "recibir" | "devolver" | "resolver" | "definir" | "guia" | "consultar" | "retorno";
export type PermisoPaso = "admin" | "recibir" | "crear" | "dinero";
export interface SiguientePaso { texto: string; quien: PermisoPaso; href?: string; paso?: PasoCambio }
const enPedidos = (tab: string, c: Pick<Cambio, "vinculado">) => `/operaciones/pedidos?tab=${tab}&q=${encodeURIComponent(c.vinculado ?? "")}`;
/** §10: el único botón que hace avanzar el caso; null si ya no falta nada o hay que esperar. */
export function siguientePaso(c: Pick<Cambio, "estadoTexto" | "vinculado" | "vinculadoEstado" | "puedeCerrarSinCambio" | "revision" | "recibiendo" | "etapa">): SiguientePaso | null {
  if (c.recibiendo) return null;
  switch (c.estadoTexto) {
    case "Por definir": return { texto: "Definir solución", quien: "crear", paso: "definir" };
    case "Esperando que el cliente lo envíe": return { texto: "Agregar datos de la guía", quien: "crear", paso: "guia" };
    case "Shalom no encuentra la guía": return { texto: "Corregir datos de la guía", quien: "crear", paso: "guia" };
    case "Por consultar en Shalom":
    case "En camino a tu agencia": return { texto: "Consultar Shalom", quien: "crear", paso: "consultar" };
    case "Por recoger en Shalom": return { texto: "Recoger y recibir", quien: "recibir", paso: "recibir" };
    case "Por pedir retorno en Shalom": return { texto: "Ya pedí el retorno", quien: "recibir", paso: "retorno" };
    case "Falta registrar en Shalom": return { texto: "Registrar en Shalom", quien: "recibir", href: enPedidos("camino", c) };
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
    default: return c.etapa === "espera" || c.etapa === "agencia" ? { texto: "Completar datos de la guía", quien: "crear", paso: "guia" } : null;
  }
}
/** Pedidos con «Generar guía» ya abierta para el pedido que lleva el cambio. */
export const despacharCambio = (c: Pick<Cambio, "vinculado" | "vinculadoId">) => `${enPedidos("preparados", c)}&guia=${encodeURIComponent(c.vinculadoId ?? "")}`;

/* ---------- Devoluciones por llegar (§7) ---------- */

export const ETAPAS: Record<EtapaDevolucion, { texto: string; boton: string }> = {
  espera: { texto: "El cliente aún no lo envía", boton: "Recordar al cliente" },
  transito: { texto: "En camino a tu agencia", boton: "Reclamar a Shalom" },
  agencia: { texto: "Llegó a tu agencia, por recoger", boton: "Avisar para recoger" },
  puerta: { texto: "El repartidor debe recogerlo", boton: "Avisar al repartidor" },
  repartidor: { texto: "Lo tiene el repartidor", boton: "Avisar al repartidor" },
  diferencia: { texto: "Con diferencia", boton: "Copiar detalle" },
  retorno: { texto: "Falta pedir el retorno a Shalom", boton: "Avisar para pedirlo" },
};
export const diasTexto = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;
export const listaRecoge = (c: Pick<Cambio, "recoge">) => listar(c.recoge ?? []);
/** Lo que se copia para avisarle a quien tiene el producto. */
export function mensajeAviso(d: Pick<Devolucion, "etapa" | "orderNumber" | "codigo" | "cliente" | "recoge" | "devNota" | "dias"> & { devolucion?: Pick<DatosDevolucion, "agencia"> & { guia: string | null } | null }): string {
  const productos = listaRecoge(d);
  const agencia = agenciaParaCliente(d.devolucion?.agencia);
  const guia = d.devolucion?.guia ? `la guía ${d.devolucion.guia}` : `el paquete del cambio ${d.codigo}`;
  if (d.etapa === "espera") return `Hola${primerNombre(d.cliente)}, para tu cambio del pedido ${d.orderNumber} todavía nos falta que envíes ${productos} por Shalom a la agencia ${agencia}. Cuando lo dejes, mándanos el número de guía, el código y la clave.`;
  if (d.etapa === "transito") return `Consulta a Shalom por ${guia}: debía llegar a ${agencia} y no llega. Lleva ${diasTexto(d.dias)}.`;
  if (d.etapa === "agencia") return `Hay que recoger ${guia} en ${agencia}. Lleva ${diasTexto(d.dias)} en agencia.`;
  if (d.etapa === "puerta") return `${d.orderNumber}: falta recoger ${productos}${d.cliente ? ` de ${d.cliente}` : ""}.`;
  if (d.etapa === "diferencia") return `Revisar ${d.codigo}: ${d.devNota || `la recepción de ${productos} quedó con diferencia`}.`;
  if (d.etapa === "repartidor") return `Tienes pendiente entregar en almacén: ${productos}, del cambio ${d.codigo}.`;
  return `Hay que pedir a Shalom el retorno de ${guia} al cliente. No pasó la revisión y sigue en ${agencia}.`;
}

export const DEVOLUCIONES = "/operaciones/guias?tab=solicitudes&ver=devoluciones";
/** Lo que ya está en la agencia del negocio, esperando que alguien lo recoja. */
export const enTuAgencia = (items: Devolucion[] | undefined) => (items ?? []).filter((d) => d.etapa === "agencia");
export const llegaron = (n: number) => (n === 1 ? "1 devolución llegó a tu agencia" : `${n} devoluciones llegaron a tu agencia`);
export const guiaDe = (c: Pick<Cambio, "devolucion">) => [c.devolucion?.guia && `Guía ${c.devolucion.guia}`, c.devolucion?.codigo && `Código ${c.devolucion.codigo}`].filter(Boolean).join(" · ");
/** Lo que alguien tiene que mirar de lo que informa Shalom; vacío si todo va bien. */
export function alertaShalom(c: Pick<Cambio, "devolucion" | "etapa">): string {
  const d = c.devolucion;
  if (!d || !c.etapa || !["espera", "transito", "agencia"].includes(c.etapa)) return "";
  if (d.recogidaSinRecibir) return "Recogida en Shalom, falta recibir en almacén.";
  return d.otraOficina ? `Va a otra agencia: ${d.oficina}.` : "";
}
/** Los datos con los que el cliente llena la guía; el primer problema, o vacío. */
export function faltaDatos(d: DatosDevolucion): string {
  if (!d.agencia.trim()) return "Elige tu agencia Shalom.";
  if (!d.nombre.trim()) return "Escribe el nombre de quien recoge.";
  if (!/^[A-Za-z0-9]{8,15}$/.test(d.documento.trim())) return "El documento tiene de 8 a 15 letras o números.";
  return /^\+?[\d ]{6,19}$/.test(d.telefono.trim()) ? "" : "Escribe un teléfono válido.";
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
  medio: "whatsapp" | "llamada" | "link" | "";
  aFavor: "devolver" | "saldo" | "compensar" | "";
  compensa: LineaForm["nuevo"];
  reglaPrecio: ReglaPrecio;
  momentoPago: MomentoPago;
  /** Solo si el cliente manda lo suyo por Shalom. */
  devolucion?: DatosDevolucion;
}
export const lineaVacia = (libres: number): LineaForm => ({ quePaso: "", solucion: "", cantidad: libres, ubicacion: "", llego: null, nuevo: null });
export const FORM_VACIO: CambioForm = { lineas: {}, causa: "", motivo: "", costo: "", paga: "", nota: "", medio: "", aFavor: "", compensa: null, reglaPrecio: "respeta", momentoPago: "al_recibir" };

/** Un caso «Por definir» abre el formulario con lo que marcó el repartidor o lo que reportó el cliente. */
export const formDeFaltan = (caso: Pick<Cambio, "faltan" | "reporte"> | undefined): CambioForm => caso?.reporte ? {
  ...FORM_VACIO, causa: caso.reporte.quePaso === "quiere_cambiar" ? "cliente" : "negocio",
  lineas: { [caso.reporte.itemId]: { ...lineaVacia(1), quePaso: caso.reporte.quePaso } },
} : !caso?.faltan?.length ? FORM_VACIO : {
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

/** Lo que quedaba a favor antes de compensar con otro producto. */
export const quedaAFavor = (d: Pick<CalculoCambio, "aFavor" | "compensado">) => Math.round((d.aFavor + (d.compensado ?? 0)) * 100) / 100;
/** §8: compensar es sumar un producto a un envío que ya sale. */
export const puedeCompensar = (f: CambioForm, items: ItemPedidoCambio[]) => movimientos(f, items).entrega.length > 0;
/** Cuánto cubre el producto que compensa y qué pasa con la diferencia. */
export function textoCompensa(d: Pick<CalculoCambio, "aFavor" | "compensado">, precio: number): string {
  const cubre = d.compensado ?? 0;
  const resto = Math.round((precio - cubre) * 100) / 100;
  return `Cubre ${soles(cubre)} de saldo.${resto > 0 ? ` Los ${soles(resto)} restantes los asume el negocio.` : d.aFavor > 0 ? ` Quedan ${soles(d.aFavor)} para su próxima compra.` : ""}`;
}

export const recortar = (d: DatosDevolucion): DatosDevolucion => ({ agencia: d.agencia.trim(), nombre: d.nombre.trim(), documento: d.documento.trim(), telefono: d.telefono.trim() });
/** Por Shalom lo que faltó sale enseguida y lo que se cambia espera la devolución: van en casos aparte. */
export const mezclaShalom = (f: CambioForm, items: ItemPedidoCambio[]) => {
  const m = marcadas(f, items);
  return m.some(({ l }) => l.solucion === "enviar") && m.some(({ l }) => conRecojo(l.solucion as Solucion));
};
/** Lo que se manda a ms-ventas; `costo` ya leído. Lo que no corresponde al caso no se manda. */
export function armarCambio(f: CambioForm, items: ItemPedidoCambio[], costo: number | undefined | null, dinero: Pick<CalculoCambio, "aFavor" | "cobrar" | "compensado">): BorradorCambio {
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
    ...(quedaAFavor(dinero) > 0 && f.aFavor ? f.aFavor !== "compensar" ? { aFavor: f.aFavor } : f.compensa ? { aFavor: f.aFavor, varianteCompensaId: f.compensa.variantId } : {} : {}),
    ...(nuevoCuestaMas(f, items) ? { reglaPrecio: f.reglaPrecio } : {}),
    ...(dinero.cobrar > 0 ? { momentoPago: f.momentoPago } : {}),
    ...(f.devolucion && marcadas(f, items).some(({ l }) => conRecojo(l.solucion as Solucion)) ? { devolucion: recortar(f.devolucion) } : {}),
  };
}

/** Lo primero que falta para poder guardar; vacío si está completo. */
export function faltaCambio(f: CambioForm, items: ItemPedidoCambio[], costo: number | undefined | null, calculo: Pick<CalculoCambio, "aFavor" | "compensado"> | undefined): string {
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
  if (f.devolucion && m.some(({ l }) => conRecojo(l.solucion as Solucion)) && faltaDatos(f.devolucion)) return faltaDatos(f.devolucion);
  if (!calculo) return "Calculando...";
  if (quedaAFavor(calculo) > 0 && !f.aFavor) return "Elige qué se hace con el dinero a favor del cliente.";
  if (quedaAFavor(calculo) > 0 && f.aFavor === "compensar" && !f.compensa) return "Elige el producto para compensar.";
  return "";
}

/* ---------- Mensaje al cliente ---------- */

const primerNombre = (cliente: string | null) => { const n = cliente?.trim().split(/\s+/)[0]; return n ? ` ${n}` : ""; };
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
  /** El cliente manda lo suyo por Shalom a estos datos. */
  devolucion?: DatosDevolucion | null;
  /** Se rechazó en la agencia: quién paga el retorno. */
  retornoPaga?: ParteCambio | null;
  /** Se le pide que acepte en su link. */
  faltaAceptar?: boolean;
  link?: string | null;
}
export function mensajeCliente(d: DatosMensaje): string {
  const partes = [`Hola${primerNombre(d.cliente)}, sobre tu pedido ${d.orderNumber}:`];
  if (d.sinCambio || d.retornoPaga) partes.push("el producto no pasó la revisión, por eso no se hizo el cambio y te quedas con el que tienes.");
  if (d.retornoPaga) partes.push(`Pedimos a Shalom que te lo retorne. El retorno lo paga ${d.retornoPaga === "cliente" ? "el cliente" : "la tienda"}, como acordamos.`);
  if (partes.length > 1) return partes.join(" ");
  const porShalom = d.recoge.length > 0 ? d.devolucion : null;
  const clientePaga = d.pagaEnvio === "cliente";
  if (porShalom) partes.push(
    `Envíanos ${listar(d.recoge)} por Shalom ${clientePaga ? "con el envío pagado" : "con el envío por pagar"}, a estos datos: agencia ${agenciaParaCliente(porShalom.agencia)}, a nombre de ${porShalom.nombre}, ${porShalom.documento.length === 11 ? "RUC" : "DNI"} ${porShalom.documento}, teléfono ${porShalom.telefono}.`,
    "Debe estar tal como lo recibiste, sin uso, con etiqueta y empaque; si no, no hay cambio ni devolución.",
    "Cuando lo dejes en la agencia, envíanos la foto de la guía, el número de guía, el código y la clave de recojo.",
    d.entrega.length ? `Cuando lo recojamos y revisemos, sale tu cambio: ${listar(d.entrega)}.` : "Cuando lo recojamos y revisemos, terminamos tu devolución.",
  );
  else if (d.entrega.length) partes.push(`Te enviaremos ${listar(d.entrega)}.`);
  if (d.recoge.length && !porShalom)
    partes.push(`El repartidor recogerá ${listar(d.recoge)}. Debe estar tal como lo recibiste, sin uso, con etiqueta y empaque. Si no pasa la revisión, no hay cambio ni devolución.`);
  if (d.entrega.length || d.recoge.length) {
    partes.push(
      porShalom && clientePaga ? "El envío de ida y vuelta va por tu cuenta, como acordamos."
      : !clientePaga || !d.costoEnvio ? "El envío lo asumimos nosotros."
      : d.enAgencia ? "El envío va por tu cuenta, como acordamos."
      : `El envío de ${soles(d.costoEnvio)} va por tu cuenta, como acordamos.`,
    );
  } else partes.push("Actualizamos tu pedido con lo que te quedaste.");
  if (d.cobrar > 0) partes.push(`Total a pagar: ${soles(d.cobrar)}.`);
  if (d.aFavor > 0) partes.push(d.destinoAFavor === "saldo" ? `Te quedan ${soles(d.aFavor)} de saldo para tu próxima compra.` : `Te devolveremos ${soles(d.aFavor)}.`);
  if (d.faltaAceptar) partes.push(`Para continuar, revisa las condiciones y acepta en tu link${d.link ? `: ${d.link}` : " de rastreo."}`);
  return partes.join(" ");
}
export const seEntrega = (c: Pick<Cambio, "lineas" | "entrega">) =>
  c.entrega ?? c.lineas.filter((l) => l.solucion === "enviar").map((l) => `${l.cantidad} × ${l.nombre}`);
/** Lo que entregó o debe entregar el cliente. */
export const productoQueVuelve = (l: Cambio["lineas"][number]) => (l.quePaso === "llego_otro" && l.llego ? l.llego : l.nombre);

/** Por qué precio se acordó el cambio por otro producto; vacío si no hubo diferencia. */
export function precioAcordado(c: Pick<Cambio, "lineas" | "reglaPrecio" | "compensa">): string {
  if (c.compensa) return `Compensado con ${c.compensa}`;
  if (c.lineas.some((l) => (l.diferencia ?? 0) < 0)) return "Diferencia a favor del cliente";
  return c.reglaPrecio === "cobra_diferencia" ? "Se cobra la diferencia" : c.reglaPrecio === "respeta" ? "Se respeta lo que pagó" : "";
}
/** Qué entra y qué sale del almacén por este caso. */
export function movimientosStock(c: Pick<Cambio, "lineas" | "codigo" | "compensa">): string[] {
  const lineas = c.lineas.flatMap((l) => {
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
  return c.compensa ? [...lineas, `−1 ${c.compensa}: sale con ${c.codigo}`] : lineas;
}
