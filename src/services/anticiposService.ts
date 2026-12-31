import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";

// Módulo Anticipos (Comercial › Anticipos). API de ms-ventas: /anticipos/* y /public/a/:token.
// El acceso lo decide ms-ventas con ANTICIPOS_ACCESS_EMAILS (GET /anticipos/acceso); no hay variable en Vercel.

const BASE = `${GATEWAY.ventas}/anticipos`;
const PUBLIC_BASE = `${GATEWAY.ventas}/public/a`;
const publicPath = (token: string) => `${PUBLIC_BASE}/${encodeURIComponent(token)}`;

export type AnticipoTipo = "PRODUCTO" | "PREVENTA" | "LIBRE";
export type Frecuencia = "SEMANAL" | "QUINCENAL" | "MENSUAL" | "LIBRE";
export type EstadoPersistido = "ACTIVO" | "CONVERTIDO" | "CANCELADO";
export type EstadoAbono = "POR_VALIDAR" | "APROBADO" | "RECHAZADO";
export type MetodoAbono =
  | "EFECTIVO"
  | "YAPE"
  | "PLIN"
  | "TRANSFERENCIA"
  | "TARJETA_POS"
  | "PASARELA";
export type CierreTipo = "TOTAL" | "PENALIDAD" | "SALDO";
export type Pestana = "activos" | "riesgo" | "meta" | "convertidos" | "cerrados" | "todos";
export type EstadoVisibleCodigo =
  | "CONVERTIDO"
  | "SALDO_A_FAVOR"
  | "DEVUELTO"
  | "CONFIRMO_COMPRA"
  | "META_ALCANZADA"
  | "POR_VALIDAR"
  | "VENCIDO"
  | "EN_RIESGO"
  | "ATRASADO"
  | "AL_DIA";

export interface ReglasAnticipo {
  precio: "CONGELADO" | "DEL_DIA";
  stock: "NO" | "PRIMER" | "PCT" | "CONV";
  stock_pct: number;
  desiste: CierreTipo;
  penalidad_pct: number;
  vence: "EXTENDER" | "SALDO" | "DEVOLVER" | "DECIDE";
  ext_dias: number;
  plazo_max_dias: number;
  comprobante: "ELECTRONICO" | "CONSTANCIA";
  abono_min: number;
  riesgo_dias: number;
  recordatorio: boolean;
  recordatorio_dias: number;
}

export interface ReglasTienda {
  store_id: string;
  reglas: ReglasAnticipo;
  personalizada: boolean;
  actualizado_por: string | null;
  actualizado_en: string | null;
}

export interface AnticiposAcceso {
  acceso: boolean;
  rol?: string;
  es_admin?: boolean;
  puede_validar?: boolean;
  puede_cancelar?: boolean;
  usuario_id?: string;
  meta_alcanzada?: number;
}

export interface Persona {
  id: string | null;
  nombre: string | null;
}

export interface AnticipoLinea {
  id: string;
  variante_id: string;
  producto_id: string | null;
  nombre: string;
  variante_texto: string | null;
  sku: string | null;
  imagen_url: string | null;
  cantidad: number;
  precio_unitario: number;
  precio_catalogo_al_crear: number | null;
  subtotal: number;
  llega_en: string | null;
  reservado: boolean;
}

export interface Avance {
  meta: number;
  abonado: number;
  por_validar: number;
  n_por_validar: number;
  saldo: number;
  pct: number;
  completa: boolean;
}

export interface CuotaCronograma {
  numero: number;
  fecha: string;
  monto: number;
  acumulado: number;
  estado: "CUBIERTO" | "ATRASADO" | "PROXIMO" | "PENDIENTE";
}

export interface Entrega {
  tipo: "DELIVERY" | "RECOJO";
  direccion?: string | null;
  departamento?: string | null;
  provincia?: string | null;
  distrito?: string | null;
  referencia?: string | null;
  nota?: string | null;
}

export interface Conversion {
  zona?: string | null;
  envio: number;
  total: number;
  lineas: Array<{ precio: number; cantidad: number; subtotal: number }>;
  courier?: string | null;
  aplicado: number;
  productos: number;
  tipo_pago: string;
  modo_saldo?: string | null;
  canal_venta?: string | null;
  metodo_saldo?: string | null;
  saldo_cobrar: number;
  saldo_a_favor: number;
  comprobantes_anticipo?: string[];
}

export interface Cierre {
  tipo: CierreTipo;
  devuelto: number;
  retenido: number;
  detalle: {
    metodo?: string | null;
    motivo?: string | null;
    devuelto?: number;
    retenido?: number;
    n_operacion?: string | null;
    nota_credito?: string | null;
    saldo_a_favor?: number;
  } | null;
  por: string | null;
  en: string | null;
}

export interface AnticipoItem {
  id: string;
  codigo: string;
  correlativo: number;
  token: string;
  store_id: string;
  tipo: AnticipoTipo;
  estado: EstadoPersistido;
  estado_visible: { codigo: EstadoVisibleCodigo; chip: string; pestana: Pestana };
  cliente: {
    id: string | null;
    nombre: string;
    telefono: string;
    doc: string | null;
    tipo_comprobante: "BOLETA" | "FACTURA";
  };
  vendedor: Persona;
  creado_por: Persona;
  vendedor_venta: Persona | null;
  almacen: { id: string | null; nombre: string | null } | null;
  frecuencia: Frecuencia;
  n_cuotas: number | null;
  plan_texto: string;
  cuota_sugerida: number | null;
  meta_libre: number | null;
  fecha_limite: string;
  lineas: AnticipoLinea[];
  avance: Avance;
  proxima_cuota: CuotaCronograma | null;
  dias_sin_abono: number;
  compra_confirmada: boolean;
  confirmada_en: string | null;
  entrega: Entrega | null;
  orden: { id: string; numero: string } | null;
  conversion: Conversion | null;
  cierre: Cierre | null;
  devolucion_pendiente: boolean;
  stock_reservado: boolean;
  stock_aviso: string | null;
  producto_resumen: string;
  created_at: string;
  updated_at: string;
  n_abonos?: number;
}

export interface Abono {
  id: string;
  numero: number | null;
  numero_mostrado: number | null;
  monto: number;
  metodo: MetodoAbono;
  n_operacion: string | null;
  captura_url: string | null;
  origen: "LINK_CLIENTE" | "TIENDA";
  estado: EstadoAbono;
  registrado_por_nombre: string | null;
  aprobado_por_nombre: string | null;
  aprobado_en: string | null;
  motivo_rechazo: string | null;
  rechazado_por_nombre: string | null;
  rechazado_en: string | null;
  constancia_codigo: string | null;
  comprobante: { id: string; codigo: string; tipo: string; sunat_estado: string } | null;
  created_at: string;
  aviso_operacion?: string | null;
}

export interface HistorialEntrada {
  id: string;
  tipo: "SISTEMA" | "ACTUALIZACION" | "CLIENTE" | "COMENTARIO" | string;
  usuario_nombre: string | null;
  texto: string;
  created_at: string;
}

export interface AnticipoDetalle extends AnticipoItem {
  abonos: Abono[];
  cronograma: CuotaCronograma[];
  reglas: ReglasAnticipo;
  nota_interna: string | null;
  historial: HistorialEntrada[];
  tienda: { id: string; nombre: string } | null;
  link: string;
  comprobantes: Array<{
    id: string;
    abono_id: string | null;
    tipo: string;
    codigo: string;
    monto: string | number;
    sunat_estado: string;
    created_at: string;
  }>;
  puede: {
    editar: boolean;
    cambiar_vendedora: boolean;
    validar: boolean;
    cancelar: boolean;
    cancelar_otra_politica: boolean;
    reasignar_venta: boolean;
  };
  aviso_operacion?: string | null;
}

export interface ListaRespuesta {
  items: AnticipoItem[];
  total: number;
  page: number;
  limit: number;
  contadores: Record<Pestana, number>;
  kpis: {
    custodia: number;
    por_validar: { cantidad: number; monto: number };
    meta_alcanzada: number;
    en_riesgo: number;
    aprobados_30d: number;
  };
  vendedoras: Array<{ id: string; nombre: string }>;
}

export interface ListarParams {
  tab?: Pestana;
  q?: string;
  vendedor_id?: string;
  tienda_id?: string;
  page?: number;
  limit?: number;
}

export interface Vendedora {
  id: string;
  nombre: string;
  rol: string | null;
}
export interface Almacen {
  id: string;
  name: string;
  isActive?: boolean;
}
export interface CatalogoItem {
  productVariantId: string;
  productId: string;
  name: string;
  variant: string | null;
  sku: string | null;
  unitPrice: number;
  stockAvailable: number;
  attributes?: Record<string, unknown> | null;
}
export interface ClienteBusqueda {
  id: string;
  name: string;
  phone: string | null;
  address?: string | null;
  district?: string | null;
  department?: string | null;
  province?: string | null;
  reference?: string | null;
  documentNumber?: string | null;
}

export interface CrearAnticipoInput {
  tienda_id: string;
  vendedor_id: string;
  vendedor_nombre?: string;
  registrado_por_nombre?: string;
  cliente: { nombre: string; telefono: string; doc?: string; cliente_id?: string };
  tipo: AnticipoTipo;
  almacen_id?: string;
  lineas?: Array<{
    variante_id: string;
    cantidad: number;
    precio_unitario: number;
    llega_en?: string;
  }>;
  meta_libre?: number;
  frecuencia: Frecuencia;
  n_cuotas?: number;
  fecha_limite?: string;
  primer_abono?: { monto: number; metodo: MetodoAbono; n_operacion?: string };
  nota_interna?: string;
  idempotency_key?: string;
}
export type EditarAnticipoInput = Partial<
  Omit<CrearAnticipoInput, "primer_abono" | "idempotency_key">
>;

export interface RegistrarAbonoInput {
  monto: number;
  metodo: MetodoAbono;
  n_operacion?: string;
  captura_url?: string;
  registrado_por_nombre?: string;
  idempotency_key?: string;
}

export interface ConvertirInput {
  vendedor_venta_id?: string;
  vendedor_venta_nombre?: string;
  usuario_nombre?: string;
  entrega: Entrega;
  courier?: string;
  costo_envio?: number;
  canal_venta?: string;
  tipo_cliente?: "TRADICIONAL" | "MAYORISTA";
  modo_saldo?: "CONTRA" | "AHORA";
  metodo_saldo?: string;
  lineas_libre?: Array<{ variante_id: string; cantidad: number; precio_unitario?: number }>;
}
export interface ConvertirRespuesta {
  orden: string;
  orden_id: string;
  total: number;
  anticipos_aplicados: number;
  saldo_cobrar: number;
  saldo_a_favor: number;
  tipo_pago: string;
}

export interface CancelarInput {
  tipo: CierreTipo;
  metodo_devolucion?: string;
  n_operacion?: string;
  motivo?: string;
  usuario_nombre?: string;
}

export interface ComprobanteDoc {
  emisor: { razon_social: string | null; ruc: string | null; direccion: string | null };
  tienda: string | null;
  anticipo: { codigo: string; tipo: AnticipoTipo; producto: string; fecha_limite: string };
  cliente: { nombre: string; doc: string | null; tipo_comprobante: string };
  atendido_por: string | null;
  abono: {
    numero: number | null;
    monto: number;
    metodo: string;
    n_operacion: string | null;
    fecha: string;
    constancia: string | null;
  };
  comprobante: {
    tipo: string;
    codigo: string;
    valor_venta: number;
    igv: number;
    total: number;
    descripcion: string;
    sunat_estado: string;
  } | null;
  avance: { abonado: number; meta: number; saldo: number };
  link: string;
}

export interface EstadoCuentaDoc {
  anticipo: AnticipoDetalle;
  emisor: { razon_social: string | null; ruc: string | null; direccion: string | null };
  generado_en: string;
}

export interface Movimiento {
  id: string;
  tipo: string;
  categoria: string | null;
  monto: number;
  metodo: string | null;
  n_operacion: string | null;
  usuario_nombre: string | null;
  created_at: string;
  codigo: string | null;
  cliente_nombre: string | null;
  anticipo_id: string | null;
}
export interface FinanzasAnticipos {
  custodia: number;
  anticipos_activos: number;
  por_validar: {
    cantidad: number;
    monto: number;
    items: Array<
      Abono & {
        anticipo_id: string;
        anticipo_codigo: string;
        cliente: string;
        vendedora: string | null;
        saldo: number;
      }
    >;
  };
  devoluciones_pendientes: Array<{ id: string; codigo: string; cliente: string; abonado: number }>;
  totales: {
    ingresos_custodia: number;
    devoluciones: number;
    penalidades: number;
    aplicado_ventas: number;
    saldo_favor: number;
  };
  movimientos: Movimiento[];
}

export interface MetricasAnticipos {
  creados: number;
  pct_meta: number;
  pct_convertidos: number;
  dias_promedio_meta: number | null;
  custodia: number;
  desistimientos: number;
  retenido: number;
  ranking: Array<{
    id: string;
    nombre: string;
    creados: number;
    convertidos: number;
    monto_convertido: number;
    custodia: number;
    desistidos: number;
    pct_conversion: number;
  }>;
  cohortes: Array<{
    mes: string;
    creados: number;
    meta: number;
    convertidos: number;
    desistidos: number;
    pct_conversion: number;
  }>;
}

export interface SaldoFavor {
  id: string;
  store_id: string;
  cliente_nombre: string;
  cliente_telefono: string;
  monto: number;
  usado: number;
  origen: string;
  origen_id: string | null;
  created_at: string;
  origen_codigo: string | null;
  disponible: number;
}

export interface FichaCliente {
  anticipos: AnticipoItem[];
  saldos_favor: SaldoFavor[];
  saldo_favor_total: number;
}

export interface DestinoCobro {
  id: string;
  label?: string | null;
  phone?: string | null;
  holder?: string | null;
  method: string;
  enabled?: boolean;
  bank?: string | null;
  accountNumber?: string | null;
  cci?: string | null;
}

export interface SeguimientoPublico {
  orderNumber?: string;
  status?: string | null;
  deliveryType?: string | null;
  delivery?: {
    type?: string | null;
    department?: string | null;
    province?: string | null;
    district?: string | null;
    address?: string | null;
    agency?: string | null;
  } | null;
  createdAt?: string;
  totals?: {
    grandTotal?: number;
    totalPaid?: number;
    pendingAmount?: number;
    shipping?: number;
  } | null;
  [key: string]: unknown;
}

export type EtapaPublica = "ABONANDO" | "META" | "CONFIRMADA" | "CONVERTIDO" | "CERRADO";
export interface AnticipoPublico {
  codigo: string;
  tipo: AnticipoTipo;
  etapa: EtapaPublica;
  estado: EstadoVisibleCodigo;
  cliente: { nombre: string; tipo_comprobante: string; tiene_doc: boolean };
  tienda: string | null;
  negocio: string | null;
  ruc?: string | null;
  vendedora: { nombre: string | null; whatsapp: string | null } | null;
  productos: Array<{
    nombre: string;
    variante: string | null;
    cantidad: number;
    precio: number;
    imagen_url: string | null;
    llega_en: string | null;
  }>;
  meta: number;
  abonado: number;
  por_validar: number;
  saldo: number;
  pct: number;
  fecha_limite: string;
  plan: string;
  cuota_sugerida: number | null;
  abono_min: number;
  proxima_cuota: CuotaCronograma | null;
  cronograma: CuotaCronograma[];
  abonos: Array<{
    id: string;
    numero: number | null;
    monto: number;
    metodo: string;
    estado: EstadoAbono;
    motivo_rechazo: string | null;
    fecha: string;
    comprobante: string | null;
  }>;
  condiciones: string[];
  destinos: DestinoCobro[];
  compra_confirmada: boolean;
  entrega: Entrega | null;
  cierre: { tipo: CierreTipo; devuelto: number; saldo_a_favor?: number } | null;
  orden: { numero: string; seguimiento?: SeguimientoPublico | null } | null;
}

// ---------- Panel (autenticado) ----------

export async function getAnticiposAcceso() {
  return (await axiosAuth.get<AnticiposAcceso>(`${BASE}/acceso`)).data;
}
export async function listarAnticipos(params: ListarParams, signal?: AbortSignal) {
  return (await axiosAuth.get<ListaRespuesta>(BASE, { params, signal })).data;
}
export async function exportarAnticipos(params: ListarParams) {
  return (await axiosAuth.get<Blob>(`${BASE}/export.xlsx`, { params, responseType: "blob" })).data;
}
export async function getAnticipo(id: string) {
  return (await axiosAuth.get<AnticipoDetalle>(`${BASE}/${id}`)).data;
}
export async function crearAnticipo(body: CrearAnticipoInput) {
  return (await axiosAuth.post<AnticipoDetalle>(BASE, body)).data;
}
export async function editarAnticipo(id: string, body: EditarAnticipoInput) {
  return (await axiosAuth.patch<AnticipoDetalle>(`${BASE}/${id}`, body)).data;
}
export async function registrarAbono(id: string, body: RegistrarAbonoInput) {
  return (
    await axiosAuth.post<{
      abono_id: string;
      numero: number;
      repetido: boolean;
      aviso_operacion: string | null;
      anticipo: AnticipoDetalle;
    }>(`${BASE}/${id}/abonos`, body)
  ).data;
}
export async function aprobarAbono(id: string, abonoId: string, usuario_nombre?: string) {
  return (
    await axiosAuth.post<{ numero: number; anticipo: AnticipoDetalle }>(
      `${BASE}/${id}/abonos/${abonoId}/aprobar`,
      { usuario_nombre },
    )
  ).data;
}
export async function rechazarAbono(
  id: string,
  abonoId: string,
  motivo: string,
  usuario_nombre?: string,
) {
  return (
    await axiosAuth.post<AnticipoDetalle>(`${BASE}/${id}/abonos/${abonoId}/rechazar`, {
      motivo,
      usuario_nombre,
    })
  ).data;
}
export async function getComprobante(id: string, abonoId: string) {
  return (await axiosAuth.get<ComprobanteDoc>(`${BASE}/${id}/abonos/${abonoId}/comprobante`)).data;
}
export async function getEstadoCuenta(id: string) {
  return (await axiosAuth.get<EstadoCuentaDoc>(`${BASE}/${id}/estado-cuenta`)).data;
}
export async function convertirAnticipo(id: string, body: ConvertirInput) {
  return (await axiosAuth.post<ConvertirRespuesta>(`${BASE}/${id}/convertir`, body)).data;
}
export async function cancelarAnticipo(id: string, body: CancelarInput) {
  return (await axiosAuth.post<AnticipoDetalle>(`${BASE}/${id}/cancelar`, body)).data;
}
export async function extenderAnticipo(id: string, usuario_nombre?: string) {
  return (await axiosAuth.post<AnticipoDetalle>(`${BASE}/${id}/extender`, { usuario_nombre })).data;
}
export async function comentarAnticipo(id: string, texto: string, usuario_nombre?: string) {
  return (
    await axiosAuth.post<AnticipoDetalle>(`${BASE}/${id}/comentarios`, { texto, usuario_nombre })
  ).data;
}
export type TipoMensaje = "PLAN" | "COMPROBANTE" | "RECORDATORIO" | "ESTADO_CUENTA";
export async function registrarWhatsapp(id: string, tipo: TipoMensaje, usuario_nombre?: string) {
  return (await axiosAuth.post(`${BASE}/${id}/whatsapp`, { tipo, usuario_nombre })).data;
}
export async function getReglas(storeId: string) {
  return (await axiosAuth.get<ReglasTienda>(`${BASE}/reglas/${storeId}`)).data;
}
export async function guardarReglas(
  storeId: string,
  reglas: ReglasAnticipo,
  usuario_nombre?: string,
) {
  return (
    await axiosAuth.put<ReglasTienda>(`${BASE}/reglas/${storeId}`, { ...reglas, usuario_nombre })
  ).data;
}
export async function getVendedoras() {
  return (await axiosAuth.get<Vendedora[]>(`${BASE}/vendedoras`)).data;
}
export async function getAlmacenes(tiendaId: string) {
  return (await axiosAuth.get<Almacen[]>(`${BASE}/almacenes`, { params: { tienda_id: tiendaId } }))
    .data;
}
export async function buscarCatalogo(params: {
  tienda_id: string;
  q?: string;
  almacen_id?: string;
  page?: number;
  limit?: number;
}) {
  return (await axiosAuth.get<CatalogoItem[]>(`${BASE}/catalogo`, { params })).data;
}
export async function buscarClientes(tiendaId: string, q: string) {
  return (
    await axiosAuth.get<ClienteBusqueda[]>(`${BASE}/clientes`, {
      params: { tienda_id: tiendaId, q },
    })
  ).data;
}
export async function getFinanzas(tiendaId: string) {
  return (
    await axiosAuth.get<FinanzasAnticipos>(`${BASE}/finanzas`, { params: { tienda_id: tiendaId } })
  ).data;
}
export async function getMetricas(tiendaId: string) {
  return (
    await axiosAuth.get<MetricasAnticipos>(`${BASE}/metricas`, { params: { tienda_id: tiendaId } })
  ).data;
}
export async function getFichaCliente(params: { telefono?: string; cliente_id?: string }) {
  return (await axiosAuth.get<FichaCliente>(`${BASE}/cliente`, { params })).data;
}
export async function getSaldoFavor(telefono: string) {
  return (await axiosAuth.get<SaldoFavor[]>(`${BASE}/saldo-favor`, { params: { telefono } })).data;
}
export async function usarSaldoFavor(body: {
  saldo_id: string;
  anticipo_id: string;
  monto: number;
  usuario_nombre?: string;
}) {
  return (await axiosAuth.post(`${BASE}/saldo-favor/usar`, body)).data;
}
export async function subirCaptura(file: File) {
  const form = new FormData();
  form.append("file", file);
  return (await axiosAuth.post<{ url: string }>(`${BASE}/captura`, form)).data.url;
}

// ---------- Link público del cliente (sin sesión) ----------

export async function getAnticipoPublico(token: string, signal?: AbortSignal) {
  return (await axios.get<AnticipoPublico>(publicPath(token), { withCredentials: false, signal }))
    .data;
}
export async function reportarAbonoPublico(
  token: string,
  input: {
    monto: number;
    metodo: "YAPE" | "PLIN" | "TRANSFERENCIA";
    n_operacion?: string;
    idempotency_key: string;
    file: File;
  },
) {
  const form = new FormData();
  form.append("monto", String(input.monto));
  form.append("metodo", input.metodo);
  if (input.n_operacion) form.append("n_operacion", input.n_operacion);
  form.append("idempotency_key", input.idempotency_key);
  form.append("file", input.file);
  return (
    await axios.post<{ numero: number | null; estado: EstadoAbono }>(
      `${publicPath(token)}/abonos`,
      form,
      {
        withCredentials: false,
      },
    )
  ).data;
}
export async function confirmarCompraPublica(
  token: string,
  body: { entrega: Entrega; doc?: string },
) {
  return (
    await axios.post<AnticipoPublico>(`${publicPath(token)}/confirmar`, body, {
      withCredentials: false,
    })
  ).data;
}
export async function getComprobantePublico(token: string, abonoId: string) {
  return (
    await axios.get<ComprobanteDoc>(`${publicPath(token)}/abonos/${abonoId}/comprobante`, {
      withCredentials: false,
    })
  ).data;
}

export function anticipoError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const message: unknown = error.response?.data?.message;
    if (Array.isArray(message)) return message.join(". ");
    if (typeof message === "string") return message;
    if (error.response?.status === 403) return "No tienes permiso para esta acción.";
  }
  return error instanceof Error
    ? error.message
    : "No se pudo completar la acción. Intenta de nuevo.";
}
