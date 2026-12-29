import type { AxiosRequestConfig } from "axios";
import axiosAuth from "@/lib/axiosAuth";

/** Gestión COD v3 (FEAT-42): contrato de `cod/*` en ms-ventas. La empresa y el usuario salen del token. */
const COD = `${process.env.NEXT_PUBLIC_API_VENTAS}/cod`;

/** Sin límite, una pantalla puede quedar «cargando» para siempre si el servidor no contesta. */
const LEER_MS = 20_000;
const GUARDAR_MS = 45_000;
const SUBIR_MS = 120_000;

/** Que no haya respuesta no quiere decir que no se haya guardado. */
async function guardando<T>(pedido: Promise<T>): Promise<T> {
  try { return await pedido; } catch (error) {
    if ((error as { code?: string } | null)?.code !== "ECONNABORTED") throw error;
    throw Object.assign(new Error("Sin respuesta"), { response: { data: { message: "El servidor tardó demasiado en responder. Revisa si se guardó antes de repetirlo." } } });
  }
}
const http = {
  get: <T>(url: string, config?: AxiosRequestConfig) => axiosAuth.get<T>(url, { timeout: LEER_MS, ...config }),
  post: <T>(url: string, cuerpo?: unknown) => guardando(axiosAuth.post<T>(url, cuerpo, { timeout: cuerpo instanceof FormData ? SUBIR_MS : GUARDAR_MS })),
  put: <T>(url: string, cuerpo?: unknown, config?: AxiosRequestConfig) => guardando(axiosAuth.put<T>(url, cuerpo, { timeout: GUARDAR_MS, ...config })),
  patch: <T>(url: string, cuerpo?: unknown) => guardando(axiosAuth.patch<T>(url, cuerpo, { timeout: GUARDAR_MS })),
  delete: <T>(url: string, config?: AxiosRequestConfig) => guardando(axiosAuth.delete<T>(url, { timeout: GUARDAR_MS, ...config })),
};

export type TipoEstadoCod = "entrada" | "gestion" | "ganado" | "perdido";
export type TipoSeguimiento = "tarde" | "dia" | "pago";
export type VistaCod = "mios" | "libres" | "equipo" | "agenda";
export type OrdenCod = "prioridad" | "recientes" | "antiguos";

export interface EstadoCod {
  id: string;
  codigo: string | null;
  nombre: string;
  tipo: TipoEstadoCod;
  color: string;
  orden: number;
  cuentaIntento: boolean;
  pideFecha: boolean;
  esSistema: boolean;
}

export interface TiendaCod { id: string; nombre: string; color: string | null; integraciones: string[] }

export interface ContextoCod {
  habilitado: true;
  usuarioId: string;
  nombre: string | null;
  rol: "gestor" | "asesora";
  tiendas: TiendaCod[];
  estados: EstadoCod[];
}

export interface SeguimientoLead { id: string; tipo: TipoSeguimiento; venceAt: string; nota: string | null }

export interface LeadCod {
  id: string;
  numero: string;
  externo: string | null;
  canal: string | null;
  tiendaId: string;
  llegoAt: string;
  /** Cuándo entró a Powip (`llegoAt` es la fecha de la venta, que en Shopify puede ser anterior). */
  ingresoAt?: string;
  abierto: boolean;
  tipo: TipoEstadoCod;
  estado: { id: string; nombre: string; color: string } | null;
  cliente: { nombre: string; telefono: string | null; departamento: string | null };
  faltan: string[];
  recurrente: { id: string; numero: string; estado: string } | null;
  items: { nombre: string; cantidad: number; upsell: boolean }[];
  total: number;
  pagado: number;
  porValidar: number;
  intentos: number;
  maxIntentos: number;
  asesora: { id: string; nombre: string } | null;
  reasignaciones: number;
  /** Cuándo pasa a otra asesora si nadie lo gestiona; null si no corre el reloj. */
  reasignaAt: string | null;
  confirmadoPor: string | null;
  seguimiento: SeguimientoLead | null;
}

export interface PaginaLeads { items: LeadCod[]; total: number; pagina: number; paginas: number }

export interface AsesoraEquipo {
  id: string;
  nombre: string;
  conectada: boolean;
  recibeLeads: boolean;
  abiertos: number;
  vencidos: number;
  seguimientosVencidos: number;
  confirmadosHoy: number;
  efectividadHoy: number;
}

export interface ResumenCod {
  kpis: {
    porGestionar: number; sinAsignar: number; sinAsignarVencidos: number; vencidos: number; alertaVencidoH: number; agendaHoy: number; agendaVencidos: number;
    esperandoAdelanto: number; confirmadosHoy: number; gestionadosHoy: number; efectividadHoy: number; facturacionHoy: number; upsellHoy: number;
  };
  vistas: Partial<Record<VistaCod | "agendaVencidos", number>>;
  chips: { abiertos: number; confirmados: number; perdidos: number; estados: Record<string, number> };
  /** Leads abiertos de más de 30 días: no entran en la Bandeja salvo que se pidan. */
  anteriores: number;
  /** Leads abiertos con datos mal cargados. */
  correcciones: number;
  equipo: AsesoraEquipo[] | null;
  reparto: {
    modo: "auto" | "bandeja" | "manual"; reasignar: boolean; reasignarMin: number; reasignarDestino: "siguiente" | "sin_asignar";
    conectadas: string[]; ausente: boolean;
  };
  alertas: { total: number; items: { id: string; cliente: string; tipo: TipoSeguimiento; venceAt: string; asesora: string | null }[] };
  avisos: {
    /** Seguimientos que acaban de llegar a su hora: suenan una vez. */
    sonar: { id: string; cliente: string; tipo: TipoSeguimiento; venceAt: string; asesora: string | null }[];
    sinAsignar: number; pagosVencidos: number; pagoVenceH: number;
  };
}

export interface FiltroResumenCod { tienda?: string; vista?: VistaCod; asesora?: string; anteriores?: true }
export interface FiltroLeadsCod extends FiltroResumenCod { estado?: string; q?: string; orden?: OrdenCod; pagina?: number }

export interface ResultadoEstado { cambiados: number; cerrados: number; errores: { id: string; numero: string; motivo: string }[] }

export interface EventoCod { tipo: string; detalle: Record<string, unknown>; quien: string | null; at: string }
export interface ProductoFicha {
  id: string; variantId: string | null; nombre: string; variante: string | null; sku: string | null; cantidad: number;
  /** `precio`: lo que paga por unidad; `pvp`: sin rebajas. */
  precio: number; pvp?: number; subtotal: number;
  upsell: boolean; cambiada: boolean; imagen: string | null; agregadoPor: string | null;
}
export type MetodoPagoCod = "YAPE" | "PLIN" | "BCP" | "INTERBANK";
export interface PagoFicha {
  id: string; monto: number; metodo: string; operacion: string | null; comprobanteUrl: string | null; estado: "por_validar" | "validado" | "rechazado";
}
export type SeccionFicha = "datos" | "productos" | "pago" | "envio";
export interface FichaCod extends Omit<LeadCod, "cliente" | "items" | "faltan"> {
  tiendaNombre: string;
  cliente: {
    nombre: string; telefono: string | null; dni: string | null; departamento: string | null; provincia: string | null; distrito: string | null;
    direccion: string | null; referencia: string | null;
  };
  envio: {
    metodo: "agencia" | "domicilio" | "tienda"; courier: string | null; courierId: string | null; agencia: string | null; agenciaId: string | null;
    registro: string | null; fechaEntrega: string | null;
    /** FEAT-43: quién paga; null = sin definir. `llego` = cómo entró el pedido. */
    fletePaga?: "negocio" | "cliente" | null; llego?: { paga: "negocio" | "cliente" | null; monto: number };
  };
  productos: ProductoFicha[];
  montos: { original: number; upsell: number; envio: number; total: number };
  pagos: PagoFicha[];
  checklist: { faltan: { seccion: SeccionFicha; etiqueta: string }[]; adelantoRequerido: number; adelantoPagado: number };
  sinAdelanto: string | null;
  /** Del más nuevo al más viejo. */
  historial: EventoCod[];
  puede: { gestionar: boolean; tomar: boolean; asignar: boolean; sinAdelanto: boolean; reabrir: boolean };
}
export type DatosCliente = Partial<Record<"nombre" | "telefono" | "dni" | "departamento" | "provincia" | "distrito" | "direccion" | "referencia", string>>;
export interface CambioEnvio {
  metodo?: "agencia" | "domicilio"; courierId?: string | null; agenciaId?: string | null; agencia?: string | null; registro?: string | null; fechaEntrega?: string | null;
  fletePaga?: "negocio" | "cliente" | null; envioCobrado?: number;
}
export interface CourierCod { id: string; nombre: string; tipo: "shalom" | "olva" | "otro" }
export interface AgenciaCod { id: string; nombre: string; direccion: string; departamento: string; provincia: string; distrito: string }
/** `producto` y `atributos` arman la grilla de color y talla del buscador. */
export interface ProductoCod { variantId: string; producto?: string; nombre: string; variante: string | null; atributos?: Record<string, string>; sku: string | null; precio: number; stock: number | null; imagen: string | null }
/** Promo del día como la ve la asesora en la ficha. */
export interface PromoOfrecida { id: string; nombre: string; mensaje: string | null; precio: number; agregado: boolean; imagen: string | null; variantes: ProductoCod[] }

/** Configuración (T5). Por tienda solo cambian el reparto y las reglas para confirmar. */
export interface ConfigCod {
  repartoModo: "auto" | "bandeja" | "manual"; soloConectadas: boolean; recurrenteMismaAsesora: boolean;
  reasignarActivo: boolean; reasignarMin: number; reasignarDestino: "siguiente" | "sin_asignar"; reasignarMax: number;
  reqDni: boolean; reqDireccion: boolean; reqReferencia: boolean; reqAdelanto: boolean; adelantoMonto: number; reqComprobante: boolean;
  permitirPagoPorValidar: boolean; reqAgencia: boolean; reqRegistroCourier: boolean;
  maxIntentos: number; estadoAlAgotar: string | null; alertaVencidoH: number; segAvisoAsesora: boolean; segAvisoSupervisorMin: number;
  segPagoRecordatorio: boolean; segPagoCadaH: number; segPagoMax: number; segPagoVenceH: number; segPagoAnularAuto: boolean; llamadasOpsActivo: boolean;
}
/** `null` = volver a la regla del negocio. */
export type CambiosConfigCod = { [K in keyof ConfigCod]?: ConfigCod[K] | null };
export interface ConfigCodGuardada { efectiva: ConfigCod; /** Lo que la tienda tiene distinto. */ propias: string[] }
export interface AsesoraCod {
  id: string; nombre: string; recibeLeads: boolean; topeAbiertos: number; /** null = todas. */ tiendas: string[] | null; supervisora: boolean;
  ausente: boolean; conectada: boolean; abiertos: number; ultimoPedidoAt: string | null;
}
export type CambioEstadoCod = Partial<Pick<EstadoCod, "nombre" | "color" | "cuentaIntento" | "pideFecha">>;
export interface PromoCod {
  id: string; tienda: { id: string; nombre: string }; productoId: string; variantId: string | null; producto: string; variante: string | null;
  precioNormal: number; precio: number; mensaje: string | null; activa: boolean; /** Unidades en ventas confirmadas este mes. */ agregadosMes: number;
}
export interface VariantePromo { id: string; nombre: string; precio: number; sku?: string; atributos?: Record<string, string>; imagen?: string | null; stock?: number }
export interface ProductoPromo { id: string; nombre: string; precio: number; variantes: VariantePromo[] }
export interface CorreccionCod {
  id: string; numero: string; externo: string | null; canal: string | null; tiendaId: string; llegoAt: string;
  cliente: { nombre: string; telefono: string | null }; problemas: string[]; asesora: { id: string; nombre: string } | null;
}
export interface VentaConfirmada { numero: string; vendedor: string; total: number; upsell: number }

export const getContextoCod = async (signal?: AbortSignal) =>
  (await http.get<ContextoCod | { habilitado: false }>(`${COD}/contexto`, { signal })).data;
export const getLeadsCod = async (params: FiltroLeadsCod, signal?: AbortSignal) =>
  (await http.get<PaginaLeads>(`${COD}/leads`, { params, signal })).data;
export const getResumenCod = async (params: FiltroResumenCod, signal?: AbortSignal) =>
  (await http.get<ResumenCod>(`${COD}/resumen`, { params, signal })).data;
export const tomarLeadCod = async (id: string) => { await http.post(`${COD}/leads/${id}/tomar`); };
export const asignarLeadsCod = async (ids: string[], asesoraId: string) =>
  (await http.post<{ asignados: number; omitidos: number }>(`${COD}/leads/asignar`, { ids, asesoraId })).data;
export const cambiarEstadoLeadsCod = async (cuerpo: { ids: string[]; estadoId: string; nota?: string; venceAt?: string }) =>
  (await http.post<ResultadoEstado>(`${COD}/leads/estado`, cuerpo)).data;
/** Sin `ausente`, solo mantiene «conectada». */
export const presenciaCod = async (ausente?: boolean) => { await http.post(`${COD}/presencia`, ausente === undefined ? {} : { ausente }); };

/** Ficha del lead (T3). Cada acción devuelve la ficha como quedó; `confirmar`, el resumen de la venta. */
const LEAD = (id: string) => `${COD}/leads/${id}`;
export const getFichaCod = async (id: string, signal?: AbortSignal) => (await http.get<FichaCod>(LEAD(id), { signal })).data;
export const guardarClienteCod = async (id: string, datos: DatosCliente) => (await http.patch<FichaCod>(LEAD(id), datos)).data;
export const guardarEnvioCod = async (id: string, envio: CambioEnvio) => (await http.patch<FichaCod>(`${LEAD(id)}/envio`, envio)).data;
export const agregarNotaCod = async (id: string, texto: string) => (await http.post<FichaCod>(`${LEAD(id)}/notas`, { texto })).data;
export const agendarCod = async (id: string, cuerpo: { tipo: TipoSeguimiento; venceAt: string; nota?: string }) =>
  (await http.post<FichaCod>(`${LEAD(id)}/seguimiento`, cuerpo)).data;
export const cerrarSeguimientoCod = async (id: string, estado: "hecho" | "cancelado") => (await http.patch<FichaCod>(`${LEAD(id)}/seguimiento`, { estado })).data;
/** Solo anota que se le escribió: el mensaje sale por WhatsApp Web. */
export const anotarRecordatorioCod = async (id: string) => (await http.post<FichaCod>(`${LEAD(id)}/recordatorio`)).data;
/** Con `promoId`, entra al precio de la promo del día. */
export const agregarItemCod = async (id: string, variantId: string, cantidad: number, promoId?: string) =>
  (await http.post<FichaCod>(`${LEAD(id)}/items`, { variantId, cantidad, ...(promoId ? { promoId } : {}) })).data;
export const getPromosLeadCod = async (id: string, signal?: AbortSignal) => (await http.get<PromoOfrecida[]>(`${LEAD(id)}/promos`, { signal })).data;
export const cambiarItemCod = async (id: string, itemId: string, cambio: { variantId?: string; cantidad?: number }) =>
  (await http.patch<FichaCod>(`${LEAD(id)}/items/${itemId}`, cambio)).data;
export interface CambioPrecio { modo: "precio" | "porcentaje" | "monto" | "restaurar"; valor?: number }
/** Sin `itemId`, cambia todos los productos menos regalos, packs y promos del día. */
export const cambiarPreciosCod = async (id: string, cambio: CambioPrecio & { itemId?: string }) =>
  (await http.patch<FichaCod>(`${LEAD(id)}/precios`, cambio)).data;
export const quitarItemCod = async (id: string, itemId: string) => (await http.delete<FichaCod>(`${LEAD(id)}/items/${itemId}`)).data;
/** Repetir `capturaId` no duplica el pago. */
export const registrarPagoCod = async (id: string, pago: { capturaId: string; monto: number; metodo: MetodoPagoCod; operacion: string; captura?: File | null }) => {
  const cuerpo = new FormData();
  cuerpo.append("capturaId", pago.capturaId); cuerpo.append("monto", String(pago.monto)); cuerpo.append("metodo", pago.metodo);
  cuerpo.append("operacion", pago.operacion); if (pago.captura) cuerpo.append("file", pago.captura);
  return (await http.post<FichaCod>(`${LEAD(id)}/pagos`, cuerpo)).data;
};
export const adjuntarCapturaCod = async (id: string, pagoId: string, captura: File) => {
  const cuerpo = new FormData();
  cuerpo.append("file", captura);
  return (await http.post<FichaCod>(`${LEAD(id)}/pagos/${pagoId}/captura`, cuerpo)).data;
};
export const reabrirLeadCod = async (id: string) => (await http.post<FichaCod>(`${LEAD(id)}/reabrir`)).data;
export const confirmarVentaCod = async (id: string, cuerpo: { totalEsperado: number; sinAdelantoMotivo?: string }) =>
  (await http.post<VentaConfirmada>(`${LEAD(id)}/confirmar`, cuerpo)).data;
export const getProductosCod = async (id: string, q: string, signal?: AbortSignal) =>
  (await http.get<ProductoCod[]>(`${LEAD(id)}/productos`, { params: { q }, signal })).data;
export const getVariantesCod = async (id: string, itemId: string, signal?: AbortSignal) =>
  (await http.get<ProductoCod[]>(`${LEAD(id)}/items/${itemId}/variantes`, { signal })).data;
export const getCouriersCod = async (signal?: AbortSignal) => (await http.get<CourierCod[]>(`${COD}/couriers`, { signal })).data;
export const getAgenciasCod = async (params: { departamento?: string; provincia?: string }, signal?: AbortSignal) =>
  (await http.get<AgenciaCod[]>(`${COD}/agencias`, { params, signal })).data;
export const getAsesorasCod = async (signal?: AbortSignal) => (await http.get<AsesoraCod[]>(`${COD}/asesoras`, { signal })).data;

export const getCorreccionesCod = async (params: { tienda?: string; pagina: number }, signal?: AbortSignal) =>
  (await http.get<{ items: CorreccionCod[]; total: number; pagina: number; paginas: number }>(`${COD}/correcciones`, { params, signal })).data;

const deTienda = (tienda: string) => (tienda ? { tienda } : {});
export const getConfigCod = async (tienda: string, signal?: AbortSignal) =>
  (await http.get<ConfigCodGuardada>(`${COD}/config`, { params: deTienda(tienda), signal })).data;
export const guardarConfigCod = async (tienda: string, cambios: CambiosConfigCod) => { await http.put(`${COD}/config`, cambios, { params: deTienda(tienda) }); };
export const editarAsesoraCod = async (id: string, cambio: Partial<Pick<AsesoraCod, "recibeLeads" | "topeAbiertos" | "tiendas">>) => {
  await http.patch(`${COD}/asesoras/${id}`, cambio);
};
export const crearEstadoCod = async (estado: Required<CambioEstadoCod> & { tipo: "gestion" | "perdido" }) => { await http.post(`${COD}/estados`, estado); };
export const editarEstadoCod = async (id: string, cambio: CambioEstadoCod) => { await http.patch(`${COD}/estados/${id}`, cambio); };
export const quitarEstadoCod = async (id: string, destinoId: string) =>
  (await http.delete<{ movidos: number }>(`${COD}/estados/${id}`, { data: { destinoId } })).data;
export const getPromosCod = async (signal?: AbortSignal) => (await http.get<PromoCod[]>(`${COD}/promos`, { signal })).data;
export const getProductosPromoCod = async (q: string, signal?: AbortSignal) =>
  (await http.get<ProductoPromo[]>(`${COD}/promos/productos`, { params: { q }, signal })).data;
export const crearPromoCod = async (promo: { tiendaId: string; productoId: string; variantId?: string; precio: number; mensaje?: string }) => {
  await http.post(`${COD}/promos`, promo);
};
export const editarPromoCod = async (id: string, cambio: { precio?: number; mensaje?: string | null; activa?: boolean }) => { await http.patch(`${COD}/promos/${id}`, cambio); };
export const quitarPromoCod = async (id: string) => { await http.delete(`${COD}/promos/${id}`); };

/* Reportes: Movimientos, Cierre del día y Upsell. Los días son de Lima (`aaaa-mm-dd`). */
export interface FiltroPeriodoCod { desde: string; hasta: string; tienda?: string }
export type OperacionCod = "porDespachar" | "enRuta" | "entregado" | "rechazado";
export interface MovimientosCod {
  kpis: { facturacion: number; confirmados: number; pendienteMonto: number; pendientes: number; /** Abiertos de más de 30 días. */ anteriores: number; porCobrar: number; perdidas: number; perdidasMonto: number; ticket: number };
  embudo: { ingresados: number; gestionados: number; confirmados: number; despachados: number; entregados: number };
  distribucion: { entrada: number; gestion: number; ganado: number; perdido: number };
  operaciones: Record<OperacionCod, number>;
  /** 0–1, 2, 3–5 y 6 o más días. */
  antiguedad: number[];
  asesoras: { id: string; nombre: string; asignados: number; gestionados: number; confirmados: number; efectividad: number; conUpsell: number; upsell: number; facturacion: number; ticket: number }[];
  tiendas: { id: string; nombre: string; ingresados: number; confirmados: number; efectividad: number; facturacion: number; ticketBase: number; ticket: number; upsell: number; pendientes: number; pendienteMonto: number }[];
  /** Ventas confirmadas tras 0, 1, 2 y 3 o más intentos. */
  intentos: number[];
  perdidas: { nombre: string; n: number }[];
}
export interface DetalleMovimientoCod {
  numero: string; tienda: string; cliente: string | null; telefono: string | null; ingresoAt: string; estado: string | null; asesora: string | null;
  confirmadoPor: string | null; confirmadoAt: string | null; operacion: OperacionCod | null; intentos: number; productos: string; upsell: number; total: number; pagado: number;
}
export type PlataformaCod = "meta" | "tiktok" | "google";
export interface GastoCod { plataforma: PlataformaCod; monto: number; manual: boolean }
export interface RegularizacionCod { leads: number; ventas: number; facturacion: number; nota?: string }
export interface CierreCod {
  ingresados: number; confirmadosDeIngresados: number; perdidos: number; enGestion: number; ventas: number; facturacion: number;
  estados: { nombre: string; color: string; n: number }[];
  upsell: { pedidos: number; monto: number; ticketSin: number; ticketCon: number };
  /** Acceso a Finanzas. Sin él, los costos llegan en null. */
  verCostos: boolean;
  costo: number | null; ventasSinCosto: number;
  productos: { producto: string; tienda: string; porConfirmar: number; enGestion: number; confirmadas: number; despachadas: number; entregadas: number; perdidas: number; upsell: number; ingreso: number; costo: number | null }[];
  guardado: { por: string | null; at: string; ingresados: number; ventas: number; facturacion: number; publicidad: GastoCod[] | null; regularizacion: RegularizacionCod | null } | null;
}
export interface UpsellCod {
  kpis: { monto: number; unidades: number; pedidos: number; confirmados: number; facturacion: number };
  detalle: { pedidoId: string; numero: string; cliente: string | null; confirmadoAt: string; producto: string; cantidad: number; precio: number; subtotal: number; agrego: string | null; confirmo: string | null; tienda: string }[];
  ranking: { id: string; nombre: string; pedidos: number; confirmados: number; monto: number }[];
  productos: { producto: string; unidades: number; monto: number }[];
}

export const getMovimientosCod = async (params: FiltroPeriodoCod, signal?: AbortSignal) => (await http.get<MovimientosCod>(`${COD}/movimientos`, { params, signal })).data;
export const getDetalleMovimientosCod = async (params: FiltroPeriodoCod) => (await http.get<DetalleMovimientoCod[]>(`${COD}/movimientos/detalle`, { params })).data;
export const getCierreCod = async (params: FiltroPeriodoCod, signal?: AbortSignal) => (await http.get<CierreCod>(`${COD}/cierre`, { params, signal })).data;
export const guardarCierreCod = async (cierre: FiltroPeriodoCod & { publicidad: GastoCod[]; regularizacion?: RegularizacionCod }) => { await http.post(`${COD}/cierre`, cierre); };
export const getUpsellCod = async (params: FiltroPeriodoCod & { asesora?: string }, signal?: AbortSignal) => (await http.get<UpsellCod>(`${COD}/upsell`, { params, signal })).data;

/* Llamadas que Operaciones pide sobre ventas ya confirmadas, antes de salir a ruta. No son leads. */
export type EstadoLlamadaOps = "por_coordinar" | "no_contesta" | "reprogramado" | "listo_ruta";
export interface LlamadaOps {
  id: string; pedidoId: string; numero: string; tiendaId: string; cliente: string | null; telefono: string | null; motivo: string;
  estado: EstadoLlamadaOps; intentos: number; rellamadaAt: string | null; pidio: string | null; pedidoAt: string; resolvio: string | null; resueltoAt: string | null;
}
export interface LlamadasOps { conteos: Record<EstadoLlamadaOps, number>; items: LlamadaOps[] }
export interface FiltroLlamadasOps { estado: EstadoLlamadaOps; tienda?: string }

/** Si la empresa las usa. Responde a cualquier usuario: Operaciones no tiene acceso a Gestión COD. */
export const getLlamadasOpsActiva = async (signal?: AbortSignal) => (await http.get<{ activa: boolean }>(`${COD}/llamadas-ops/activa`, { signal })).data?.activa === true;
export const getLlamadasOps = async (params: FiltroLlamadasOps, signal?: AbortSignal) => (await http.get<LlamadasOps>(`${COD}/llamadas-ops`, { params, signal })).data;
export const pedirLlamadaOps = async (pedidoId: string, motivo: string) => { await http.post(`${COD}/llamadas-ops`, { pedidoId, motivo }); };
export const resolverLlamadaOps = async (id: string, resultado: Exclude<EstadoLlamadaOps, "por_coordinar">, rellamadaAt?: string) =>
  (await http.post<LlamadaOps>(`${COD}/llamadas-ops/${id}/resultado`, { resultado, ...(rellamadaAt ? { rellamadaAt } : {}) })).data;
