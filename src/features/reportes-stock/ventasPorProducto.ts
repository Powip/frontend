import { type ProductoPartes, parseProducto } from "./parseProducto";

/** Forma mínima de un pedido/línea que usa el reporte (la lista de pedidos del panel trae más campos). */
export interface PedidoParaReporte {
  status?: string | null;
  items?: Array<{
    sku?: string | null;
    productName?: string | null;
    name?: string | null;
    attributes?: Record<string, unknown> | null;
    quantity?: number | string | null;
    subtotal?: number | string | null;
    isGift?: boolean | null;
  }> | null;
}

export interface LineaVendida extends ProductoPartes {
  sku: string;
  unidades: number;
  monto: number;
}

export interface FilaRanking {
  clave: string;
  unidades: number;
  monto: number;
  /** Porcentaje de las unidades contadas en este ranking (0–100). En «Largo de pierna» el total incluye la fila «sin largo». */
  porcentaje: number;
  /** Fila de lo que no trae el dato (ej. «Sin largo en el nombre»): va siempre al final. */
  sinDato?: boolean;
}

/** Líneas vendidas ya separadas en columnas. No cuenta pedidos anulados ni regalos. */
export function lineasVendidas(pedidos: PedidoParaReporte[]): LineaVendida[] {
  const lineas: LineaVendida[] = [];
  for (const pedido of pedidos) {
    if (pedido.status === "ANULADO") continue;
    for (const item of pedido.items ?? []) {
      if (item.isGift) continue;
      const nombre = item.productName || item.name || "";
      const unidades = Number(item.quantity ?? 1) || 0;
      if (!nombre || unidades <= 0) continue;
      lineas.push({
        sku: String(item.sku ?? ""),
        unidades,
        monto: Number(item.subtotal ?? 0) || 0,
        ...parseProducto(nombre, item.attributes, item.sku),
      });
    }
  }
  return lineas;
}

const redondear = (n: number) => Math.round(n * 100) / 100;
const redondear1 = (n: number) => Math.round(n * 10) / 10;

/** Suma por una clave y ordena de más a menos vendido (desempata por monto y nombre). Las líneas sin clave se omiten. */
export function ranking(
  lineas: LineaVendida[],
  clave: (linea: LineaVendida) => string,
  /** Si se da, las líneas sin clave se suman en una última fila con este texto y cuentan en el total del %. */
  etiquetaSinDato?: string,
): FilaRanking[] {
  const acumulado = new Map<string, { unidades: number; monto: number }>();
  const sin = { unidades: 0, monto: 0 };
  let total = 0;
  for (const linea of lineas) {
    const key = clave(linea);
    if (!key) {
      if (etiquetaSinDato) {
        sin.unidades += linea.unidades;
        sin.monto += linea.monto;
        total += linea.unidades;
      }
      continue;
    }
    const fila = acumulado.get(key) ?? { unidades: 0, monto: 0 };
    fila.unidades += linea.unidades;
    fila.monto += linea.monto;
    acumulado.set(key, fila);
    total += linea.unidades;
  }
  const filas: FilaRanking[] = [...acumulado.entries()]
    .map(([key, fila]) => ({
      clave: key,
      unidades: fila.unidades,
      monto: redondear(fila.monto),
      porcentaje: total > 0 ? redondear1((fila.unidades / total) * 100) : 0,
    }))
    .sort(
      (a, b) =>
        b.unidades - a.unidades || b.monto - a.monto || a.clave.localeCompare(b.clave, "es"),
    );
  // Sin ninguna línea con dato no hay ranking: queda el mensaje de «sin datos».
  if (etiquetaSinDato && sin.unidades > 0 && filas.length > 0) {
    filas.push({
      clave: etiquetaSinDato,
      unidades: sin.unidades,
      monto: redondear(sin.monto),
      porcentaje: total > 0 ? redondear1((sin.unidades / total) * 100) : 0,
      sinDato: true,
    });
  }
  return filas;
}

export const ETIQUETA_SIN_LARGO = "Sin largo en el nombre";
export const AYUDA_SIN_LARGO =
  "Para que cuente aquí, el nombre del producto debe llevar el largo, por ejemplo: FLARE LUCIA LP-A.";

export const rankingModelos = (lineas: LineaVendida[]) => ranking(lineas, (l) => l.modeloCompleto);
export const rankingLargos = (lineas: LineaVendida[]) =>
  ranking(lineas, (l) => (l.largo ? `LP-${l.largo}` : ""), ETIQUETA_SIN_LARGO);

/** Ventas por color de un modelo (para decidir qué reponer). */
export const rankingColoresDeModelo = (lineas: LineaVendida[], modeloCompleto: string) =>
  ranking(
    lineas.filter((l) => l.modeloCompleto === modeloCompleto),
    (l) => l.color,
  );

export interface FiltrosDetalle {
  raiz?: string;
  modelo?: string;
  largo?: string;
  color?: string;
  talla?: string;
}

export interface FilaDetalle extends ProductoPartes {
  unidades: number;
  monto: number;
}

/** Detalle por raíz | modelo | largo | color | talla, con filtros por columna. */
export function detalleVentas(lineas: LineaVendida[], filtros: FiltrosDetalle = {}): FilaDetalle[] {
  const filas = new Map<string, FilaDetalle>();
  for (const l of lineas) {
    if (filtros.raiz && l.raiz !== filtros.raiz) continue;
    if (filtros.modelo && l.modelo !== filtros.modelo) continue;
    if (filtros.largo && l.largo !== filtros.largo) continue;
    if (filtros.color && l.color !== filtros.color) continue;
    if (filtros.talla && l.talla !== filtros.talla) continue;
    const key = [l.raiz, l.modelo, l.largo, l.color, l.talla].join("|");
    const fila = filas.get(key) ?? {
      raiz: l.raiz,
      modelo: l.modelo,
      largo: l.largo,
      color: l.color,
      talla: l.talla,
      modeloCompleto: l.modeloCompleto,
      unidades: 0,
      monto: 0,
    };
    fila.unidades += l.unidades;
    fila.monto += l.monto;
    filas.set(key, fila);
  }
  return [...filas.values()]
    .map((f) => ({ ...f, monto: redondear(f.monto) }))
    .sort(
      (a, b) =>
        b.unidades - a.unidades ||
        b.monto - a.monto ||
        a.modeloCompleto.localeCompare(b.modeloCompleto, "es"),
    );
}

/** Valores distintos de una columna, para los filtros. */
export function valoresDe(lineas: LineaVendida[], columna: keyof FiltrosDetalle): string[] {
  return [...new Set(lineas.map((l) => l[columna]).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "es", { numeric: true }),
  );
}
