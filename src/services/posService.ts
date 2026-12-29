import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";

// Punto de Venta: mostrador, cajas y reportes. El backend vive en ms-ventas (/pos) y decide el acceso.
const POS = `${GATEWAY.ventas}/pos`;

export type PosPlanId = "ARRANQUE" | "NEGOCIO" | "NEGOCIO_PLUS";
export type PosRubro = "GENERAL" | "GRIFO" | "FARMACIA" | "MINIMARKET" | "RESTAURANTE";
export type PosMetodo = "EFECTIVO" | "YAPE" | "PLIN" | "TARJETA" | "TRANSFERENCIA" | "VALE";
export type PosComprobante = "BOLETA" | "FACTURA" | "NOTA_VENTA";
export type PosItemTipo = "NORMAL" | "SERVICIO" | "REGALO" | "PESABLE" | "DESPACHO";

export interface PosPlan {
  nombre: string;
  precio: number;
  tope: number;
}

export interface PosConfig {
  companyId: string;
  addonActive: boolean;
  plan: PosPlanId;
  permitirStockCero: boolean;
  diasDevolucion: number;
  activadoEn: string | null;
}

export interface PosAcceso {
  userId: string;
  userName: string;
  esAdmin: boolean;
  config: PosConfig;
  precioAddon: number;
  planes: Record<PosPlanId, PosPlan>;
}

export interface PosPlanUso {
  activo: boolean;
  /** Precio mensual por cada punto de venta activo. */
  precioAddon: number;
  puntosVentaActivos: number;
  /** precioAddon × puntosVentaActivos. */
  cobroAddon: number;
  planes: Record<PosPlanId, PosPlan>;
  uso: PosPlan & { plan: PosPlanId; usados: number; excedente: number; costoExcedente: number };
}

export interface PosCajero {
  userId: string;
  userName?: string;
}

export interface PosPuntoVenta {
  id: string;
  nombre: string;
  rubro: PosRubro;
  storeId: string;
  storeName: string | null;
  inventoryId: string;
  inventoryName: string | null;
  direccion: string | null;
  serieBoleta: string;
  serieFactura: string;
  serieNota: string;
  activo: boolean;
  cajeros: PosCajero[];
  cajaAbierta?: { id: string; cajeroNombre: string } | null;
}

export type PosPuntoVentaInput = Pick<PosPuntoVenta, "nombre" | "storeId" | "inventoryId"> &
  Partial<
    Pick<
      PosPuntoVenta,
      | "rubro"
      | "storeName"
      | "inventoryName"
      | "direccion"
      | "serieBoleta"
      | "serieFactura"
      | "activo"
      | "cajeros"
    >
  >;

export type PosConteo = Record<string, number>;

export interface PosLectura {
  surtidorId: string;
  variantId: string;
  grado?: string;
  lectura: number;
}

export interface PosCaja {
  id: string;
  puntoVentaId: string;
  puntoVentaNombre?: string;
  cajeroId: string;
  cajeroNombre: string;
  estado: "ABIERTA" | "CERRADA";
  montoInicial: number;
  abiertaEn: string;
  cerradaEn: string | null;
  efectivoEsperado: number | null;
  efectivoContado: number | null;
  diferencia: number | null;
  observacion?: string | null;
  autorizadoPor?: string | null;
  ventas?: number;
  totalVentas?: number;
}

export interface PosResumenCaja {
  caja: PosCaja;
  ventas: number;
  anuladas: number;
  totalVentas: number;
  efectivoVentas: number;
  propinas: number;
  ventasCredito: number;
  descuentos: number;
  porMetodo: Array<{ metodo: PosMetodo; monto: number; n: number }>;
  ingresos: number;
  egresos: number;
  reembolsos: number;
  cambios: number;
  devoluciones: number;
  abonosEfectivo: number;
  abonosTotal: number;
  efectivoEsperado: number;
  lecturas: Array<{
    surtidorId: string;
    surtidor?: string;
    variantId: string;
    grado: string | null;
    lecturaInicial: number | null;
    lecturaFinal: number | null;
    despachado?: number;
  }>;
}

export interface PosMovimiento {
  id: string;
  tipo: "INGRESO" | "EGRESO";
  motivo: string;
  monto: number;
  nota: string | null;
  ventaId: string | null;
  userName: string;
  creadoEn: string;
  cajaId?: string;
  puntoVentaNombre?: string;
  cajeroNombre?: string;
  cajaEstado?: string;
}

export interface PosVentaItem {
  variantId?: string;
  sku: string;
  nombre: string;
  cantidad: number;
  precio: number;
  tipo?: PosItemTipo;
  unidad?: string;
  iscUnitario?: number;
  meta?: string;
  imageUrl?: string;
  surtidorId?: string;
  placa?: string;
  /** Producto con serie o IMEI: las unidades exactas que se venden. */
  unitIds?: string[];
}

export interface PosPago {
  metodo: PosMetodo;
  monto: number;
  valeCodigo?: string;
  aplicado?: number;
}

export interface PosClienteVenta {
  id?: string;
  nombre?: string;
  documento?: string;
  telefono?: string;
  email?: string;
}

export interface PosVentaInput {
  clientUuid: string;
  cajaId: string;
  comprobante: PosComprobante;
  ruc?: string;
  razonSocial?: string;
  cliente?: PosClienteVenta;
  items: PosVentaItem[];
  ahorroPacks?: number;
  packsAplicados?: string[];
  descuento?: number;
  pagos: PosPago[];
  credito?: { tipo: "TODO" | "ADELANTO"; venceEn: string };
  propina?: { monto: number; metodo: Exclude<PosMetodo, "VALE"> };
  receta?: { medico: string; cmp: string; receta: string };
  mesaId?: string;
  origen?: "VENTA" | "COTIZACION" | "MESA" | "OFFLINE";
  referencia?: string;
  vendidaEn?: string;
}

export interface PosVenta {
  id: string;
  cajaId: string;
  puntoVentaId: string;
  puntoVentaNombre?: string;
  orderId: string | null;
  orderNumber: string | null;
  numero: string;
  origen: string;
  comprobanteTipo: PosComprobante;
  comprobanteSerie: string;
  comprobanteNumero: number;
  /** NO_APLICA (nota de venta) | PENDIENTE | ACEPTADO | RECHAZADO. */
  sunatEstado: string;
  /** Número SUNAT real (lo pone ms-sunat al aceptar); null mientras no exista. */
  sunatSerie?: string | null;
  sunatCorrelativo?: string | null;
  sunatError?: string | null;
  sunatDocumentId?: string | null;
  cliente: (PosClienteVenta & { ruc?: string; razonSocial?: string }) | null;
  items: PosVentaItem[];
  pagos: PosPago[];
  subtotal: number;
  ahorroPacks: number;
  descuento: number;
  isc: number;
  gravada: number;
  igv: number;
  total: number;
  vuelto: number;
  propinaMonto: number;
  propinaMetodo: string | null;
  mesaNumero: number | null;
  esCredito: boolean;
  adelanto: number;
  diferenciaStock: boolean;
  estado: "EMITIDA" | "ANULADA" | "PROCESANDO";
  motivoAnulacion: string | null;
  autorizadoPor: string | null;
  vendedorId: string;
  vendedorNombre: string;
  creadaEn: string;
}

export interface PosSuspendida {
  id: string;
  etiqueta: string | null;
  carrito: Record<string, unknown>;
  userName: string;
  creadaEn: string;
}

export interface PosCxc {
  id: string;
  ventaId: string;
  numeroVenta: string;
  comprobante: string;
  clienteNombre: string;
  clienteDoc: string | null;
  clienteTel: string | null;
  total: number;
  saldo: number;
  venceEn: string;
  estado: string;
  vencida: boolean;
  creadaEn: string;
  puntoVentaNombre: string;
  abonos: Array<{ id: string; monto: number; metodo: string; userName: string; creadoEn: string }>;
}

export interface PosDevolucionItem {
  indice: number;
  variantId: string | null;
  sku: string;
  nombre: string;
  tipo: string;
  cantidad: number;
  precioNeto: number;
  devuelto: number;
  reingresa: boolean;
}

export interface PosDevolucionResultado {
  origen: "POS" | "PEDIDO";
  ventaId: string | null;
  orderId: string | null;
  numero: string;
  comprobante: string | null;
  cliente: string;
  /** Canal de compra (POS, WhatsApp, Web, Tienda física...). */
  canal?: string | null;
  fecha: string;
  total: number;
  dias: number;
  dentroDePolitica: boolean;
  items: PosDevolucionItem[];
}

export interface PosDevolucion {
  id: string;
  numero: string;
  notaCredito: string;
  tipo: "REEMBOLSO" | "CAMBIO";
  monto: number;
  vale: { id: string; codigo: string; monto: number } | null;
  items: Array<{
    variantId?: string | null;
    cantidad: number;
    reingresa?: boolean;
    nombre?: string;
  }>;
  referencia: string;
}

export interface PosVale {
  codigo: string;
  monto: number;
  saldo: number;
  clienteNombre: string | null;
  creadoEn: string;
}

export interface PosRecojo {
  id: string;
  numero: string;
  estado: string;
  total: number;
  creadoEn: string;
  cliente: string;
  telefono: string | null;
  tieneDocumento: boolean;
  saldoPendiente: number;
  items: Array<{ nombre: string; sku: string; cantidad: number; imageUrl: string | null }>;
}

export interface PosReporte {
  kpis: {
    ventas: number;
    anuladas: number;
    total: number;
    igv: number;
    descuentos: number;
    propinas: number;
    credito: number;
    sinStock: number;
    ticketPromedio: number;
    devoluciones: number;
    montoDevuelto: number;
  };
  porMetodo: Array<{ metodo: string; monto: number; n: number }>;
  porDia: Array<{ dia: string; ventas: number; total: number }>;
  porHora: Array<{ hora: number; ventas: number; total: number }>;
  porPuntoVenta: Array<{ id: string; nombre: string; ventas: number; total: number }>;
  porCajero: Array<{ id: string; nombre: string; ventas: number; total: number }>;
  porComprobante: Array<{ tipo: string; ventas: number; total: number }>;
  topProductos: Array<{ sku: string; nombre: string; cantidad: number; total: number }>;
}

export interface PosAuditoria {
  id: string;
  accion: string;
  detalle: string;
  userName: string | null;
  autorizadoPor: string | null;
  creadoEn: string;
  puntoVentaNombre: string | null;
}

export interface PosProductoConfig {
  variantId: string;
  esCombustible?: boolean;
  iscGalon?: number | null;
  capacidadTanque?: number | null;
  requiereReceta?: boolean;
  principioActivo?: string | null;
  pesable?: boolean;
  unidadMedida?: string | null;
  fechaVencimiento?: string | null;
  stockMinimo?: number | null;
  esInsumo?: boolean;
  receta?: Array<{ variantId: string; nombre: string; cantidad: number }> | null;
}

export interface PosSurtidor {
  id: string;
  puntoVentaId: string;
  nombre: string;
  grados: Array<{ variantId: string; nombre: string }>;
  activo: boolean;
}

export interface PosComanda {
  id: string;
  mesaId?: string;
  mesaNumero?: number;
  numero: string;
  items: Array<{ nombre: string; cantidad: number; nota?: string }>;
  estado: "ENVIADA" | "LISTA";
  userName?: string;
  creadaEn: string;
}

export interface PosMesa {
  id: string;
  numero: number;
  estado: "LIBRE" | "OCUPADA";
  comensales: number;
  carrito: unknown[];
  comandas: PosComanda[];
}

export interface PosRango {
  desde?: string;
  hasta?: string;
  puntoVentaId?: string;
  cajaId?: string;
  q?: string;
  mias?: "1";
  sunatEstado?: "PENDIENTE" | "ACEPTADO" | "RECHAZADO";
}

export type PosSunatEstado = "ACEPTADO" | "RECHAZADO" | "PENDIENTE";

export interface PosSunatResultado {
  sunatDocumentId?: string;
  serie?: string;
  correlativo?: string;
  estado: PosSunatEstado;
  error?: string;
}

const get = async <T>(ruta: string, params?: object) =>
  (await axiosAuth.get<T>(`${POS}${ruta}`, { params })).data;
const post = async <T>(ruta: string, body?: unknown) =>
  (await axiosAuth.post<T>(`${POS}${ruta}`, body)).data;
const patch = async <T>(ruta: string, body?: unknown) =>
  (await axiosAuth.patch<T>(`${POS}${ruta}`, body)).data;
const put = async <T>(ruta: string, body?: unknown) =>
  (await axiosAuth.put<T>(`${POS}${ruta}`, body)).data;
const del = async <T>(ruta: string) => (await axiosAuth.delete<T>(`${POS}${ruta}`)).data;

export const posApi = {
  acceso: () => get<PosAcceso>("/acceso"),
  activar: (plan: PosPlanId) => post<PosAcceso>("/activar", { plan }),
  guardarConfig: (
    body: Partial<Omit<PosConfig, "companyId" | "addonActive" | "activadoEn">>,
  ) => put<PosAcceso>("/config", body),
  plan: () => get<PosPlanUso>("/plan"),

  puntosVenta: () => get<PosPuntoVenta[]>("/puntos-venta"),
  crearPuntoVenta: (body: PosPuntoVentaInput) => post<PosPuntoVenta>("/puntos-venta", body),
  editarPuntoVenta: (id: string, body: PosPuntoVentaInput) =>
    put<PosPuntoVenta>(`/puntos-venta/${id}`, body),
  borrarPuntoVenta: (id: string) => del<unknown>(`/puntos-venta/${id}`),

  cajaActual: () =>
    get<{ caja: PosCaja | null; puntoVenta: PosPuntoVenta | null }>("/cajas/actual"),
  abrirCaja: (body: {
    puntoVentaId: string;
    montoInicial: number;
    conteo?: PosConteo;
    lecturas?: PosLectura[];
  }) => post<PosCaja>("/cajas/abrir", body),
  cajas: (rango?: PosRango) => get<PosCaja[]>("/cajas", rango),
  resumenCaja: (id: string) => get<PosResumenCaja>(`/cajas/${id}/resumen`),
  cerrarCaja: (
    id: string,
    body: {
      efectivoContado: number;
      conteo?: PosConteo;
      observacion?: string;
      lecturas?: PosLectura[];
    },
  ) => post<PosCaja>(`/cajas/${id}/cerrar`, body),
  movimientos: (cajaId: string) => get<PosMovimiento[]>(`/cajas/${cajaId}/movimientos`),
  crearMovimiento: (
    cajaId: string,
    body: { tipo: "INGRESO" | "EGRESO"; motivo: string; monto: number; nota?: string },
  ) => post<PosMovimiento[]>(`/cajas/${cajaId}/movimientos`, body),
  cajaChica: (rango?: PosRango) => get<PosMovimiento[]>("/caja-chica", rango),

  crearVenta: (body: PosVentaInput) => post<PosVenta>("/ventas", body),
  ventas: (rango?: PosRango) => get<PosVenta[]>("/ventas", rango),
  venta: (id: string) => get<PosVenta>(`/ventas/${id}`),
  /** Guarda en la venta el resultado de emitir su boleta/factura en SUNAT. */
  registrarSunat: (id: string, body: PosSunatResultado) =>
    patch<PosVenta>(`/ventas/${id}/sunat`, body),
  anularVenta: (id: string, body: { motivo: string }) =>
    post<PosVenta>(`/ventas/${id}/anular`, body),

  suspendidas: (puntoVentaId: string) => get<PosSuspendida[]>("/suspendidas", { puntoVentaId }),
  suspender: (body: {
    puntoVentaId: string;
    cajaId?: string;
    etiqueta?: string;
    carrito: object;
  }) => post<PosSuspendida[]>("/suspendidas", body),
  borrarSuspendida: (id: string) => del<unknown>(`/suspendidas/${id}`),

  cxc: (rango?: PosRango) => get<PosCxc[]>("/cxc", rango),
  abonar: (
    id: string,
    body: { monto: number; metodo: Exclude<PosMetodo, "VALE">; nota?: string; cajaId?: string },
  ) => post<PosCxc[]>(`/cxc/${id}/abonos`, body),

  buscarDevolucion: (q: string) =>
    get<{
      diasDevolucion: number;
      resultados: PosDevolucionResultado[];
    }>("/devoluciones/buscar", { q }),
  devoluciones: (rango?: PosRango) => get<Array<Record<string, unknown>>>("/devoluciones", rango),
  crearDevolucion: (body: {
    cajaId: string;
    ventaId?: string;
    orderId?: string;
    items: Array<{ indice: number; cantidad: number }>;
    tipo: "REEMBOLSO" | "CAMBIO";
    motivo: string;
  }) => post<PosDevolucion>("/devoluciones", body),
  marcarStockReingresado: (id: string) => post<unknown>(`/devoluciones/${id}/stock-reingresado`),
  vale: (codigo: string) => get<PosVale>(`/vales/${encodeURIComponent(codigo)}`),

  recojos: (puntoVentaId: string) => get<PosRecojo[]>("/recojos", { puntoVentaId }),
  entregarRecojo: (
    orderId: string,
    body: { cajaId: string; codigo: string; evidenciaTipo: "FOTO" | "FIRMA"; evidencia: string },
  ) =>
    post<{ ok: boolean; numero: string; saldoPendiente: number }>(
      `/recojos/${orderId}/entregar`,
      body,
    ),

  reporte: (rango?: PosRango) => get<PosReporte>("/reportes/resumen", rango),
  auditoria: (rango?: PosRango) => get<PosAuditoria[]>("/auditoria", rango),

  productoConfig: () => get<PosProductoConfig[]>("/producto-config"),
  guardarProductoConfig: (body: PosProductoConfig) =>
    put<PosProductoConfig[]>("/producto-config", body),
  surtidores: (puntoVentaId: string) => get<PosSurtidor[]>("/surtidores", { puntoVentaId }),
  crearSurtidor: (body: Omit<PosSurtidor, "id" | "activo"> & { activo?: boolean }) =>
    post<PosSurtidor[]>("/surtidores", body),
  editarSurtidor: (id: string, body: Omit<PosSurtidor, "id" | "activo"> & { activo?: boolean }) =>
    put<PosSurtidor[]>(`/surtidores/${id}`, body),
  borrarSurtidor: (id: string) => del<unknown>(`/surtidores/${id}`),
  mesas: (puntoVentaId: string) => get<PosMesa[]>("/mesas", { puntoVentaId }),
  guardarMesa: (
    id: string,
    body: { estado: "LIBRE" | "OCUPADA"; comensales: number; carrito: unknown[] },
  ) => put<unknown>(`/mesas/${id}`, body),
  enviarComanda: (mesaId: string, items: PosComanda["items"]) =>
    post<unknown>(`/mesas/${mesaId}/comanda`, { items }),
  comandas: (puntoVentaId: string) => get<PosComanda[]>("/comandas", { puntoVentaId }),
  comandaLista: (id: string) => post<unknown>(`/comandas/${id}/lista`),
  promosPuntosVenta: () =>
    get<Array<{ promoId: string; puntoVentaIds: string[] }>>("/promos/puntos-venta"),
  guardarPromoPuntosVenta: (promoId: string, puntoVentaIds: string[]) =>
    put<unknown>(`/promos/${promoId}/puntos-venta`, { puntoVentaIds }),
};
