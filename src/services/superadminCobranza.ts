import axiosAuth from "@/lib/axiosAuth";
import { argsDePaso } from "@/lib/superadmin/tokenDePaso";
import type {
  AdminFacturas,
  AvisoCobro,
  AvisosCliente,
  AvisosDeHoy,
  CanalAviso,
  FacturaSaas,
  FacturasCliente,
  FiltroFacturas,
} from "@/lib/superadmin/types";

// FEAT-37 T5-5 — facturas SaaS internas y recordatorios de cobro (solo superadmin, ms-subscription). Todo con axiosAuth.
// Cada escritura lleva un requestId: repetirlo devuelve lo mismo sin aplicar el cambio de nuevo.
// T5-8: anular y emitir están en `StepUpFilter.MONEY_ROUTES`: llevan `X-Step-Up` si hay un token de paso vigente (sin
// él, la llamada queda igual) y corren dentro de `useAccion`, que pide el código ante un 403 `STEP_UP_REQUIRED`.

const base = () => `${process.env.NEXT_PUBLIC_API_SUBS || "http://localhost:8081/api/v1"}/subscriptions/admin`;
const id = (valor: string) => encodeURIComponent(valor);

/** Tope de la página del backend (`page_size` 1–100). */
export const TOPE_PAGINA_FACTURAS = 100;

/** Una página de facturas de la red. Los totales («Por cobrar» y «Vencido») son de toda la red. */
export async function getFacturas(filtro: FiltroFacturas = {}): Promise<AdminFacturas> {
  const params: Record<string, string | number> = {};
  if (filtro.status) params.status = filtro.status;
  if (filtro.page) params.page = filtro.page;
  if (filtro.pageSize) params.page_size = filtro.pageSize;
  const { data } = await axiosAuth.get(`${base()}/invoices`, { params });
  return data;
}

/**
 * Todas las facturas de un estado (para el Excel), de a 100 por página. Corta en `maxPaginas` para no quedar pidiendo sin
 * fin si el total cambia mientras se lee.
 */
export async function getTodasLasFacturas(status: FiltroFacturas["status"], maxPaginas = 50): Promise<FacturaSaas[]> {
  const todas: FacturaSaas[] = [];
  for (let page = 1; page <= maxPaginas; page++) {
    const respuesta = await getFacturas({ status, page, pageSize: TOPE_PAGINA_FACTURAS });
    todas.push(...respuesta.data);
    if (respuesta.data.length < TOPE_PAGINA_FACTURAS || todas.length >= respuesta.meta.total) break;
  }
  return todas;
}

/** Las facturas de un cliente (dueño), sin paginar. Un dueño sin facturas = lista vacía. */
export async function getFacturasCliente(userId: string): Promise<FacturasCliente> {
  const { data } = await axiosAuth.get(`${base()}/clients/${id(userId)}/invoices`);
  return data;
}

/** Anula una factura PENDING (o vencida). 409 INVOICE_VOID, INVOICE_PAID, SUNAT_ISSUED, INVOICES_DISABLED o REQUEST_ID_REUSED. */
export async function anularFactura(invoiceId: string, body: { requestId: string; reason: string }): Promise<FacturaSaas> {
  const { data } = await axiosAuth.post(`${base()}/invoices/${id(invoiceId)}/void`, body, ...argsDePaso());
  return data;
}

/**
 * T5-5b: emite (o reintenta) a mano el comprobante SUNAT de una factura pagada. Responde la factura como quedó: un 200 puede
 * traerla en MISSING_DATA o REJECTED. 409 SUNAT_MODE_OFF, INVOICES_DISABLED, INVOICE_NOT_PAID, INVOICE_BUSY,
 * SUNAT_ALREADY_ACCEPTED, SUNAT_ALREADY_SENT, SUNAT_SERIES_NOT_CONFIGURED o REQUEST_ID_REUSED; 404 NOT_FOUND.
 */
export async function emitirFactura(invoiceId: string, body: { requestId: string }): Promise<FacturaSaas> {
  const { data } = await axiosAuth.post(`${base()}/invoices/${id(invoiceId)}/emit`, body, ...argsDePaso());
  return data;
}

/** «Cobranza de hoy»: los avisos cuya ventana incluye hoy, en cualquier estado, los abiertos primero. */
export async function getAvisosDeHoy(): Promise<AvisosDeHoy> {
  const { data } = await axiosAuth.get(`${base()}/billing-reminders/today`);
  return data;
}

/** Los avisos del ciclo actual de cada suscripción del cliente (dueño). */
export async function getAvisosCliente(userId: string): Promise<AvisosCliente> {
  const { data } = await axiosAuth.get(`${base()}/clients/${id(userId)}/billing-reminders`);
  return data;
}

/** «Marcar avisado» (WhatsApp, teléfono u otro, con una nota opcional). 409 ALREADY_MARKED o REQUEST_ID_REUSED. */
export async function marcarAvisado(
  reminderId: string,
  body: { requestId: string; channel: CanalAviso; note: string | null },
): Promise<AvisoCobro> {
  const { data } = await axiosAuth.post(`${base()}/billing-reminders/${id(reminderId)}/mark`, body);
  return data;
}
