/* -----------------------------------------
   Cierre del Día — CC v2
   Cierre financiero/operativo diario del call center:
   embudo de pedidos, ingreso/costo, gasto publicitario (CPV)
   por plataforma y upsells. Se completa manualmente (modal
   de regularización) hasta que exista un endpoint dedicado
   en ms-ventas que lo calcule a partir de los pedidos reales.
----------------------------------------- */

export interface CierreDiaFunnel {
  porConfirmar: number;
  contactado: number;
  noContesta: number;
  confirmado: number;
  despachado: number;
  entregado: number;
  anulado: number;
}

export interface CierreDiaRecord extends CierreDiaFunnel {
  storeId: string;
  date: string; // YYYY-MM-DD
  /**
   * Pedidos CREADOS ese día (cohorte por created_at, no por estado) —
   * confirmable a mano para ajustar por duplicados u otros casos que el
   * conteo automático no puede distinguir. Ver `pedidosIngresados` en
   * `CierreDiaDayTotals` (cierreDiaProductosService.ts) para el valor
   * autocompletado de referencia.
   */
  pedidosIngresados: number;
  ingreso: number;
  costo: number;
  publiMeta: number;
  publiTiktok: number;
  publiGoogle: number;
  upsells: number;
  savedAt: number; // epoch ms
  updatedAt: number; // epoch ms
}

export interface CierreDiaFormInput extends CierreDiaFunnel {
  pedidosIngresados: number;
  ingreso: number;
  costo: number;
  publiMeta: number;
  publiTiktok: number;
  publiGoogle: number;
  upsells: number;
}

/** Lo vendido que no tiene costo conocido: el costo y el margen que se muestran no lo incluyen. */
export interface CierreDiaSinCosto {
  /** Productos (variantes) vendidos sin costo. */
  productos: number;
  /** Lo que se cobró por ellos. */
  ingreso: number;
}

/**
 * Fila de rendimiento por producto — se calcula en vivo a partir de los
 * pedidos reales del día (getPedidosCC + costo por variante + upsell-records),
 * no se guarda. Ver `cierreDiaProductosService.ts`.
 */
export interface CierreDiaProductoRow extends CierreDiaFunnel {
  productVariantId: string;
  nombre: string;
  sku: string;
  upsell: number;
  ingreso: number;
  /** Con IGV, igual que el ingreso. `null` = sin costo: no se calcula margen. */
  costo: number | null;
  margen: number | null;
  pctMargen: number | null;
  /** Solo en la fila TOTAL. */
  sinCosto?: CierreDiaSinCosto;
}

/** Métricas derivadas — se recalculan siempre a partir del record, nunca se guardan. */
export interface CierreDiaMetrics {
  total: number;
  publi: number;
  margenBruto: number;
  margenNeto: number;
  pctMargenBruto: number;
  pctMargenNeto: number;
  tasaConfirmacion: number; // (confirmado+despachado+entregado) / total
  tasaAnulacion: number; // anulado / total
  tasaEnGestion: number; // (porConfirmar+contactado+noContesta) / total
}
