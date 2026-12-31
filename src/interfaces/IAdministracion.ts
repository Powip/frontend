/**
 * Contrato de `GET {ms-ventas}/administracion/*` (FEAT-34 Fase 2). Copia de
 * `ms-ventas/src/administracion/administracion.types.ts`: /administracion deja de bajar pedidos crudos y recibe los
 * agregados ya calculados en el servidor.
 *
 * Montos en number con 2 decimales. Días `YYYY-MM-DD` en hora Lima. La venta se fecha el día de su ENTREGA (D1).
 */

export const ZONA_ADMINISTRACION = "America/Lima";

/** Estados de un pedido que está en la calle (C7): con guía, en envío o despachado. */
export const ESTADOS_EN_TRANSITO = ["ASIGNADO_A_GUIA", "EN_ENVIO", "DESPACHADO"] as const;
export type EstadoEnTransito = (typeof ESTADOS_EN_TRANSITO)[number];

export interface MontoYPedidos {
  pedidos: number;
  monto: number;
}

/** Lo que se suma de un grupo de ventas (pedidos ENTREGADO, no LEAD, por fecha de entrega). */
export interface Agregado {
  pedidos: number;
  /** Σ `grandTotal`. */
  monto: number;
  /** Σ `quantity` de las líneas que no son SERVICE. */
  unidades: number;
  /** Costo de producto de las ventas que lo tienen (las «sin costo» no suman). */
  costo: number;
  /** Σ `channel_fee`. */
  comisiones: number;
  /**
   * Flete (D9; FEAT-39 T4b: real ?? estimado + operador + extra + retorno): `monto` de los pedidos con flete conocido y
   * cuántos son. `estimado`: la parte de `monto` todavía sin liquidar (ms-ventas sin T4b no lo manda).
   */
  flete: {
    monto: number;
    pedidos: number;
    estimado?: number;
    /** FEAT-43 T2: tarifa del courier que deja en la agencia (parte de `monto`). */
    operador?: number;
    /** FEAT-43 T2: lo que pagó el cliente en la agencia; no entra en `monto`. */
    cliente?: { monto: number; pedidos: number };
  };
  sinCosto: MontoYPedidos;
  costoDudoso: MontoYPedidos;
}

export interface AgregadoDia extends Agregado {
  dia: string;
}

export interface AgregadoCanal extends Agregado {
  /** `salesChannel` tal como está guardado (sin espacios en los bordes); null si viene vacío. */
  canal: string | null;
}

export interface DiaCanal {
  dia: string;
  canal: string | null;
  pedidos: number;
  monto: number;
  unidades: number;
}

export interface ProductoVendido {
  /** SKU; sin SKU, el id de la variante; sin variante, el nombre; si no, «sin-sku» (la clave de Margen x Producto). */
  clave: string;
  sku: string;
  variantId: string | null;
  producto: string;
  /** Valores de `attributes` de la línea unidos con « · » (lo que el front muestra como variante). */
  variante: string;
  unidades: number;
  /** Σ `subtotal` de las líneas. */
  ventas: number;
  unidadesConCosto: number;
  ventasConCosto: number;
  /** Σ `unit_cost × quantity` de las líneas con costo. */
  costo: number;
  /** Líneas con costo ≥ precio de lista (costo dudoso). */
  lineasDudosas: number;
}

/**
 * Pedidos venta (no LEAD) CREADOS en el periodo (día de Lima) que todavía no se entregaron ni se anularon, y lo que ya
 * se cobró de ellos (pagos PAID, sin los INCOMPLETE): plata que entró y todavía no es venta (Resumen › Adelantos).
 */
export interface EnCursoPeriodo {
  pedidos: number;
  /** Σ `grandTotal` de esos pedidos: lo vendido en el periodo que todavía no se entregó (FEAT-34 Fase 3). */
  monto: number;
  adelantos: MontoYPedidos;
}

export interface ResultadosAdministracion {
  desde: string;
  hasta: string;
  zonaHoraria: typeof ZONA_ADMINISTRACION;
  fecha: "entrega";
  totales: Agregado;
  porDia: AgregadoDia[];
  porCanal: AgregadoCanal[];
  porDiaCanal: DiaCanal[];
  porProducto: ProductoVendido[];
  calidad: {
    /** Ventas sin entrada a ENTREGADO en el historial: se fecharon por su creación. */
    entregasSinHistorial: number;
  };
  enCurso: EnCursoPeriodo;
  /** FEAT-48: pagos que quedaron en el negocio de pedidos que nadie recogió. No es venta. */
  noRecogidos?: { pedidos: number; monto: number };
}

export interface SaldoEnTransito {
  pedidos: number;
  saldo: number;
}

export interface CourierEnTransito extends SaldoEnTransito {
  /** `courier` del pedido tal como está guardado (sin espacios en los bordes); null si no tiene. */
  courier: string | null;
  /** Pedidos de ese courier que todavía deben algo. */
  conSaldo: number;
}

export interface EnTransitoAdministracion {
  hoy: string;
  desde: string;
  pedidos: number;
  saldo: number;
  porEstado: Record<EstadoEnTransito, SaldoEnTransito>;
  porCourier: CourierEnTransito[];
  antiguos: { dias: number; pedidos: number; saldo: number };
}

// ── FEAT-34 Fase 3: datos que antes vivían en el navegador y compras de inventario ──
// Copia de `ms-ventas/src/administracion/administracion-datos.types.ts`.

export interface MetasAdministracion {
  anio: number;
  ventasAnual: number | null;
  profitAnual: number | null;
  /** En % (20 = 20 %). */
  margenObjetivoPct: number | null;
}

export interface ObjetivosAdministracion {
  /** Ventas por día por clave de canal (`claveCanal`), o `todos`. */
  objetivos: Record<string, number>;
}

export const TIPOS_CAPITAL_SERVIDOR = ["capital_propio", "aumento_capital", "prestamo", "utilidad_reinvertida"] as const;
export type TipoCapitalServidor = (typeof TIPOS_CAPITAL_SERVIDOR)[number];

export interface CapitalNuevo {
  tipo: TipoCapitalServidor;
  descripcion?: string;
  monto: number;
  tienda?: string | null;
  /** Tasa efectiva anual en %. Solo préstamo. */
  teaPct?: number | null;
  plazoCuotas?: number | null;
  cuotaMensual?: number | null;
  /** Día `YYYY-MM-DD` del desembolso. */
  fechaInicio?: string | null;
  cuotasPagadas?: number;
}

export interface CapitalServidor extends Required<CapitalNuevo> {
  id: string;
  descripcion: string;
  creadoEn: string;
}

export type LadoCuenta = "cobrar" | "pagar";

export interface CuentaNueva {
  lado: LadoCuenta;
  concepto: string;
  descripcion?: string;
  monto: number;
  /** Día `YYYY-MM-DD` de vencimiento, o null. */
  vence?: string | null;
  /** Día en que se cobró o pagó; null = pendiente. */
  saldadaEn?: string | null;
}

export interface CuentaServidor extends Required<CuentaNueva> {
  id: string;
  creadoEn: string;
}

export type EstadoCompra = "PEDIDA" | "RECIBIDA_PARCIAL" | "RECIBIDA";

export interface CompraPorPagar {
  id: string;
  numero: string;
  proveedor: string | null;
  estado: EstadoCompra;
  monto: number;
  vence: string | null;
}

/** `GET /administracion/compras`: compras de inventario (ms-logistics), no las cargadas a mano en Gastos. */
export interface ComprasAdministracion {
  desde: string;
  hasta: string;
  zonaHoraria: typeof ZONA_ADMINISTRACION;
  /** Pagadas en el periodo (día del pago; sin él, la fecha de compra). Monto = total + gastos de la compra. */
  pagadas: { compras: number; monto: number; porMes: Array<{ mes: string; compras: number; monto: number }> };
  /** Pendientes de pago, hoy (no dependen del periodo). */
  porPagar: { compras: number; monto: number; lista: CompraPorPagar[] };
}

export type TipoImportacion = "metas" | "objetivos" | "capital" | "cuentas";

export interface ImportacionLocal {
  metas?: MetasAdministracion[];
  objetivos?: Array<{ canal: string; ventasDia: number }>;
  capital?: CapitalNuevo[];
  cuentas?: CuentaNueva[];
}

export interface ResumenImportacion {
  importado: Record<TipoImportacion, number>;
  /** Lo que no se subió porque el servidor ya tenía datos de ese tipo (o de ese año de metas). */
  omitido: TipoImportacion[];
}

// ---- FEAT-39 T4d: Envíos (GET /administracion/envios y /envios/pedidos) ----------------------------------------

export type TarjetaEnvios = "rechazados" | "gratis" | "mas" | "menos" | "agencia" | "sin_costo" | "estimados";
export type DimensionEnvios = "canal" | "courier" | "zona" | "region";
export type RegionEnvios = "LIMA_CALLAO" | "PROVINCIA" | "SIN_DESTINO";

export interface MontoPedidosEnvios {
  monto: number;
  pedidos: number;
}

/** Montos de los pedidos con costo conocido; los que no lo tienen van en `sinCosto`. */
export interface TotalesEnvios {
  pedidos: number;
  entregados: number;
  /** Cobrado al cliente (rechazado = 0). */
  cobrado: number;
  /** Lo que cuesta el courier (real o estimado + operador + extra + retorno). */
  pagado: number;
  resultado: number;
  conGratis: number;
  sinCosto: number;
}

export interface ResumenEnvios extends TotalesEnvios {
  sinCostoCobrado: number;
  estimado: MontoPedidosEnvios;
  /** Negativo: lo que pone el negocio. */
  gratis: MontoPedidosEnvios;
  cobrasteMas: MontoPedidosEnvios;
  /** Negativo. */
  cobrasteMenos: MontoPedidosEnvios;
  /** Negativo: ida + retorno sin cobro. */
  rechazados: MontoPedidosEnvios;
  /** FEAT-43 T2: el cliente le pagó el flete al courier en la agencia; `fleteCliente` es informativo. */
  clienteEnAgencia?: MontoPedidosEnvios & { fleteCliente: number };
}

export interface GrupoEnvios extends TotalesEnvios {
  clave: string;
  etiqueta: string;
  tiendaId: string | null;
  canalId: string | null;
  cobroPromedio: number | null;
  costoPromedio: number | null;
  porPedido: number | null;
}

export interface FilaTicketEnvios {
  zona: RegionEnvios | "TOTAL";
  etiqueta: string;
  pedidos: number;
  entregados: number;
  cobrasPromedio: number | null;
  pagasPromedio: number | null;
  teDejaPorPedido: number | null;
  /** 0..100 */
  porcentajeGratis: number | null;
  gratisAsumido: number;
}

export interface EnviosAdministracion {
  desde: string;
  hasta: string;
  tiendaId: string | null;
  resumen: ResumenEnvios;
  grupos: Record<"canal" | "courier" | "zona", GrupoEnvios[]>;
  ticket: FilaTicketEnvios[];
}

export interface PedidoEnvios {
  id: string;
  numero: string;
  cliente: string | null;
  dia: string;
  canal: string;
  regla: string | null;
  courier: string;
  destino: string | null;
  cobrado: number;
  pagado: number | null;
  estimado: boolean;
  fuente: string | null;
  resultado: number | null;
  rechazado: boolean;
  gratis: boolean;
  /** FEAT-43 T2: el cliente paga el flete en la agencia; `pagoCliente` null = no se conoce. */
  enAgencia?: boolean;
  pagoCliente?: number | null;
}

export interface PedidosEnvios {
  pagina: number;
  porPagina: number;
  total: number;
  pedidos: PedidoEnvios[];
}

export interface FiltroPedidosEnvios {
  storeId?: string;
  tarjeta?: TarjetaEnvios;
  agrupar?: DimensionEnvios;
  clave?: string;
  pagina?: number;
  porPagina?: number;
}
