import type { Pack } from "@/interfaces/IPack";
import type { PosItemTipo, PosMetodo, PosPago, PosVentaItem } from "@/services/posService";

/**
 * Cálculos puros del Punto de Venta. Son los mismos de ms-ventas (src/pos/pos.calc.ts): el servidor recalcula
 * todo y manda; aquí solo se muestra al cajero lo que el servidor va a cobrar.
 */
export const IGV = 0.18;
export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const r3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;

export interface LineaCarrito {
  /** Clave de la línea en el carrito (variante, despacho o regalo). */
  id: string;
  variantId?: string;
  inventoryItemId?: string;
  productId?: string;
  sku: string;
  nombre: string;
  precio: number;
  qty: number;
  tipo: PosItemTipo;
  unidad?: string;
  iscUnitario?: number;
  meta?: string;
  imageUrl?: string;
  surtidorId?: string;
  placa?: string;
  /** Stock disponible en el almacén del punto de venta al agregarla. */
  stock?: number;
  /** Regalo: el pack que lo dio. */
  packId?: string;
  /** Producto con serie o IMEI: se vende eligiendo la unidad exacta (una por unidad). */
  trackingMode?: "SERIAL" | "IMEI";
  unitIds?: string[];
  /** Códigos de las unidades elegidas, solo para mostrarlos. */
  unitCodes?: string[];
}

/** Ahorro de un pack aplicado (línea «✓ Pack aplicado» del mockup). */
export interface AjustePack {
  packId: string;
  nombre: string;
  ahorro: number;
}

export interface Totales {
  subtotal: number;
  ahorro: number;
  descuento: number;
  isc: number;
  gravada: number;
  igv: number;
  total: number;
  unidades: number;
}

export function calcularTotales(
  lineas: LineaCarrito[],
  ajustes: AjustePack[],
  descuentoManual: number,
): Totales {
  const subtotal = r2(lineas.reduce((s, l) => s + (l.tipo === "REGALO" ? 0 : l.precio * l.qty), 0));
  const ahorro = r2(
    Math.min(
      Math.max(
        0,
        ajustes.reduce((s, a) => s + a.ahorro, 0),
      ),
      subtotal,
    ),
  );
  const descuento = r2(Math.min(Math.max(0, descuentoManual || 0), Math.max(0, subtotal - ahorro)));
  const total = r2(Math.max(0, subtotal - ahorro - descuento));
  const isc = r2(
    Math.min(
      total,
      lineas.reduce((s, l) => s + (l.tipo === "DESPACHO" ? (l.iscUnitario ?? 0) * l.qty : 0), 0),
    ),
  );
  const gravada = r2((total - isc) / (1 + IGV));
  return {
    subtotal,
    ahorro,
    descuento,
    isc,
    gravada,
    igv: r2(total - isc - gravada),
    total,
    unidades: lineas.reduce((s, l) => s + (l.tipo === "REGALO" ? 0 : l.qty), 0),
  };
}

export interface Cobro {
  pagado: number;
  falta: number;
  vuelto: number;
}

/** Primero lo que no es efectivo; solo el efectivo da vuelto. */
export function aplicarPagos(pagos: PosPago[], aCobrar: number): Cobro {
  let resto = r2(aCobrar);
  for (const p of pagos.filter((x) => x.metodo !== "EFECTIVO"))
    resto = r2(resto - Math.min(p.monto, resto));
  let vuelto = 0;
  for (const p of pagos.filter((x) => x.metodo === "EFECTIVO")) {
    const a = r2(Math.min(p.monto, resto));
    resto = r2(resto - a);
    vuelto = r2(vuelto + p.monto - a);
  }
  return { pagado: r2(aCobrar - resto), falta: resto, vuelto };
}

export type TipoCredito = "NO" | "TODO" | "ADELANTO";

/** ¿Se puede cobrar ya? Con crédito basta el cliente y la fecha; al contado hay que cubrir el total. */
export function estadoCobro(
  total: number,
  pagos: PosPago[],
  credito: TipoCredito,
  hayQrPendiente: boolean,
) {
  const cobro = aplicarPagos(pagos, total);
  if (total <= 0) return { ...cobro, listo: false, texto: "" };
  if (hayQrPendiente)
    return { ...cobro, listo: false, texto: "Confirma el pago por QR para continuar" };
  if (credito === "TODO") return { ...cobro, listo: true, texto: "Registrar venta al crédito" };
  if (credito === "ADELANTO") {
    const listo = cobro.pagado > 0 && cobro.falta > 0;
    return {
      ...cobro,
      listo,
      texto: listo
        ? `Adelanto ${soles(cobro.pagado)} · queda a crédito ${soles(cobro.falta)}`
        : "Registra el adelanto (menor al total)",
    };
  }
  if (cobro.falta > 0)
    return { ...cobro, listo: false, texto: `Falta cobrar ${soles(cobro.falta)}` };
  return {
    ...cobro,
    listo: true,
    texto: cobro.vuelto > 0 ? `Vuelto a entregar: ${soles(cobro.vuelto)}` : "Pago completo ✓",
  };
}

export const soles = (n: number | null | undefined) =>
  `S/ ${(Number(n) || 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const BILLETES = [200, 100, 50, 20, 10];
export const MONEDAS = [5, 2, 1, 0.5, 0.2, 0.1];

export const totalConteo = (conteo: Record<string, number>) =>
  r2(
    [...BILLETES, ...MONEDAS].reduce(
      (s, d) => s + d * Math.max(0, Math.trunc(Number(conteo[String(d)]) || 0)),
      0,
    ),
  );

export const lineaAItem = (l: LineaCarrito): PosVentaItem => ({
  ...(l.variantId ? { variantId: l.variantId } : {}),
  sku: l.sku,
  nombre: l.nombre,
  cantidad: l.qty,
  precio: l.tipo === "REGALO" ? 0 : l.precio,
  tipo: l.tipo,
  ...(l.unidad ? { unidad: l.unidad } : {}),
  ...(l.iscUnitario ? { iscUnitario: l.iscUnitario } : {}),
  ...(l.meta ? { meta: l.meta } : {}),
  ...(l.imageUrl ? { imageUrl: l.imageUrl } : {}),
  ...(l.surtidorId ? { surtidorId: l.surtidorId } : {}),
  ...(l.placa ? { placa: l.placa } : {}),
  ...(l.trackingMode && l.unitIds?.length ? { unitIds: l.unitIds } : {}),
});

/** «IMEI» o «serie», para los textos del carrito. */
export const nombreSerie = (l: Pick<LineaCarrito, "trackingMode">) =>
  l.trackingMode === "IMEI" ? "IMEI" : "serie";

/** Cuántas series le faltan a una línea con serie o IMEI (0 si está completa o no lleva). */
export const seriesFaltantes = (l: LineaCarrito) =>
  l.trackingMode ? Math.max(0, l.qty - (l.unitIds?.length ?? 0)) : 0;

/** Texto que bloquea el cobro si a alguna línea le faltan series; vacío si todo está completo. */
export function faltaSerie(lineas: LineaCarrito[]): string {
  const l = lineas.find((x) => seriesFaltantes(x) > 0);
  if (!l) return "";
  const n = seriesFaltantes(l);
  return `Elige ${n === 1 ? (l.trackingMode === "IMEI" ? "el IMEI" : "la serie") : `${n} ${l.trackingMode === "IMEI" ? "IMEI" : "series"}`} de ${l.nombre}: una por unidad.`;
}

/* ---------- Sugerencias para cerrar (packs, bundles y regalos de Powip en el canal Tienda física) ---------- */

export interface Sugerencia {
  packId: string;
  icono: "sumar" | "pack" | "bundle" | "regalo";
  titulo: string;
  detalle: string;
  accion?:
    | { tipo: "sumar"; productId?: string; productKey: string; faltan: number; texto: string }
    | { tipo: "aplicar"; ahorro: number; nombre: string; texto: string }
    | {
        tipo: "agregar";
        faltantes: Array<{
          variantId?: string;
          productId?: string;
          productKey: string;
          nombre: string;
        }>;
      }
    | {
        tipo: "regalo";
        regalos: Array<{ variantId: string; inventoryItemId: string; sku: string; nombre: string }>;
        texto: string;
      };
}

const CANAL_POS = "TIENDA_FISICA";
const mismoProducto = (
  l: LineaCarrito,
  ref: { productId?: string; productKey: string; variantId?: string },
) =>
  ref.variantId
    ? l.variantId === ref.variantId
    : ref.productId
      ? l.productId === ref.productId
      : l.nombre.toLocaleLowerCase("es").startsWith(ref.productKey.toLocaleLowerCase("es"));

/**
 * `puntosPorPromo`: puntos de venta donde aplica cada promo (vacío o sin fila = todos).
 * Una promo sin canales aplica en todos; con canales, solo si incluye Tienda física.
 */
export function sugerenciasDeCierre(
  packs: Pack[],
  lineas: LineaCarrito[],
  aplicados: string[],
  ctx: { storeId?: string; puntoVentaId?: string; puntosPorPromo?: Record<string, string[]> },
): Sugerencia[] {
  const normales = lineas.filter((l) => l.tipo !== "REGALO");
  const subtotal = normales.reduce((s, l) => s + l.precio * l.qty, 0);
  const unidades = normales.reduce((s, l) => s + l.qty, 0);
  const salida: Sugerencia[] = [];
  for (const p of packs) {
    if (!p?.active || aplicados.includes(p.id)) continue;
    if (p.channels?.length && !p.channels.includes(CANAL_POS)) continue;
    const puntos = ctx.puntosPorPromo?.[p.id];
    if (puntos?.length && ctx.puntoVentaId && !puntos.includes(ctx.puntoVentaId)) continue;
    if (p.type === "VOLUME") {
      if (!p.product || !(p.minQty > 0)) continue;
      if (ctx.storeId && p.storeIds?.length && !p.storeIds.includes(ctx.storeId)) continue;
      const suyas = normales.filter((l) => mismoProducto(l, p.product));
      const q = suyas.reduce((s, l) => s + l.qty, 0);
      if (q <= 0) continue;
      const precio = suyas[0].precio;
      const ahorro = r2(precio * p.minQty - p.packPrice);
      if (ahorro <= 0) continue;
      if (q < p.minQty) {
        const faltan = p.minQty - q;
        salida.push({
          packId: p.id,
          icono: "sumar",
          titulo: `Agrega ${faltan} más y arma el ${p.name}`,
          detalle: `Cierra en ${soles(p.packPrice)} total y el cliente ahorra ${soles(ahorro)}.`,
          accion: {
            tipo: "sumar",
            productId: p.product.productId,
            productKey: p.product.productKey,
            faltan,
            texto: `Sumar ${faltan} u.`,
          },
        });
      } else {
        salida.push({
          packId: p.id,
          icono: "pack",
          titulo: `Aplica el ${p.name}`,
          detalle: `Ya califica. Baja a ${soles(p.packPrice)} total y ahorra ${soles(ahorro)}.`,
          accion: { tipo: "aplicar", ahorro, nombre: p.name, texto: "Aplicar pack" },
        });
      }
    } else if (p.type === "BUNDLE") {
      if (!Array.isArray(p.items) || p.items.length < 2) continue;
      const presentes = p.items.filter((it) => normales.some((l) => mismoProducto(l, it)));
      if (!presentes.length) continue;
      const faltantes = p.items.filter((it) => !normales.some((l) => mismoProducto(l, it)));
      const ahorro = r2(
        p.items.reduce(
          (s, it) => s + (normales.find((l) => mismoProducto(l, it))?.precio ?? it.price),
          0,
        ) - p.packPrice,
      );
      if (ahorro <= 0) continue;
      if (faltantes.length) {
        salida.push({
          packId: p.id,
          icono: "bundle",
          titulo: `Ofrece el ${p.name}`,
          detalle: `Falta agregar: ${faltantes.map((f) => f.productName).join(", ")}. El combo cierra en ${soles(p.packPrice)} y ahorra ${soles(ahorro)}.`,
          accion: {
            tipo: "agregar",
            faltantes: faltantes.map((f) => ({
              variantId: f.variantId,
              productId: f.productId,
              productKey: f.productKey,
              nombre: f.productName,
            })),
          },
        });
      } else {
        salida.push({
          packId: p.id,
          icono: "bundle",
          titulo: `Aplica el ${p.name}`,
          detalle: `Tienes todos los productos. Cierra en ${soles(p.packPrice)} y ahorra ${soles(ahorro)}.`,
          accion: { tipo: "aplicar", ahorro, nombre: p.name, texto: "Aplicar bundle" },
        });
      }
    } else if (p.type === "GIFT") {
      if (!Array.isArray(p.gifts) || !p.gifts.length) continue;
      const nombres = p.gifts.map((g) => g.productName).join(" o ");
      const regalos = p.gifts.map((g) => ({
        variantId: g.variantId,
        inventoryItemId: g.inventoryItemId,
        sku: g.sku,
        nombre: g.productName,
      }));
      if (p.triggerBy === "amount" && p.minAmount) {
        const falta = r2(p.minAmount - subtotal);
        if (subtotal > 0 && falta > 0)
          salida.push({
            packId: p.id,
            icono: "regalo",
            titulo: `A ${soles(falta)} del regalo: ${nombres}`,
            detalle: `Sube el ticket a ${soles(p.minAmount)} y el cliente se lleva ${nombres} gratis.`,
          });
        else if (subtotal >= p.minAmount)
          salida.push({
            packId: p.id,
            icono: "regalo",
            titulo: "¡Ya califica para el regalo!",
            detalle: `${nombres} gratis por compra mayor a ${soles(p.minAmount)}.`,
            accion: { tipo: "regalo", regalos, texto: "Agregar regalo" },
          });
      } else if (p.triggerBy === "qty" && p.minQty) {
        const falta = p.minQty - unidades;
        if (unidades > 0 && falta > 0)
          salida.push({
            packId: p.id,
            icono: "regalo",
            titulo: `Agrega ${falta} unidad(es) y gana un regalo`,
            detalle: `Con ${p.minQty} unidades el cliente se lleva ${nombres} gratis.`,
          });
        else if (unidades >= p.minQty)
          salida.push({
            packId: p.id,
            icono: "regalo",
            titulo: "¡Ya califica para el regalo!",
            detalle: `${nombres} gratis por llevar ${p.minQty}+ unidades.`,
            accion: { tipo: "regalo", regalos, texto: "Agregar regalo" },
          });
      }
    }
  }
  return salida;
}

/* ---------- Rangos de fecha de los reportes (hora Lima) ---------- */

export type RangoTipo = "hoy" | "ayer" | "7d" | "mes" | "custom";
export const RANGOS: Array<{ id: RangoTipo; label: string }> = [
  { id: "hoy", label: "Hoy" },
  { id: "ayer", label: "Ayer" },
  { id: "7d", label: "Últimos 7 días" },
  { id: "mes", label: "Este mes" },
  { id: "custom", label: "Rango personalizado" },
];

const diaLima = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(d);

export function rangoFechas(
  tipo: RangoTipo,
  desde?: string,
  hasta?: string,
  ahora = new Date(),
): { desde?: string; hasta?: string } {
  const hoy = diaLima(ahora);
  const menos = (dias: number) => diaLima(new Date(ahora.getTime() - dias * 86_400_000));
  if (tipo === "hoy") return { desde: hoy, hasta: hoy };
  if (tipo === "ayer") return { desde: menos(1), hasta: menos(1) };
  if (tipo === "7d") return { desde: menos(6), hasta: hoy };
  if (tipo === "mes") return { desde: `${hoy.slice(0, 7)}-01`, hasta: hoy };
  return { ...(desde ? { desde } : {}), ...(hasta ? { hasta } : {}) };
}

/** Periodo de igual duración justo antes del rango, para comparar («vs periodo anterior»). */
export function rangoAnterior(r: { desde?: string; hasta?: string }) {
  if (!r.desde || !r.hasta) return null;
  const dia = 86_400_000;
  const ini = Date.parse(r.desde);
  const dias = Math.round((Date.parse(r.hasta) - ini) / dia) + 1;
  if (!(dias > 0)) return null;
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  return { desde: iso(ini - dias * dia), hasta: iso(ini - dia) };
}

/** Variación en % contra el periodo anterior; null si antes no hubo venta (no hay contra qué comparar). */
export const variacionPct = (actual: number, anterior: number) =>
  anterior > 0 ? r2(((actual - anterior) / anterior) * 100) : null;

export const METODOS: Array<{ id: PosMetodo; label: string }> = [
  { id: "EFECTIVO", label: "Efectivo" },
  { id: "YAPE", label: "Yape" },
  { id: "PLIN", label: "Plin" },
  { id: "TARJETA", label: "Tarjeta" },
  { id: "TRANSFERENCIA", label: "Transferencia" },
  { id: "VALE", label: "Vale de cambio" },
];
export const metodoLabel = (id: string) => METODOS.find((m) => m.id === id)?.label ?? id;
export const esQr = (m: PosMetodo) => m === "YAPE" || m === "PLIN";

export const COMPROBANTES = {
  BOLETA: "Boleta",
  FACTURA: "Factura",
  NOTA_VENTA: "Nota de Venta",
} as const;

export const fechaHora = (iso: string | null | undefined) =>
  iso
    ? new Intl.DateTimeFormat("es-PE", {
        timeZone: "America/Lima",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date(iso))
    : "—";
/** Fecha sola (AAAA-MM-DD) se muestra tal cual: pasarla a hora de Lima la atrasaría un día. */
export const soloFecha = (iso: string | null | undefined) =>
  iso
    ? new Intl.DateTimeFormat("es-PE", {
        timeZone: iso.length === 10 ? "UTC" : "America/Lima",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }).format(new Date(iso))
    : "—";
export const soloHora = (iso: string | null | undefined) =>
  iso
    ? new Intl.DateTimeFormat("es-PE", {
        timeZone: "America/Lima",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date(iso))
    : "—";
