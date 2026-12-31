import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import { LINK_CHANNEL_PARAM } from "./liveLinks";
import type {
  LiveAdminBag,
  LiveAgreement,
  LiveBagConfig,
  LiveBagView,
  LiveCheckout,
  LiveCheckoutSnapshot,
  LiveConfig,
  LiveConsoleData,
  LiveCustomer,
  LiveProduct,
  LiveProductContentDetail,
  LivePublicData,
  LivePurchaseInput,
  LiveQuote,
  LiveQuoteInput,
  LiveReservation,
  LiveSeller,
  LiveSellerInput,
  LiveSellerSales,
  LiveSellersData,
  LiveSession,
  LiveShippingOptions,
  LiveWarehouses,
  LivePromoOverview,
} from "./types";

const BASE = `${GATEWAY.ventas}/live`;
const adminPath = (storeId: string) => `${BASE}/stores/${encodeURIComponent(storeId)}`;
const publicPath = (storeId: string) => `${BASE}/public/${encodeURIComponent(storeId)}`;
const anonymousOptions = (visitor: string) => ({
  timeout: 20000,
  withCredentials: false,
  headers: { "X-Live-Visitor": visitor },
});

/** An anonymous device credential; it is never a phone number or a customer ID. */
export function liveVisitorToken(storeId: string): string {
  const key = `powip:live:visitor:v1:${storeId}`;
  const access = new URLSearchParams(window.location.hash.slice(1)).get("access");
  const imported = access && /^[A-Za-z0-9_-]{43}$/.test(access) ? access : null;
  if (access)
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  try {
    if (imported) {
      localStorage.setItem(key, imported);
      return imported;
    }
    const token = localStorage.getItem(key);
    if (token && (/^[a-f0-9-]{36}$/.test(token) || /^[A-Za-z0-9_-]{43}$/.test(token))) return token;
    const created = crypto.randomUUID();
    localStorage.setItem(key, created);
    return created;
  } catch {
    return imported ?? crypto.randomUUID();
  }
}
export async function getLiveConsole(storeId: string, signal?: AbortSignal) {
  return (
    await axiosAuth.get<LiveConsoleData | import("./types").LiveReviewConsoleData>(
      `${adminPath(storeId)}/console`,
      { signal },
    )
  ).data;
}
export async function getLiveCatalog(storeId: string, search = "", signal?: AbortSignal) {
  return (
    await axiosAuth.get<{
      products: LiveProduct[];
      /** FEAT-33 A10: almacén de la tienda del que sale el stock. */
      inventory?: { id: string; name: string };
      serverNow: string;
    }>(`${adminPath(storeId)}/catalog`, { params: { search }, signal })
  ).data;
}
/** Promociones de la empresa y si entran o no al live (y por qué). */
export async function getLivePromos(storeId: string, signal?: AbortSignal) {
  return (await axiosAuth.get<{ promos: LivePromoOverview[] }>(`${adminPath(storeId)}/promos`, { signal })).data.promos;
}
/** Almacenes activos que el admin puede elegir para los pedidos del live, y cuál se usa hoy. */
export async function getLiveWarehouses(storeId: string, signal?: AbortSignal) {
  return (await axiosAuth.get<LiveWarehouses>(`${adminPath(storeId)}/warehouses`, { signal })).data;
}
/** FEAT-33 A10: la tienda no tiene un único almacén activo; la pantalla ofrece ir a Inventario. */
export function isLiveWarehouseRequired(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.data?.code === "LIVE_WAREHOUSE_REQUIRED";
}
/** FEAT-33 B2: varias variantes con un solo precio live y un solo máximo (todo o nada). */
export async function updateLiveProducts(
  storeId: string,
  input: {
    variantIds: string[];
    livePrice?: number;
    maxPerCustomer?: number | null;
    enabled?: boolean;
  },
) {
  return (
    await axiosAuth.put<{ products: LiveProduct[]; serverNow: string }>(
      `${adminPath(storeId)}/products`,
      input,
    )
  ).data;
}
export async function updateLiveConfig(
  storeId: string,
  input: Partial<Omit<LiveConfig, "bag">> & { bag?: Partial<LiveBagConfig> },
) {
  return (
    await axiosAuth.patch<{ config: LiveConfig; serverNow: string }>(
      `${adminPath(storeId)}/config`,
      input,
    )
  ).data;
}
/** FEAT-33 B5: logo del catálogo (el servidor revisa tipo, peso y que sea cuadrado). */
export async function uploadLiveLogo(storeId: string, file: File) {
  const body = new FormData();
  body.append("file", file);
  return (
    await axiosAuth.post<{ config: LiveConfig; serverNow: string }>(
      `${adminPath(storeId)}/appearance/logo`,
      body,
    )
  ).data;
}
export async function removeLiveLogo(storeId: string) {
  return (
    await axiosAuth.delete<{ config: LiveConfig; serverNow: string }>(
      `${adminPath(storeId)}/appearance/logo`,
    )
  ).data;
}
export async function updateLiveSession(storeId: string, input: Partial<LiveSession>) {
  return (
    await axiosAuth.patch<{ session: LiveSession; serverNow: string }>(
      `${adminPath(storeId)}/session`,
      input,
    )
  ).data;
}
export async function updateLiveProduct(
  storeId: string,
  variantId: string,
  input: Partial<LiveProduct>,
) {
  return (
    await axiosAuth.put<{ products: LiveProduct[]; serverNow: string }>(
      `${adminPath(storeId)}/products/${encodeURIComponent(variantId)}`,
      input,
    )
  ).data;
}
/**
 * FEAT-32 M7 — qué variantes de un producto están publicadas en el live de la tienda (ficha › Canales). JWT;
 * 403 si el rol no lee Live o la tienda no es de la empresa (la ficha muestra entonces «Se maneja en Live»).
 */
export async function getLiveProductsStatus(storeId: string, variantIds: string[], signal?: AbortSignal) {
  const { data } = await axiosAuth.post<{ enabledVariantIds: string[] }>(
    `${adminPath(storeId)}/products/status`,
    { variantIds: variantIds.slice(0, 500) },
    { signal },
  );
  if (!data || !Array.isArray(data.enabledVariantIds))
    throw new Error("No se pudo leer el estado del live.");
  return data;
}
export async function releaseLiveReservation(storeId: string, id: string) {
  await axiosAuth.post(`${adminPath(storeId)}/reservations/${encodeURIComponent(id)}/release`, {});
}
export async function saveLiveTrustedCustomer(storeId: string, clientId: string) {
  await axiosAuth.put(
    `${adminPath(storeId)}/trusted-customers/${encodeURIComponent(clientId)}`,
    {},
  );
}
/** FEAT-33 D3: marca de confianza un WhatsApp aunque todavía no haya entrado al live. */
export async function addLiveTrustedCustomer(storeId: string, input: { name: string; phone: string }) {
  return (
    await axiosAuth.post<{ customer: { id: string; name: string; phone: string } }>(
      `${adminPath(storeId)}/trusted-customers`,
      input,
    )
  ).data;
}
export async function removeLiveTrustedCustomer(storeId: string, clientId: string) {
  await axiosAuth.delete(`${adminPath(storeId)}/trusted-customers/${encodeURIComponent(clientId)}`);
}
export async function getPublicLive(storeId: string, visitor: string, signal?: AbortSignal) {
  const data = (
    await axios.get<LivePublicData>(publicPath(storeId), {
      ...anonymousOptions(visitor),
      ...(signal ? { signal } : {}),
      params: liveCatalogParams(),
    })
  ).data;
  rememberCreatorLive(!!data.creatorLive);
  return data;
}
/** FEAT-33 C2: con el link de una creadora (`?a=`/`?v=`) el catálogo trae solo sus productos. */
function liveCatalogParams() {
  const entry = liveEntryContext();
  return {
    channel: entry.channel,
    ...(entry.advisorCode ? { a: entry.advisorCode } : {}),
    ...(entry.sellerCode ? { v: entry.sellerCode } : {}),
  };
}

/* FEAT-33 L5a (C1/C2): vendedores por comisión. */
const sellersPath = (storeId: string) => `${adminPath(storeId)}/sellers`;
export async function getLiveSellers(storeId: string) {
  return (await axiosAuth.get<LiveSellersData>(sellersPath(storeId))).data;
}
export async function createLiveSeller(storeId: string, input: LiveSellerInput) {
  return (await axiosAuth.post<LiveSeller>(sellersPath(storeId), input)).data;
}
export async function updateLiveSellerAgreement(storeId: string, sellerId: string, agreement: LiveAgreement) {
  return (
    await axiosAuth.put<LiveSeller>(`${sellersPath(storeId)}/${encodeURIComponent(sellerId)}/agreement`, agreement)
  ).data;
}
export async function updateLiveSellerProducts(storeId: string, sellerId: string, productIds: string[]) {
  return (
    await axiosAuth.put<LiveSeller>(`${sellersPath(storeId)}/${encodeURIComponent(sellerId)}/products`, {
      productIds,
    })
  ).data;
}
export async function getLiveSellerSales(storeId: string, sellerId: string) {
  return (
    await axiosAuth.get<LiveSellerSales>(`${sellersPath(storeId)}/${encodeURIComponent(sellerId)}/sales`)
  ).data;
}
export async function payLiveSellerCommission(
  storeId: string,
  sellerId: string,
  input: { amount: number; note?: string },
) {
  return (
    await axiosAuth.post<LiveSeller>(`${sellersPath(storeId)}/${encodeURIComponent(sellerId)}/payouts`, input)
  ).data;
}
export async function updateLiveSeller(
  storeId: string,
  sellerId: string,
  input: { email?: string; phone?: string; social?: string; name?: string; status?: "ACTIVE" | "REMOVED" },
) {
  return (await axiosAuth.patch<LiveSeller>(`${sellersPath(storeId)}/${encodeURIComponent(sellerId)}`, input)).data;
}
/** L5b: enlace de invitación (7 días) o de restablecer (1 hora). El token llega una sola vez. */
export async function issueLiveSellerLink(storeId: string, sellerId: string, kind: "invite" | "reset") {
  return (
    await axiosAuth.post<{
      token: string;
      kind: "INVITE" | "RESET";
      expiresAt: string;
      email?: { sent: boolean; mode: string; to: string };
    }>(
      `${sellersPath(storeId)}/${encodeURIComponent(sellerId)}/access/${kind}`,
    )
  ).data;
}
export async function changeLiveSellerAccess(
  storeId: string,
  sellerId: string,
  action: "pause" | "resume" | "unlock" | "remove",
) {
  const path = `${sellersPath(storeId)}/${encodeURIComponent(sellerId)}/access`;
  return (
    action === "remove"
      ? await axiosAuth.delete<{ access: null }>(path)
      : await axiosAuth.post<{ access: import("./types").LiveSellerAccess }>(`${path}/${action}`)
  ).data;
}
export async function updateLiveSuggestedAgreement(
  storeId: string,
  agreement: LiveAgreement,
  discountBearer?: import("./types").LiveDiscountBearer,
) {
  return (
    await axiosAuth.put<{ suggestedAgreement: LiveAgreement; discountBearer?: import("./types").LiveDiscountBearer }>(
      `${sellersPath(storeId)}/suggested-agreement`,
      discountBearer ? { ...agreement, discountBearer } : agreement,
    )
  ).data;
}
/** Punto 17: quién arma los packs de las creadoras (y, con límites, cuánto pueden bajar del precio live). */
export async function updateLiveCreatorPacks(
  storeId: string,
  config: import("./types").LiveCreatorPacksConfig,
) {
  return (
    await axiosAuth.put<{ creatorPacks: import("./types").LiveCreatorPacksConfig }>(
      `${sellersPath(storeId)}/creator-packs`,
      config,
    )
  ).data;
}
/**
 * FEAT-32 M7 — detalle del producto en la vitrina (fotos, descripciones y características), al abrir «Ver
 * detalle»; nunca en el polling. 404 si no está en la vitrina, 503 si ms-products no responde.
 */
export async function getPublicLiveProductContent(
  storeId: string,
  visitor: string,
  productId: string,
  signal?: AbortSignal,
) {
  return (
    await axios.get<LiveProductContentDetail>(
      `${publicPath(storeId)}/products/${encodeURIComponent(productId)}/content`,
      {
        ...anonymousOptions(visitor),
        ...(signal ? { signal } : {}),
        params: { channel: liveEntryContext().channel },
      },
    )
  ).data;
}
export async function reserveLiveProduct(
  storeId: string,
  visitor: string,
  input: {
    variantId: string;
    quantity: number;
    customer: LiveCustomer;
    idempotencyKey: string;
    /** Punto 15: pack «a elegir»: variante elegida por prenda (mismo `packChoice` de las ventas normales). */
    packChoice?: { slot: number; variantId: string; quantity: number }[];
  },
) {
  return (
    await axios.post<{ reservation: LiveReservation; serverNow: string }>(
      `${publicPath(storeId)}/reservations`,
      // FEAT-33 C5: con el código del link, el servidor sabe si es el live de la creadora.
      { ...input, ...liveEntryContext() },
      anonymousOptions(visitor),
    )
  ).data;
}
export async function removePublicLiveReservation(storeId: string, visitor: string, id: string) {
  await axios.delete(
    `${publicPath(storeId)}/reservations/${encodeURIComponent(id)}`,
    anonymousOptions(visitor),
  );
}
export async function quoteLivePurchase(storeId: string, visitor: string, input: LiveQuoteInput) {
  const cleaned = cleanPurchase(input);
  const quote = {
    ...liveEntryContext(),
    items: cleaned.items,
    reservationIds: cleaned.reservationIds,
    customer: cleaned.customer,
    delivery: cleaned.delivery,
    receipt: cleaned.receipt,
    ...(cleaned.payMode ? { payMode: cleaned.payMode } : {}),
  };
  return (
    await axios.post<LiveQuote>(`${publicPath(storeId)}/quote`, quote, anonymousOptions(visitor))
  ).data;
}
/**
 * FEAT-39 T3c: domicilio y agencias de un destino con lo que cobra la regla de la tienda (precio de lista: «gratis desde»
 * lo muestra la cotización).
 */
export async function liveShippingOptions(
  storeId: string,
  visitor: string,
  destination: { department: string; province: string; district: string },
) {
  const { channel } = liveEntryContext();
  return (
    await axios.get<LiveShippingOptions>(`${publicPath(storeId)}/shipping-options`, {
      ...anonymousOptions(visitor),
      params: { channel, ...destination },
    })
  ).data;
}
export async function checkoutLivePurchase(
  storeId: string,
  visitor: string,
  input: LivePurchaseInput,
) {
  return (
    await axios.post<LiveCheckout>(
      `${publicPath(storeId)}/checkout`,
      cleanPurchase(input),
      anonymousOptions(visitor),
    )
  ).data;
}
const moneyFormatter = new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" });
export const liveMoney = (amount: number) => moneyFormatter.format(Number(amount) || 0);
export function liveOrderLabel(status?: string | null): string | null {
  const labels: Record<string, string> = {
    INCOMPLETE: "Datos por completar",
    PREVENTA: "Pedido registrado",
    PENDIENTE: "Pedido pendiente",
    PREPARADO: "Pedido preparado",
    LLAMADO: "El negocio está coordinando la entrega",
    ASIGNADO_A_GUIA: "Pedido listo para envío",
    EN_ENVIO: "Pedido en envío",
    DESPACHADO: "Pedido despachado",
    EN_RETORNO: "Tu pedido está volviendo a la tienda",
    DEVUELTO_POR_RESOLVER: "Tu pedido volvió a la tienda",
    ENTREGADO: "Pedido entregado",
    ANULADO: "Pedido anulado",
    PAGADO: "Pedido pagado",
  };
  return status && Object.hasOwn(labels, status) ? labels[status] : null;
}
export function liveError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT")
      return "La respuesta está tardando demasiado. No confirmamos el resultado. Actualiza el estado o reintenta la misma acción; no inicies otra compra ni repitas el pago.";
    if (error.response?.data?.code === "DELIVERY_REVIEW_REQUIRED")
      return "La dirección de entrega no coincide con la registrada para este comprador. Revisa la dirección y la ubicación. Si quieres recibir en otra dirección, contacta al negocio para actualizarla antes de pagar con Yape.";
    if (error.response?.data?.code === "CUSTOMER_REVIEW_REQUIRED")
      return "Revisa nombre completo o razón social, WhatsApp y DNI/RUC. Deben corresponder al mismo comprador. Corrige los datos y vuelve a intentar. Contacta al negocio antes de pagar si ya son correctos.";
    const message: unknown = error.response?.data?.message;
    if (typeof message === "string") return message;
    if (Array.isArray(message))
      return message.filter((value) => typeof value === "string").join(". ");
    if (error.response?.status === 403) return "No tienes permiso para realizar esta acción.";
    if (!error.response) return "No se pudo conectar. Comprueba tu conexión y vuelve a intentar.";
  }
  return error instanceof Error
    ? error.message
    : "No se pudo completar la operación. Intenta nuevamente.";
}

export function isLiveReadDenied(error: unknown): boolean {
  return axios.isAxiosError(error) && [401, 403, 404].includes(error.response?.status ?? 0);
}

export function isLiveCustomerReviewRequired(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.data?.code === "CUSTOMER_REVIEW_REQUIRED";
}

export function isLiveDeliveryReviewRequired(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.data?.code === "DELIVERY_REVIEW_REQUIRED";
}

export function liveAdminError(error: unknown): string {
  if (isLiveDeliveryReviewRequired(error))
    return "La entrega de esta compra requiere revisión. Confirma con el cliente la dirección y ubicación antes de continuar con el pago.";
  if (axios.isAxiosError(error) && error.response?.data?.code === "CUSTOMER_REVIEW_REQUIRED")
    return "Los datos del cliente o de entrega requieren revisión antes de confirmar el pedido. Revisa el caso con el cliente; no apruebes otro pago para resolverlo.";
  return liveError(error);
}
export function isLiveQuoteConflict(error: unknown): boolean {
  return (
    axios.isAxiosError(error) &&
    error.response?.status === 409 &&
    ["PRICE_CHANGED", "QUOTE_EXPIRED", "QUOTE_MISMATCH"].includes(error.response?.data?.code)
  );
}

export const platformNames = {
  TIKTOK: "TikTok",
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  YOUTUBE: "YouTube",
} as const;
export function safeLiveUrl(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

export async function createLivePaymentLink(storeId: string, reservationId: string) {
  return (
    await axiosAuth.post<{ url: string; serverNow: string }>(
      `${adminPath(storeId)}/reservations/${encodeURIComponent(reservationId)}/payment-link`,
      {},
    )
  ).data;
}

/** Punto 18: bolsas abiertas del negocio (Apartados › Bolsas abiertas). */
export async function getLiveBags(storeId: string, signal?: AbortSignal) {
  return (
    await axiosAuth.get<{ bags: LiveAdminBag[]; serverNow: string }>(`${adminPath(storeId)}/bags`, { signal })
  ).data;
}
/** Cierra la bolsa y la pasa a despacho; si falta plata, el servidor deja el link de pago. */
export async function closeLiveBag(storeId: string, bagId: string) {
  return (
    await axiosAuth.post<{ bag: LiveBagView; serverNow: string }>(
      `${adminPath(storeId)}/bags/${encodeURIComponent(bagId)}/close`,
      {},
    )
  ).data;
}
/** Link del pedido del cliente (`/p/<token>`) para que pague lo que falta de su bolsa. */
export async function liveBagPaymentLink(storeId: string, bagId: string) {
  return (
    await axiosAuth.post<{ url: string; due: number }>(
      `${adminPath(storeId)}/bags/${encodeURIComponent(bagId)}/payment-link`,
      {},
    )
  ).data;
}
/**
 * Punto 18: el cliente pide su envío desde el link del pedido. Con saldo, devuelve un cobro de Yape
 * (`checkout`) y la bolsa se cierra cuando manda el comprobante; sin saldo, se cierra de una vez.
 */
export async function shipLiveBag(token: string) {
  return (
    await axios.post<{ bag: LiveBagView; checkout: LiveCheckoutSnapshot | null; serverNow: string }>(
      `${BASE}/orders/${encodeURIComponent(token)}/bag/ship`,
      {},
      { timeout: 20000, withCredentials: false },
    )
  ).data;
}

function cleanPurchase<T extends LiveQuoteInput>(input: T): T {
  return {
    ...input,
    ...liveEntryContext(),
    customer: {
      ...input.customer,
      name: input.customer.name.trim(),
      phone: input.customer.phone.replace(/\D/g, ""),
      socialUsername: input.customer.socialUsername?.trim() || undefined,
    },
    delivery: Object.fromEntries(
      Object.entries(input.delivery)
        .filter(([, value]) => value !== "" && value !== undefined)
        .map(([key, value]) => [key, typeof value === "string" ? value.trim() : value]),
    ) as LivePurchaseInput["delivery"],
    receipt:
      input.receipt.type === "BOLETA"
        ? { type: "BOLETA", ...(input.receipt.dni ? { dni: input.receipt.dni.trim() } : {}) }
        : {
            ...input.receipt,
            ruc: input.receipt.ruc?.trim(),
            businessName: input.receipt.businessName?.trim(),
          },
  };
}

export async function getLiveYapeConfig(storeId: string) {
  return (
    await axiosAuth.get<{
      config: import("./types").LiveYapeConfig;
      serverNow: string;
    }>(`${adminPath(storeId)}/yape`)
  ).data;
}
export async function updateLiveYapeConfig(
  storeId: string,
  input: Omit<import("./types").LiveYapeConfig, "qrUrl">,
) {
  return (
    await axiosAuth.put<{
      config: import("./types").LiveYapeConfig;
      serverNow: string;
    }>(`${adminPath(storeId)}/yape`, input)
  ).data;
}
export function validateLivePaymentImage(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("Selecciona una imagen JPG, PNG o WebP.");
  if (file.size <= 0 || file.size > 5 * 1024 * 1024)
    throw new Error("La imagen debe pesar como máximo 5 MB y no estar vacía.");
}
export async function uploadLiveYapeQr(storeId: string, file: File) {
  validateLivePaymentImage(file);
  const body = new FormData();
  body.append("file", file);
  return (
    await axiosAuth.post<{
      config: import("./types").LiveYapeConfig;
      serverNow: string;
    }>(`${adminPath(storeId)}/yape/qr`, body)
  ).data;
}
export async function removeLiveYapeQr(storeId: string) {
  return (
    await axiosAuth.delete<{
      config: import("./types").LiveYapeConfig;
      serverNow: string;
    }>(`${adminPath(storeId)}/yape/qr`)
  ).data;
}
export async function getLiveCheckoutSnapshot(
  storeId: string,
  visitor: string,
  checkoutId: string,
  signal?: AbortSignal,
) {
  return (
    await axios.get<import("./types").LiveCheckoutSnapshot>(
      `${publicPath(storeId)}/checkouts/${encodeURIComponent(checkoutId)}`,
      { ...anonymousOptions(visitor), ...(signal ? { signal } : {}) },
    )
  ).data;
}
export async function uploadLiveYapeProof(
  storeId: string,
  visitor: string,
  checkoutId: string,
  input: {
    file?: File | null;
    operationNumber: string;
    idempotencyKey: string;
  },
  signal?: AbortSignal,
) {
  if (input.file) validateLivePaymentImage(input.file);
  const body = new FormData();
  if (input.file) body.append("file", input.file);
  body.append("operationNumber", input.operationNumber.trim());
  body.append("idempotencyKey", input.idempotencyKey);
  return (
    await axios.post<import("./types").LiveCheckoutSnapshot>(
      `${publicPath(storeId)}/checkouts/${encodeURIComponent(checkoutId)}/proof`,
      body,
      { ...anonymousOptions(visitor), signal },
    )
  ).data;
}
/** FEAT-33 D4: valida pagos Live el Administrador o quien tiene el permiso de Finanzas (igual que ms-ventas). */
export function canReviewLivePayments(
  user?: { role?: string | null; permissions?: readonly string[] | null } | null,
) {
  return (
    user?.role?.trim().toUpperCase() === "ADMINISTRADOR" ||
    Boolean(user?.permissions?.includes("VIEW_FINANCES"))
  );
}
/** FEAT-33 B1: la única cola de pagos es Finanzas › Pagos por validar, ya filtrada a POWIP Live y Link. */
export const LIVE_PAYMENTS_HREF = "/finanzas?tab=pagos&origen=live";
/** Sin `orderId` es la cola (solo lo que espera una decisión); con `orderId`, la historia de ese pedido. */
export async function getLiveYapeReviews(storeId: string, signal?: AbortSignal, orderId?: string) {
  return (
    await axiosAuth.get<{ reviews: import("./types").LiveYapeReview[]; serverNow: string }>(
      `${adminPath(storeId)}/yape/reviews`,
      orderId ? { signal, params: { orderId } } : { signal },
    )
  ).data;
}
export async function getLiveYapeReviewProof(
  storeId: string,
  checkoutId: string,
  signal?: AbortSignal,
) {
  return (
    await axiosAuth.get<{ url: string; expiresAt: string }>(
      `${adminPath(storeId)}/yape/reviews/${encodeURIComponent(checkoutId)}/proof`,
      { signal },
    )
  ).data;
}
export async function reviewLiveYapePayment(
  storeId: string,
  checkoutId: string,
  decision: "approve" | "reject" | "cancel",
  input: {
    operationNumber?: string;
    reason?: string;
    idempotencyKey: string;
    unitSelections?: { orderItemId: string; unitIds: string[] }[];
  },
) {
  return (
    await axiosAuth.post<import("./types").LiveCheckoutSnapshot>(
      `${adminPath(storeId)}/yape/reviews/${encodeURIComponent(checkoutId)}/${decision}`,
      input,
    )
  ).data;
}

export async function identifyLiveCustomer(
  storeId: string,
  visitor: string,
  customer: LiveCustomer,
) {
  return (
    await axios.post<{
      customer: LiveCustomer;
      delivery: import("./types").LiveDelivery | null;
      receipt: LivePurchaseInput["receipt"] | null;
    }>(`${publicPath(storeId)}/customer`, customer, anonymousOptions(visitor))
  ).data;
}
export async function resizeLiveReservation(
  storeId: string,
  visitor: string,
  id: string,
  quantity: number,
  idempotencyKey: string,
) {
  return (
    await axios.patch(
      `${publicPath(storeId)}/reservations/${encodeURIComponent(id)}`,
      { quantity, idempotencyKey },
      anonymousOptions(visitor),
    )
  ).data;
}
export function liveBuyerLabel(status?: string): string {
  return (
    (
      {
        CANCELLED: "Anulado",
        ANULADO: "Anulado",
        UNDER_REVIEW: "Validando tu pago",
        APPROVED: "Pago confirmado",
        REJECTED: "Pago no validado",
        EXPIRED: "Apartado vencido",
        REFUNDED: "Pago devuelto",
        REFUND_PENDING: "Devolución en proceso",
        CHARGEBACK: "Pago en revisión",
      } as Record<string, string>
    )[status || ""] || "Pendiente de pago"
  );
}

let creatorOnAir = false;
/** FEAT-33 C5: lo marca cada lectura del catálogo: la creadora del link está en vivo. */
export function rememberCreatorLive(onAir: boolean) {
  creatorOnAir = onAir;
}

export function liveEntryContext() {
  if (typeof window === "undefined") return { channel: "LIVE" as const };
  const query = new URLSearchParams(window.location.search);
  const advisorCode = query.get("a") || undefined;
  const sellerCode = query.get("v") || undefined;
  // FEAT-33 A12/D2: el link de asesora o creadora (…/live?a=CÓDIGO) y el formato viejo /catalogo son POWIP Link,
  // salvo que la creadora del link esté en vivo (C5): entonces es su live, con el precio live.
  // Punto 21: `?canal=link` lo agrega el redirect de /catalogo/{tienda} (sin código) para que el link viejo siga a precio normal.
  const link =
    window.location.pathname.startsWith("/catalogo") || query.has("a") || query.get(LINK_CHANNEL_PARAM) === "link";
  return {
    channel:
      link && !(creatorOnAir && (advisorCode || sellerCode)) ? ("WHATSAPP" as const) : ("LIVE" as const),
    advisorCode,
    sellerCode,
  };
}

export async function lookupLiveCustomer(
  storeId: string,
  visitor: string,
  phone: string,
): Promise<{ known: boolean; name: string | null }> {
  return (
    await axios.post(`${publicPath(storeId)}/customer/lookup`, { phone }, anonymousOptions(visitor))
  ).data;
}
