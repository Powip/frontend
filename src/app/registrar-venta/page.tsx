"use client";

import SaleUnitLifecycleActions from "@/components/registrar-venta/SaleUnitLifecycleActions";
import { OrderPaymentMethodPanel } from "@/components/registrar-venta/OrderPaymentMethodPanel";
import { AdvertisingAttributionSelect } from "@/components/advertising/v22/AttributionSelect";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ClipboardList,
  CreditCard,
  type LucideIcon,
  Package,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  User,
} from "lucide-react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { HeaderConfig } from "@/components/header/HeaderConfig";
import OrderReceiptModal from "@/components/modals/orderReceiptModal";
import PaymentVerificationModal from "@/components/modals/PaymentVerificationModal";
import SaleUnitSelection from "@/components/registrar-venta/SaleUnitSelection";
import { isHiddenPhoneOperation, PendingSaleRecovery, SaleAssignmentStatus } from "@/components/registrar-venta/SaleTrackingRecovery";
import { canCorrectTrackingRequest, getSaleUnits, isTracked, trackingError, type InventoryUnit } from "@/services/inventoryTrackingService";
import { persistSaleOperation, readSaleOperation, saleOperationKey, validateSaleUnits, type PendingSaleOperation } from "@/services/saleTrackingService";
import CartLines from "@/components/registrar-venta/CartLines";
import ProductSearchMatrix from "@/components/registrar-venta/ProductSearchMatrix";
import SalePackResults from "@/components/registrar-venta/SalePackResults";
import { addPackLine } from "@/lib/packs/salePack";
import { findPackForVariant, packTypeOf, type PackView } from "@/services/packsService";
import ChoosePackPicker from "@/components/registrar-venta/ChoosePackPicker";
import {
  addChosenPackLine,
  changePackChoice,
  isChooseLine,
  lineChoiceVariantIds,
  linesWithIncompleteChoice,
  loadedPackChoice,
  picksFromLine,
  type ChosenPack,
  type UnitPicks,
} from "@/lib/packs/choosePack";
import {
  hasSaleChannelSelection,
  SaleChannelField,
} from "@/components/registrar-venta/SaleChannelField";
import { SaleOriginField } from "@/components/registrar-venta/SaleOriginField";
import { BillingIssuerField } from "@/components/registrar-venta/BillingIssuerField";
import {
  chatHidesPhone,
  createSaleClient,
  crmSalePayload,
  findSaleClientByPhone,
  hiddenPhoneParams,
  keepHiddenPhone,
  linkSaleToConversation,
  parseCrmSaleContext,
  listSaleClients,
  pickWhatsappChannel,
  updateSaleClient,
  withHiddenPhone,
} from "@/components/registrar-venta/crmSaleContext";
import { isMaskedPhone, toLocalPhone } from "@/lib/crmPhone";
import { getConversationClient } from "@/services/crmService";
import SuggestionsPanel from "@/components/registrar-venta/SuggestionsPanel";
import SaleSuggestions from "@/components/registrar-venta/SaleSuggestions";
import SaleGiftLines from "@/components/registrar-venta/SaleGiftLines";
import SalePromoTotals from "@/components/registrar-venta/SalePromoTotals";
import BundleVariantPicker from "@/components/registrar-venta/BundleVariantPicker";
import { useSaleOrigin } from "@/components/registrar-venta/useSaleOrigin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { hasAdminAccess, isSuperadmin } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import { PacksProvider, usePacks } from "@/contexts/PacksContext";
import { DeliveryType, OrderType, type SalesChannel } from "@/enum/Order.enum";
import { ShalomAgencyField } from "@/components/shalom/ShalomAgencyField";
import { SecondAddressField } from "./SecondAddressField";
import {
  addressOf,
  destinationPayload,
  orderAddresses,
  secondAddressError,
  type AddressForm,
} from "./secondAddress";
import { PickupContactField } from "./PickupContactField";
import { pickupContactError, pickupContactForm, pickupContactPayload, type PickupContactForm } from "./pickupContact";
import type { ShalomAgencyOption } from "@/services/shalomService";
import { usePacksEngine } from "@/hooks/usePacksEngine";
import { useSaleEngine } from "@/hooks/useSaleEngine";
import { useSuggestedPrices } from "@/hooks/useSuggestedPrices";
import { useCompanyCouriers } from "@/hooks/useCompanyCouriers";
import { useShippingQuote } from "@/features/shipping/rules/useShippingQuote";
import { useSaleCouriers } from "@/features/shipping/rules/useSaleCouriers";
import {
  DELIVERY_TYPE_LABEL,
  MANUAL_SHIPPING_RULE,
  ZONE_LABEL,
  agencyNameOf,
  chargedFromQuote,
  deliveryOptionsOf,
  fallbackDeliveryMode,
  fallbackSaleCouriers,
  isShalomCourier,
  saleCourierSuffix,
  salePlaceKey,
  saleRegion,
  saleZoneOf,
  shippingNeedsAmount,
  type ShippingAmountNeed,
} from "@/features/shipping/rules/saleShipping";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { agenciaDe } from "@/components/guides-v23/PagadorControls";
import { EnvioOpciones } from "@/components/guides-v23/EnvioOpciones";
import { errorEnvio, fletePagaDe, modoDeRegla, modoGuardado, type EnvioModo } from "@/components/guides-v23/envioVenta";
import type { DeliveryMode, ShippingQuoteInput } from "@/features/shipping/types";
import SaleShippingBox from "@/features/shipping/rules/SaleShippingBox";
import type { Client, ClientType, DocumentType } from "@/interfaces/ICliente";
import type { CartItem, OrderHeader } from "@/interfaces/IOrder";
import type { BundleProductRef, GiftOption, Pack, VolumePack } from "@/interfaces/IPack";
import type { InventoryItemForSale } from "@/interfaces/IProduct";
import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import { tokenStore } from "@/lib/tokenStore";
import { cn } from "@/lib/utils";
import { fetchClientByPhone } from "@/services/clients.service";
import { getSaldoCliente, saldoQueEntra } from "@/services/saldoFavorService";
import { classifyClientQuery, cleanDocumentInput, cleanDocumentOnTypeChange, matchClientsByNameOrDocument, mergeClients } from "./clientLookup";
import { PhoneInput } from "@/components/shared/PhoneInput";
import { searchInventoryItems } from "@/services/inventoryItems.service";
import { fetchSaleContext } from "@/services/saleContextService";
import ubigeos from "@/utils/json/ubigeos.json";
import { districtLocalities } from "@/features/shipping/ubigeo";
import { bumpProductFrequency, getProductFrequencies } from "@/utils/productFrequency";
import { DEFAULT_SALES_CHANNELS } from "@/utils/salesChannels";
import { resolveBundleVariant } from "@/utils/resolveBundleVariant";
import { linesSignature, orderLinesLockReason } from "@/utils/orderLinesLock";
import { isCcConfirmableCod } from "@/utils/customerServiceOrderAccess";
import { buildOrderItem, getOrderItemPricing, loadedPromoTrace } from "./orderItemPricing";
import { linesWithoutSku } from "./saleEnginePricing";
import { VerifyIdentityButton } from "@/app/facturacion/components/VerifyIdentityButton";
import { isIdentityAutoLookupEnabled } from "@/features/identity-lookup/utils/identity-auto-lookup.util";
import {
  isClientDocumentRequired,
  validateClientDocument,
  validateClientEmail,
} from "./clientDocumentValidation";
import {
  buildClientUpdatePayload,
  clientToFormFields,
  INVALID_GOOGLE_MAPS_LINK,
  getClientDataIssues,
  INCOMPLETE_FIELD_LABELS,
  normalizeGoogleMapsUrl,
  splitOrderClientChanges,
} from "./clientForm";
import { clientCreateErrorMessage, clientSaveErrorMessage } from "./clientSaveError";
import {
  resolvePaymentProofTarget,
  type ProofPayment,
  type SavedOrderProof,
} from "./paymentProofTarget";

import {
  confirmCommercialLead,
  getCommercialLead,
  getCommercialLeadCapabilities,
  getCommercialLeadConfirmationCapabilities,
  getCommercialLeadContext,
  commercialLeadError,
} from "@/services/commercialLeadsService";
import { getLeadPayments } from "@/services/leadPaymentsService";
import type { LeadPayment } from "@/types/leadPayments";
import type { LeadDetail, ConfirmCommercialLeadInput } from "@/types/leads";
import { extractLatLngFromGoogleMapsUrl } from "@/lib/googleMapsCoords";
import { proofDuplicateMessage, useOperationCheck } from "@/lib/paymentProofDuplicate";
import { nroOperacionValido } from "@/lib/validarPagos";
import ProofDropzone from "@/components/modals/ProofDropzone";
import { usePaymentProofPolicy } from "@/hooks/usePaymentProofPolicy";
import { orderMethodLabel } from "@/utils/paymentMethodLabel";
import { cuentaLabel, cuentasActivasDe, cuentasDePagoService } from "@/services/cuentasDePagoService";
import {
  commercialLeadHref,
  notifyCommercialChange,
} from "@/utils/commercialOrders";

type ClientSearchState = "idle" | "found" | "not_found" | "error";

/* FEAT-39 T6 (6.1, 6.2): valores especiales de «Método de envío». */
const OTHER_COURIER = "OTROS";
/** «Retira en la tienda (sin envío)»: tipo de entrega RETIRO_TIENDA, sin courier. */
const PICKUP_OPTION = "RETIRO_TIENDA";

/** 6.5 (D-B): qué falta para registrar cuando el envío cobrado se tiene que escribir a mano. */
const SHIPPING_NEED_MESSAGE: Record<ShippingAmountNeed, string> = {
  NO_ENVIO: "La regla de envío no envía a este destino: elige otro courier o escribe el monto a mano",
  POR_COORDINAR: "Escribe el envío cobrado al cliente (la regla dice «por coordinar»)",
  ERROR: "Escribe el envío cobrado al cliente (no se pudo calcular el envío)",
};

/** 6.2: los tipos de entrega del courier que el pedido admite (uno sin entrega propia no admite agencia). */
// Métodos que exigen Nº de operación y captura (todo menos efectivo, contraentrega y POS).
const PAYMENT_METHODS_WITH_PROOF = ["YAPE", "PLIN", "TRANSFERENCIA", "BCP", "BANCO_NACION"];

/** Misma regla de siempre para la captura: JPG, PNG, WEBP o PDF, hasta 5 MB. Avisa con un toast si no sirve. */
function validateSaleProofFile(file: File): boolean {
  if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type)) {
    toast.error("Tipo de archivo no permitido. Use JPG, PNG, WEBP o PDF.");
    return false;
  }
  if (file.size > 5 * 1024 * 1024) {
    toast.error("El archivo es muy grande. Máximo 5MB.");
    return false;
  }
  return true;
}

function deliveryChoicesOf(mode: DeliveryMode, agencyAllowed: boolean): DeliveryType[] {
  const options = deliveryOptionsOf(mode).filter((type) => agencyAllowed || type !== DeliveryType.PUNTO_EXTERNO);
  return options.length ? options : [DeliveryType.DOMICILIO];
}

const CustomerServiceModal = dynamic(
  () => import("@/components/modals/CustomerServiceModal"),
  { ssr: false },
);

const TONE_CLASSES = {
  violet: "bg-primary/10 text-primary dark:bg-primary/15",
  green: "bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300",
  amber: "bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300",
} as const;

function SectionTitle({
  icon: Icon,
  tone = "violet",
  hint,
  children,
}: {
  icon: LucideIcon;
  tone?: keyof typeof TONE_CLASSES;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${TONE_CLASSES[tone]}`}
      >
        <Icon className="h-[17px] w-[17px]" />
      </span>
      <div>
        <div className="font-bold">{children}</div>
        {hint && <div className="text-xs font-normal text-muted-foreground">{hint}</div>}
      </div>
    </div>
  );
}

function Disclosure({
  label,
  children,
  forceOpen = false,
}: {
  label: string;
  children: React.ReactNode;
  /** Keeps the content visible, e.g. while a field inside has an error. */
  forceOpen?: boolean;
}) {
  const [isOpen, setOpen] = useState(false);
  const open = isOpen || forceOpen;
  return (
    <div className="mt-3 border-t border-dashed pt-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 text-xs font-bold text-primary"
      >
        <ChevronDown className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`} />
        {label}
      </button>
      {open && (
        <div className="mt-3.5 space-y-3.5 animate-in fade-in slide-in-from-top-1">{children}</div>
      )}
    </div>
  );
}

/** Default: hoy + 24 hs, solo fecha (sin hora). */
function defaultScheduledDateValue(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** ISO (UTC) → valor para <input type="date"> en fecha local (sin hora). */
function isoToDateValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** La ficha, con la dirección del pedido en lugar de la suya (solo para comparar en pantalla). */
const withFirstAddress = (client: Client, address: AddressForm): Client => ({
  ...client,
  city: address.department,
  province: address.province,
  district: address.district,
  address: address.address,
  reference: address.reference,
  latitude: address.latitude ? Number(address.latitude) : (null as never),
  longitude: address.longitude ? Number(address.longitude) : (null as never),
  googleMapsUrl: address.googleMapsUrl,
});

/** Si el guardado cambia la dirección de la ficha, los pedidos anteriores se quedan con la que tenían. */
const keepingOrderAddresses = (changes: object) =>
  ["city", "province", "district", "address", "reference", "latitude", "longitude", "googleMapsUrl"].some((key) => key in changes)
    ? { keepOrderAddresses: true }
    : {};

const emptyClientForm = {
  fullName: "",
  phoneNumber: "",
  email: "",
  documentType: undefined as DocumentType | undefined,
  documentNumber: "",
  clientType: "TRADICIONAL" as ClientType,
  department: "",
  province: "",
  district: "",
  address: "",
  reference: "",
  latitude: "",
  longitude: "",
  googleMapsUrl: "",
};

function RegistrarVentaContent() {
  /* ---------------- Params ---------------- */
  const searchParams = useSearchParams();
  const router = useRouter();
  const orderId = searchParams.get("orderId");
  const leadId = searchParams.get("leadId");
  const [commercialLead, setCommercialLead] = useState<LeadDetail | null>(null);
  const [leadLoading, setLeadLoading] = useState(false);
  const [loadedLeadScope, setLoadedLeadScope] = useState("");
  const [leadError, setLeadError] = useState("");
  const [leadCurrency, setLeadCurrency] = useState("");
  const [leadCollectionCondition, setLeadCollectionCondition] = useState<
    "COD" | "PREPAID" | ""
  >("");
  const moneyPrefix = leadId ? leadCurrency || "Moneda" : "S/";
  const [leadPaymentRows, setLeadPaymentRows] = useState<LeadPayment[]>([]);
  const leadApproved = leadPaymentRows
    .filter((p) => p.status === "PAID" && p.currency === leadCurrency)
    .reduce((sum, p) => sum + Number(p.amount), 0);
  const leadPending = leadPaymentRows
    .filter((p) => p.status === "PENDING" && p.currency === leadCurrency)
    .reduce((sum, p) => sum + Number(p.amount), 0);
  const [leadAttemptFrozen, setLeadAttemptFrozen] = useState(false);
  const leadRequestRef = useRef(0);
  const leadAttemptRef = useRef<ConfirmCommercialLeadInput | null>(null);
  const isPromo = searchParams.get("isPromo") === "true";
  // A dónde volver tras actualizar (p. ej. Por Despachar al editar el tipo de
  // entrega para generar guía). Solo rutas internas: evita open redirects.
  const rawReturnTo = searchParams.get("returnTo");
  const returnTo =
    orderId &&
    rawReturnTo &&
    rawReturnTo.startsWith("/") &&
    !rawReturnTo.startsWith("//") &&
    !rawReturnTo.includes("\\")
      ? rawReturnTo
      : null;
  // Venta iniciada desde un chat del CRM (solo para pedidos nuevos y sin Lead).
  const crmCtx = useMemo(
    () => (orderId || leadId ? null : parseCrmSaleContext(searchParams)),
    [searchParams, orderId, leadId],
  );

  /* ---------------- Cliente ---------------- */
  const [clientFound, setClientFound] = useState<Client | null>(null);
  const [searchState, setSearchState] = useState<ClientSearchState>("idle");
  const [loadingClient, setLoadingClient] = useState(false);
  // Único campo de búsqueda: teléfono, nombre o DNI.
  const [clientQuery, setClientQuery] = useState("");
  const [clientMatches, setClientMatches] = useState<Client[]>([]);
  const [queryHint, setQueryHint] = useState("");
  const [originalClient, setOriginalClient] = useState<Client | null>(null);
  const [clientForm, setClientForm] = useState(emptyClientForm);
  // Último número que la persona escribió a mano: la búsqueda automática
  // en RENIEC/SUNAT solo corre para ese, no para el que llega precargado
  // (cliente encontrado, lead), así no gasta ni pisa el nombre guardado.
  const [typedDocumentNumber, setTypedDocumentNumber] = useState<string | null>(null);
  const [orderDeliveryAgency, setOrderDeliveryAgency] = useState("");
  // Segunda dirección del pedido (opcional) y cuál de las dos es el destino. Ventas lo decide aquí.
  const [secondAddress, setSecondAddress] = useState<AddressForm | null>(null);
  const [secondChosen, setSecondChosen] = useState(false);
  // Destino del envío: zona, cotización, agencia cercana y región salen de la dirección elegida.
  const destination: AddressForm = secondChosen && secondAddress ? secondAddress : addressOf(clientForm);
  // Segundo contacto del pedido; `null` = no hay.
  const [pickupContact, setPickupContact] = useState<PickupContactForm | null>(null);
  // `api_name` de la agencia Shalom elegida en el buscador (solo para marcarla en el selector).
  const [shalomAgencyApiName, setShalomAgencyApiName] = useState("");
  // `id_agencia` (ter_id) de la agencia elegida en el catálogo; se borra si se escribe el nombre a mano.
  const [shalomAgencyId, setShalomAgencyId] = useState("");
  // FEAT-39 T6 (6.3): el catálogo de agencias Shalom no cargó; la agencia se escribe a mano.
  const [shalomCatalogDown, setShalomCatalogDown] = useState(false);
  // FEAT-39 T6 (6.1): courier que se sacó porque no está habilitado en la tienda o el canal elegidos (venta nueva).
  const [courierDropped, setCourierDropped] = useState<string | null>(null);
  // FEAT-39 T6 (6.2): en un pedido sin entrega propia se eligió un courier que entrega en agencia y quedó a domicilio.
  const [agencyForcedHome, setAgencyForcedHome] = useState(false);
  const [clientErrors, setClientErrors] = useState<
    Partial<Record<keyof typeof emptyClientForm, string>>
  >({});
  const mapsLinkStatus = !clientForm.googleMapsUrl.trim()
    ? null
    : extractLatLngFromGoogleMapsUrl(clientForm.googleMapsUrl)
      ? "ok"
      : "unrecognized";

  const handleMapsLinkChange = (value: string) => {
    const coords = value.trim() ? extractLatLngFromGoogleMapsUrl(value) : null;
    setClientForm((prev) => ({
      ...prev,
      googleMapsUrl: value,
      ...(coords ? { latitude: String(coords.lat), longitude: String(coords.lng) } : {}),
    }));
    setClientErrors((prev) => (prev.googleMapsUrl ? { ...prev, googleMapsUrl: undefined } : prev));
  };

  /* ---------------- Productos ---------------- */
  const [productQuery, setProductQuery] = useState("");
  const [products, setProducts] = useState<InventoryItemForSale[]>([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [productsPage, setProductsPage] = useState(1);
  const [productsMeta, setProductsMeta] = useState<{
    total: number;
    totalPages: number;
  } | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [trackingLookupError, setTrackingLookupError] = useState("");
  const [trackingLookupRetry, setTrackingLookupRetry] = useState(0);
  const [pendingTrackedSale, setPendingTrackedSale] = useState<PendingSaleOperation | null>(null);
  const [productFrequencies, setProductFrequencies] = useState<Record<string, number>>({});

  /* ---------------- Detalles ---------------- */

  const [orderDetails, setOrderDetails] = useState({
    orderType: OrderType.VENTA as OrderType | undefined,
    salesChannel: undefined as SalesChannel | undefined,
    salesChannelId: undefined as string | undefined,
    closingChannel: undefined as SalesChannel | undefined,
    // FEAT-39 T6 (6.2): el tipo de entrega sale del método de envío; la venta nueva arranca sin tipo.
    deliveryType: undefined as DeliveryType | undefined,
    entregaEn: "DOMICILIO" as "DOMICILIO" | "SUCURSAL" | undefined,
    enviaPor: undefined as string | undefined,
    customerNotes: "",
  });
  const [salesRegion, setSalesRegion] = useState<"LIMA" | "PROVINCIA">("LIMA");
  // Edición: departamento y provincia con los que se cargó el pedido. Mientras no cambien, queda la región guardada.
  const [savedRegionPlace, setSavedRegionPlace] = useState<string | null>(null);

  /* ---------------- Programar envío ----------------
     Mismo mecanismo que "Reprogramar" en Pedidos (RescheduleDialog /
     handleRescheduleConfirm en PedidosContent.tsx): PATCH con
     `callbackAt` + `callStatus: "SCHEDULED"`. Acá se aplica automáticamente
     apenas se crea la orden — sin ese paso manual extra — para que el
     pedido no aparezca en "Por Despachar" de hoy sino recién ese día,
     marcado como Reprogramado. */
  const [scheduleDelivery, setScheduleDelivery] = useState(false);
  const [scheduledDeliveryDate, setScheduledDeliveryDate] = useState("");

  /* ---------------- Ubigeo Options ---------------- */
  const departmentOptions = useMemo(() => {
    return (ubigeos[0] as any).departments.map((d: any) => ({
      value: d.name,
      label: d.name,
    }));
  }, []);

  const provinceOptions = useMemo(() => {
    const dept = (ubigeos[0] as any).departments.find((d: any) => d.name === clientForm.department);
    return (dept?.provinces || []).map((p: any) => ({
      value: p.name,
      label: p.name,
    }));
  }, [clientForm.department]);

  const districtOptions = useMemo(() => {
    const dept = (ubigeos[0] as any).departments.find((d: any) => d.name === clientForm.department);
    const prov = dept?.provinces.find((p: any) => p.name === clientForm.province);
    // «Chosica» se elige aparte (el courier la nombra así); zonas, tarifas y la guía la cuentan como Lurigancho.
    const localities = prov ? districtLocalities(clientForm.department, clientForm.province) : [];
    return [...(prov?.districts || []), ...localities]
      .sort((a: string, b: string) => a.localeCompare(b, "es"))
      .map((dist: string) => ({
        value: dist,
        label: localities.includes(dist) ? `${dist} (Lurigancho)` : dist,
      }));
  }, [clientForm.department, clientForm.province]);

  /* ---------------- Pago ---------------- */
  const [paymentMethod, setPaymentMethod] = useState("");
  const [shippingTotal, setShippingTotal] = useState(0);
  const [shippingTotalDisplay, setShippingTotalDisplay] = useState(""); // Para manejar input con decimales
  // FEAT-39 T3b: el envío cobrado lo calcula la regla de la tienda y el canal; si el vendedor escribe el monto, queda
  // manual (la regla ya no lo pisa). En una venta guardada no se recalcula solo: «Recalcular».
  const [shippingManual, setShippingManual] = useState(false);
  const [shippingRecalc, setShippingRecalc] = useState(false);
  // FEAT-43 T2 (§10): quién paga el envío, elegido a mano; null = lo que dice la regla (o lo guardado).
  const guiasV23 = useGuiasV23();
  const [envioElegido, setEnvioElegido] = useState<EnvioModo | null>(null);
  // El monto del campo lo puso la regla: si la cotización falla o deja de aplicar, se saca (no se guarda uno viejo).
  const [shippingFromRule, setShippingFromRule] = useState(false);
  const [advancePayment, setAdvancePayment] = useState(0);
  const [advancePaymentDisplay, setAdvancePaymentDisplay] = useState(""); // Para manejar input con decimales
  // Monto ya aprobado (pagos PAID) de una orden en edición: NO es editable y no
  // se arrastra al campo "Adelanto de Pago" (que solo representa lo PENDING/nuevo).
  const [montoYaAprobado, setMontoYaAprobado] = useState(0);
  // Snapshot del pago precargado en modo edición, para detectar si el usuario lo
  // modificó y evitar disparar la lógica de pagos de updateFull (§6.5) sin cambios.
  const [prefilledPayment, setPrefilledPayment] = useState<{
    amount: number;
    method: string;
  } | null>(null);
  // Cantidad de pagos PENDING de la orden en edición. updateFull §6.5 solo aplica
  // paymentAmount sobre UN pago PENDING (el más antiguo); con 2+ el campo
  // "Adelanto" se bloquea y se deriva la gestión a Finanzas.
  const [pendingPaymentsCount, setPendingPaymentsCount] = useState(0);

  const [taxMode, setTaxMode] = useState<"AUTOMATICO" | "INCLUIDO">("INCLUIDO");
  // «Facturar con»: RUC emisor del pedido; null = el predeterminado.
  const [billingSunatProfileId, setBillingSunatProfileId] = useState<string | null>(null);
  const [paymentProofFile, setPaymentProofFile] = useState<File | null>(null);
  const proofPolicy = usePaymentProofPolicy();
  const [paymentOperationNo, setPaymentOperationNo] = useState("");
  const [selectedProofPaymentId, setSelectedProofPaymentId] = useState("");
  const [pendingProofUpload, setPendingProofUpload] = useState<SavedOrderProof | null>(null);

  /* ---------------- Modal ---------------- */

  const [receiptOrderId, setReceiptOrderId] = useState("");
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [customerServiceOpen, setCustomerServiceOpen] = useState(false);
  const [leadPaymentOpen, setLeadPaymentOpen] = useState(false);
  const paymentRefreshRequest = useRef(0);
  const activePaymentsScope = useRef("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const editorActive = useRef(true);

  useEffect(() => {
    editorActive.current = true;
    return () => { editorActive.current = false; };
  }, []);

  /* ---------------- Modal ---------------- */
  const [orderData, setOrderData] = useState<OrderHeader | null>(null);
  const [orderPayments, setOrderPayments] = useState<OrderHeader["payments"]>([]);
  const unitSelectionLocked = Boolean(orderData && ["PREPARADO", "LLAMADO", "ASIGNADO_A_GUIA", "EN_ENVIO", "DESPACHADO", "EN_RETORNO", "DEVUELTO_POR_RESOLVER", "ENTREGADO", "ANULADO"].includes(orderData.status));
  const activeProofPayments = orderPayments.filter(
    (payment) => payment.status !== "LOST",
  );
  const pendingProofPayments = activeProofPayments.filter(
    (payment) => payment.status === "PENDING",
  );
  const proofPaymentId =
    selectedProofPaymentId ||
    (pendingProofPayments.length === 1
      ? pendingProofPayments[0].id
      : pendingProofPayments.length === 0 && advancePayment > 0
        ? "new"
        : activeProofPayments.length === 1
          ? activeProofPayments[0].id
          : "");
  const [orderLoadError, setOrderLoadError] = useState(false);
  const [orderLoading, setOrderLoading] = useState(false);
  const orderRequest = useRef<AbortController | null>(null);
  const productRequest = useRef<AbortController | null>(null);

  /* ---------------- Meta Publi ID ---------------- */
  const [metaPubliId, setMetaPubliId] = useState("");

  const { auth, hasPermission } = useAuth();
  // FEAT-44 T5: saldo a favor del cliente, solo en una venta nueva.
  const [usarSaldo, setUsarSaldo] = useState(false);
  const saldoCliente = useQuery({
    queryKey: ["saldo-favor", auth?.company?.id, clientFound?.id, clientFound?.phoneNumber],
    // Un teléfono oculto (***) no sirve para buscar saldo: basta el id del cliente.
    queryFn: ({ signal }) =>
      getSaldoCliente(
        {
          id: clientFound!.id,
          telefono: isMaskedPhone(clientFound!.phoneNumber ?? "") ? null : clientFound!.phoneNumber,
        },
        signal,
      ),
    enabled: !orderId && !leadId && !!clientFound?.id,
    retry: false,
    staleTime: 0,
  });
  const saldoDisponible = saldoCliente.data?.disponible ?? 0;
  // Otro cliente, otro saldo: se vuelve a elegir.
  useEffect(() => setUsarSaldo(false), [clientFound?.id]);
  const usesLeadPayments = !!leadId || orderData?.commercialStage === "LEAD";
  const isEditingCcCodOrder =
    !!orderId && isCcConfirmableCod(orderData?.canalOrigen);
  const canRecordOrderPayment = hasPermission("CREATE_SALE") || hasPermission("APPROVE_PAYMENTS");

  const companyId = auth?.company?.id;
  const identityAutoLookup = isIdentityAutoLookupEnabled(companyId);
  const userId = auth?.user.id;
  const trackedSaleKey = saleOperationKey(companyId ?? "", userId ?? "", orderId);
  useEffect(() => {
    if (companyId && userId) setPendingTrackedSale(readSaleOperation(trackedSaleKey));
  }, [companyId, userId, trackedSaleKey]);
  const hasSession = Boolean(auth?.accessToken);
  const saleContext = useQuery({
    queryKey: ["sale-context", auth?.user.id, companyId],
    queryFn: ({ signal }) => fetchSaleContext(companyId!, signal),
    enabled: Boolean(auth?.accessToken && companyId),
    staleTime: 30_000,
    retry: false,
  });
  const stores = saleContext.data?.stores ?? [];
  const inventories = saleContext.data?.inventories ?? [];
  // Medios de pago de la empresa (Configuración › Medios de pago). Sin ninguno, la venta queda como siempre.
  const storeAccounts = useQuery({
    queryKey: ["sale-store-accounts", companyId],
    queryFn: () => cuentasDePagoService.list(false),
    enabled: Boolean(auth?.accessToken && companyId && !orderId),
    staleTime: 30_000,
    retry: false,
  });
  const [cuentaDestinoId, setCuentaDestinoId] = useState("");
  const cuentasDelMetodo = !orderId && !usesLeadPayments ? cuentasActivasDe(storeAccounts.data, paymentMethod) : [];
  // "__ninguna__" = la persona eligió no indicarla. Con una sola cuenta del método se elige sola.
  const cuentaElegida =
    cuentaDestinoId === "__ninguna__"
      ? ""
      : cuentasDelMetodo.find((c) => c.id === cuentaDestinoId)?.id ?? (cuentasDelMetodo.length === 1 ? cuentasDelMetodo[0].id : "");
  const origin = useSaleOrigin({
    scope: `${auth?.user.id ?? ""}:${companyId ?? ""}:${orderId ?? "new"}`,
    editing: Boolean(orderId),
    saved: orderData,
    stores,
    inventories,
  });
  const selectedInventory = origin.catalogInventoryId;
  const bundleScope = useRef({ companyId, inventoryId: selectedInventory, unitSelectionLocked });
  bundleScope.current = { companyId, inventoryId: selectedInventory, unitSelectionLocked };
  const actorScope = `${userId ?? ""}:${companyId ?? ""}`;
  const leadContextScope = saleContext.data ? stores.map((store) => store.id).sort().join(",") : null;
  const unknownVariantIds = Array.from(new Set(cart.filter((line) => line.trackingMode === "UNKNOWN").map((line) => line.variantId))).sort().join(",");
  useEffect(() => {
    const controller = new AbortController();
    setTrackingLookupError("");
    if (!unknownVariantIds || !companyId || !selectedInventory) return;
    Promise.all(unknownVariantIds.split(",").map((variantId) => getSaleUnits({ variantId, inventoryId: selectedInventory, orderId: orderId ?? undefined, limit: 1 }, controller.signal)))
      .then((results) => {
        if (controller.signal.aborted) return;
        const modes = new Map(results.map((result) => [result.variantId, result.trackingMode]));
        setCart((lines) => lines.map((line) => line.trackingMode === "UNKNOWN" && modes.has(line.variantId) ? { ...line, trackingMode: modes.get(line.variantId) } : line));
      })
      .catch((error) => { if (!controller.signal.aborted) setTrackingLookupError(trackingError(error, "No se pudo verificar el seguimiento de los productos.")); });
    return () => controller.abort();
  }, [unknownVariantIds, companyId, selectedInventory, orderId, trackingLookupRetry]);
  const productDebounceInventory = useRef("");
  const warehouseOptions = inventories.map((inventory) => ({
    id: inventory.id,
    name: inventories.some((other) => other.id !== inventory.id && other.name === inventory.name)
      ? `${inventory.name} · ${stores.find((store) => store.id === inventory.storeId)?.name ?? "Almacén de la empresa"}`
      : inventory.name,
  }));
  const salesChannels = auth?.company?.sales_channels?.length
    ? auth.company.sales_channels
    : DEFAULT_SALES_CHANNELS;
  // Los canales de cierre usan la misma lista que los canales de venta
  const closingChannels = salesChannels;
  const storeChannels = useMemo(
    () =>
      (saleContext.data?.channels ?? []).filter(
        (channel) => channel.storeId === origin.storeId && channel.isActive !== false,
      ),
    [saleContext.data?.channels, origin.storeId],
  );
  const hasValidSalesChannel = hasSaleChannelSelection({
    channels: storeChannels,
    selectedId: orderDetails.salesChannelId,
    legacyType: orderDetails.salesChannel,
    editing: Boolean(orderId),
    fixedId: orderData?.salesChannelId,
  });

  // CRM: prellenar cliente por el teléfono del chat (una sola vez).
  const crmClientPrefilled = useRef(false);
  useEffect(() => {
    if (!crmCtx || !companyId || crmClientPrefilled.current) return;
    // Teléfono oculto para quien vende: el CRM busca el cliente con el número real del chat.
    if (chatHidesPhone(crmCtx)) {
      crmClientPrefilled.current = true;
      setLoadingClient(true);
      getConversationClient(crmCtx.conversationId)
        .then((client) => {
          if (client) {
            setClientFound(client);
            setSearchState("found");
            setOriginalClient(client);
          } else {
            setClientFound(null);
            setSearchState("not_found");
          }
        })
        .catch(() => {
          setSearchState("error");
          toast.error("No se pudo buscar el cliente del chat. Intenta de nuevo.");
        })
        .finally(() => setLoadingClient(false));
      return;
    }
    if (!crmCtx.phone) return;
    crmClientPrefilled.current = true;
    setClientForm((prev) => ({ ...prev, phoneNumber: toLocalPhone(crmCtx.phone) }));
    setClientQuery(toLocalPhone(crmCtx.phone));
    setLoadingClient(true);
    fetchClientByPhone(companyId, toLocalPhone(crmCtx.phone))
      .then((client) => {
        if (client) {
          setClientFound(client);
          setSearchState("found");
          setOriginalClient(client);
        } else {
          setClientFound(null);
          setSearchState("not_found");
        }
      })
      .catch(() => {
        setSearchState("error");
        toast.error("No se pudo buscar el cliente. Intenta de nuevo.");
      })
      .finally(() => setLoadingClient(false));
  }, [crmCtx, companyId]);

  // CRM: canal de venta WhatsApp, solo si se puede elegir sin ambigüedad.
  const crmChannelApplied = useRef(false);
  useEffect(() => {
    if (!crmCtx || crmChannelApplied.current || !saleContext.data || !origin.storeId) return;
    crmChannelApplied.current = true;
    const pick = pickWhatsappChannel(storeChannels, salesChannels);
    if (!pick) return;
    setOrderDetails((current) =>
      current.salesChannel || current.salesChannelId
        ? current
        : { ...current, salesChannelId: pick.id, salesChannel: pick.type },
    );
  }, [crmCtx, saleContext.data, origin.storeId, storeChannels, salesChannels]);

  useEffect(() => {
    const request = ++leadRequestRef.current;
    setCommercialLead(null);
    setLoadedLeadScope("");
    setLeadError("");
    setLeadCurrency("");
    setLeadCollectionCondition("");
    setLeadPaymentRows([]);
    setLeadAttemptFrozen(false);
    leadAttemptRef.current = null;
    if (!leadId || !companyId || !hasSession || !saleContext.data) {
      setLeadLoading(false);
      return;
    }
    setLeadLoading(true);
    if (orderId) {
      setLeadError("Abre el Lead o su pedido por separado.");
      setLeadLoading(false);
      return;
    }
    (async () => {
      try {
        const [capabilities, confirmation] = await Promise.all([
          getCommercialLeadCapabilities(),
          getCommercialLeadConfirmationCapabilities(),
        ]);
        if (
          !capabilities.enabled ||
          !capabilities.canView ||
          !confirmation.enabled ||
          !confirmation.canConfirm
        )
          throw new Error(
            "No tienes habilitada la confirmación de compras de Leads.",
          );
        const [lead, context] = await Promise.all([
          getCommercialLead(leadId),
          getCommercialLeadContext(leadId),
        ]);
        if (request !== leadRequestRef.current) return;
        if (
          lead.companyId !== companyId ||
          (lead.storeId && !saleContext.data?.stores.some((store) => store.id === lead.storeId))
        )
          throw new Error(
            "Selecciona la empresa y tienda del Lead antes de continuar.",
          );
        if (
          lead.status === "CONVERTIDO" ||
          lead.status === "PERDIDO" ||
          lead.legacyOrderId ||
          lead.convertedOrderId ||
          context.order
        )
          throw new Error(
            "Este Lead ya tiene un pedido o está cerrado. Revísalo desde la bandeja sin crear otro pedido.",
          );
        if (context.quotationId || context.liveCheckoutId)
          throw new Error(
            "Completa la cotización o el checkout de origen desde la bandeja para conservar su pago y reservas.",
          );
        const payments = await getLeadPayments(lead.id);
        if (request !== leadRequestRef.current) return;
        if (lead.storeId) origin.chooseStore(lead.storeId);
        setCommercialLead(lead);
        setLoadedLeadScope(actorScope);
        setLeadCurrency(lead.currency ?? "");
        setLeadPaymentRows(payments.data);
        setClientFound(null);
        setOriginalClient(null);
        setSearchState("not_found");
        setClientForm({
          ...emptyClientForm,
          fullName: lead.contactName ?? "",
          phoneNumber: lead.contactPhone ?? "",
        });
        setCart([]);
        setAdvancePayment(0);
        setAdvancePaymentDisplay("");
        setPaymentProofFile(null);
      } catch (error) {
        if (request === leadRequestRef.current)
          setLeadError(commercialLeadError(error));
      } finally {
        if (request === leadRequestRef.current) setLeadLoading(false);
      }
    })();
    return () => {
      ++leadRequestRef.current;
    };
  }, [leadId, orderId, companyId, userId, hasSession, leadContextScope, actorScope]);

  /* ---------------- Couriers ---------------- */
  const { couriers, loading: isLoadingCouriers, error: couriersError, retry: retryCouriers } = useCompanyCouriers();

  const isIdle = searchState === "idle";
  const isFound = searchState === "found";
  const isNotFound = searchState === "not_found";
  const isSearchError = searchState === "error";

  const formEnabled = !isIdle;

  const loadOrder = useCallback(async () => {
    orderRequest.current?.abort();
    setOrderData(null);
    setOrderLoadError(false);
    if (!orderId || !companyId || !userId || !hasSession) return;
    const request = new AbortController();
    orderRequest.current = request;
    setOrderLoading(true);
    try {
      const response = await axiosAuth.get(`${GATEWAY.ventas}/order-header/manual/${orderId}`, {
        signal: request.signal,
      });
      if (!request.signal.aborted) setOrderData(response.data);
    } catch {
      if (!request.signal.aborted) setOrderLoadError(true);
    } finally {
      if (!request.signal.aborted) setOrderLoading(false);
    }
  }, [orderId, companyId, userId, hasSession]);

  useEffect(() => {
    void loadOrder();
    return () => orderRequest.current?.abort();
  }, [loadOrder]);

  useEffect(() => {
    if (!orderData) return;
    setSelectedProofPaymentId("");

    // --- Cliente ---
    const cust = orderData.customer;
    const loadedDestination = clientToFormFields(cust);
    // Con la segunda dirección elegida, el formulario muestra la primera y el bloque de abajo la elegida.
    const loaded = orderAddresses(addressOf(loadedDestination), orderData.deliverySnapshot);
    // El cliente mostrado lleva la primera: el formulario se rellena otra vez a partir de él.
    const shownClient = loaded.secondChosen ? withFirstAddress(cust, loaded.first) : cust;
    setClientFound(shownClient);
    setOriginalClient(shownClient);
    const loadedClientForm = { ...loadedDestination, ...loaded.first };
    setClientForm(loadedClientForm);
    setSecondAddress(loaded.second);
    setSecondChosen(loaded.secondChosen);
    setOrderDeliveryAgency(orderData.deliverySnapshot?.agency ?? "");
    setPickupContact(pickupContactForm(orderData.pickupContact));
    setShalomAgencyApiName("");
    setShalomAgencyId("");
    setShalomCatalogDown(false);
    setCourierDropped(null);
    setAgencyForcedHome(false);
    setSearchState("found");

    // --- Detalles de la venta ---
    setOrderDetails({
      orderType: orderData.orderType as OrderType,
      salesChannel: orderData.salesChannel as SalesChannel,
      salesChannelId: orderData.salesChannelId ?? undefined,
      closingChannel: orderData.closingChannel as SalesChannel,
      deliveryType: orderData.deliveryType as DeliveryType,
      entregaEn: orderData.deliveryType === "RETIRO_TIENDA" ? "SUCURSAL" : "DOMICILIO",
      enviaPor: orderData.courier ?? undefined,
      customerNotes: orderData.customerNotes ?? "",
    });

    setSalesRegion(orderData.salesRegion);
    setSavedRegionPlace(salePlaceKey(loadedDestination.department, loadedDestination.province));

    // --- Programar envío (si el pedido ya venía reprogramado) ---
    if (orderData.callStatus === "SCHEDULED" && orderData.callbackAt) {
      setScheduleDelivery(true);
      setScheduledDeliveryDate(isoToDateValue(orderData.callbackAt));
    } else {
      setScheduleDelivery(false);
      setScheduledDeliveryDate("");
    }

    // --- Costo de envío ---
    const shippingValue = Number(orderData.shippingTotal) || 0;
    setShippingTotal(shippingValue);
    setShippingTotalDisplay(shippingValue === 0 ? "" : String(shippingValue));
    setShippingManual(false);
    setShippingRecalc(false);
    setEnvioElegido(null);
    setShippingFromRule(false);

    // --- Productos ---
    const mappedCart: CartItem[] = orderData.items.map((item) => {
      const grossUnit = Number(item.unitPrice);
      const totalDiscount = Number(item.discountAmount) || 0;
      const netUnit =
        item.quantity > 0
          ? Math.max(0, Math.round((grossUnit - totalDiscount / item.quantity) * 100) / 100)
          : grossUnit;

      return {
        id: crypto.randomUUID(),
        inventoryItemId: item.productVariantId,
        variantId: item.productVariantId,
        trackingMode: item.trackingMode ?? (orderData.unitCatalogValidated === false ? "UNKNOWN" : undefined),
        unitIds: item.unitIds,
        units: item.units,
        productName: item.productName,
        sku: item.sku,
        imageUrl: item.imageUrl,
        attributes: item.attributes,
        quantity: item.quantity,
        price: netUnit,
        pvp: grossUnit,
        discount: totalDiscount, // informativo/legado; buildOrderItem deriva el descuento del precio de cierre
        packId: null,
        packComponents: item.packComponents ?? null,
        ...loadedPromoTrace(item, netUnit),
        // FEAT-32 M6b: pack «a elegir»: su combinación (`packKey`) se reenvía mientras no se cambie la elección.
        ...loadedPackChoice(item),
      };
    });
    setCart(mappedCart);

    // --- Modo de impuestos ---
    if (orderData.taxMode) {
      setTaxMode(orderData.taxMode as "AUTOMATICO" | "INCLUIDO");
    }
    setBillingSunatProfileId(orderData.billingSunatProfileId ?? null);

    setOrderPayments(orderData.payments ?? []);
  }, [orderData]);

  // Refresh payment totals without replacing unsaved customer, cart or delivery fields.
  useEffect(() => {
    if (orderPayments.length) {
      // Orden determinístico por fecha de creación ascendente: el backend
      // updateFull §6.5 opera sobre el pago PENDING más antiguo, así que la
      // precarga del método debe seguir el mismo criterio.
      const paymentsByDate = [...orderPayments].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
      );

      // Monto ya aprobado (PAID): informativo, no editable desde este form.
      const montoAprobado = paymentsByDate
        .filter((p) => p.status === "PAID")
        .reduce((sum, p) => sum + Number(p.amount), 0);

      // Monto pendiente de aprobación (PENDING): es lo único que el campo
      // editable "Adelanto de Pago" representa.
      const pendientes = paymentsByDate.filter((p) => p.status === "PENDING");
      const montoPendiente = pendientes.reduce((sum, p) => sum + Number(p.amount), 0);

      setMontoYaAprobado(montoAprobado);
      setPendingPaymentsCount(pendientes.length);
      setAdvancePayment(montoPendiente);
      setAdvancePaymentDisplay(montoPendiente === 0 ? "" : String(montoPendiente));

      // Método de referencia: el del pago PENDING más antiguo; si no hay, el
      // del primer pago registrado.
      // El saldo a favor no es un método que se elija.
      const referencePayment = pendientes[0] ?? paymentsByDate.find((p) => String(p.paymentMethod) !== "SALDO_FAVOR");
      const prefilledMethod = referencePayment?.paymentMethod ?? "";
      if (prefilledMethod) {
        setPaymentMethod(prefilledMethod);
      }

      setPrefilledPayment({ amount: montoPendiente, method: prefilledMethod });
    } else {
      setMontoYaAprobado(0);
      setPendingPaymentsCount(0);
      setAdvancePayment(0);
      setAdvancePaymentDisplay("");
      setPaymentMethod("");
      setPrefilledPayment({ amount: 0, method: "" });
    }
  }, [orderPayments]);

  useEffect(() => {
    activePaymentsScope.current = `${actorScope}:${orderId ?? ""}`;
    paymentRefreshRequest.current += 1;
    setLeadPaymentOpen(false);
    return () => {
      activePaymentsScope.current = "";
      paymentRefreshRequest.current += 1;
    };
  }, [orderId, actorScope]);

  const refreshOrderPayments = async () => {
    if (!orderId) return;
    const scope = `${actorScope}:${orderId}`;
    const request = ++paymentRefreshRequest.current;
    try {
      const response = await axiosAuth.get<OrderHeader>(`${GATEWAY.ventas}/order-header/${orderId}`);
      if (activePaymentsScope.current === scope && request === paymentRefreshRequest.current)
        setOrderPayments(response.data.payments ?? []);
    } catch {
      if (activePaymentsScope.current === scope && request === paymentRefreshRequest.current)
        toast.error("El pago ya está registrado. No se pudo actualizar el resumen de pagos.");
    }
  };

  useEffect(() => {
    if (searchState === "found" && clientFound) {
      setClientForm(clientToFormFields(clientFound));
    }
  }, [searchState, clientFound]);

  useEffect(() => {
    productRequest.current?.abort();
    setProducts([]);
    setProductsMeta(null);
    setProductsLoading(false);
    return () => productRequest.current?.abort();
  }, [selectedInventory]);

  useEffect(() => {
    setProductFrequencies(getProductFrequencies(companyId));
  }, [companyId]);

  /* ---------------- Actions ---------------- */

  const searchProducts = useCallback(
    async (page = 1) => {
      if (!selectedInventory) return;
      productRequest.current?.abort();
      const request = new AbortController();
      productRequest.current = request;
      try {
        setProductsLoading(true);

        const res = await searchInventoryItems(
          {
            inventoryId: selectedInventory,
            companyId,
            q: productQuery || undefined,
            page,
            limit: 12,
            // Al buscar se traen todas las coincidencias: el backend pagina por variante y un producto
            // con muchas variantes (un lote nuevo) tapaba a los demás.
            all: productQuery ? true : undefined,
          },
          request.signal,
        );
        if (request.signal.aborted) return;

        if (page === 1) {
          setProducts(res.data);
        } else {
          setProducts((prev) => [...prev, ...res.data]);
        }

        setProductsMeta({
          total: res.meta.total,
          totalPages: res.meta.totalPages,
        });
        setProductsPage(page);
      } catch (error) {
        if (request.signal.aborted) return;
        // Falla silenciosa para el usuario (no bloquea la pantalla), pero se
        // loguea para poder diagnosticar búsquedas que antes fallaban sin
        // dejar ningún rastro (ni en UI ni en consola).
        console.error("Error al buscar productos", error);
      } finally {
        if (!request.signal.aborted) setProductsLoading(false);
      }
    },
    [selectedInventory, productQuery, companyId],
  );

  const handleLoadMore = () => {
    if (productsLoading || !productsMeta || productsPage >= productsMeta.totalPages) return;
    searchProducts(productsPage + 1);
  };

  /* ---------------- Packs & Promos (solo UI) ---------------- */
  const isAdmin = isSuperadmin(auth?.user) || hasAdminAccess(auth?.user?.role);
  const { packs: localPacks } = usePacks();
  // FEAT-24 H9: los regalos (GIFT) ya no salen del navegador. FEAT-32 M6a: en la venta nueva tampoco el
  // volumen (VOLUME): regalo y volumen los calcula el motor de ms-ventas (useSaleEngine).
  const saleEngineOn = !orderId && !leadId;
  const packs = useMemo(
    () => localPacks.filter((pack) => pack.type !== "GIFT" && !(saleEngineOn && pack.type === "VOLUME")),
    [localPacks, saleEngineOn],
  );

  const getVariantsForProduct = useCallback(
    async (productName: string) => {
      if (!selectedInventory) return [];
      const res = await searchInventoryItems({
        inventoryId: selectedInventory,
        companyId,
        q: productName,
        page: 1,
        limit: 100,
      });
      return res.data.filter((i) => i.productName === productName);
    },
    [selectedInventory, companyId],
  );

  const packsEngine = usePacksEngine({
    packs,
    channel: orderDetails.salesChannel,
    storeId: origin.storeId,
    cart,
    setCart,
    getVariantsForProduct,
  });

  // FEAT-24 H9: precio sugerido por la lista de la tienda y el canal. FEAT-32 M6a: en la venta nueva el
  // motor de promociones manda en las líneas elegibles (precio de lista, promo, regalo y sugerencias).
  useSuggestedPrices({ cart, setCart, storeId: origin.storeId, channel: orderDetails.salesChannel });
  const saleEngine = useSaleEngine({
    cart,
    setCart,
    storeId: origin.storeId,
    channel: orderDetails.salesChannel,
    inventoryId: selectedInventory,
    enabled: saleEngineOn,
  });
  const saleCart = saleEngine.cart;
  const [bundlePick, setBundlePick] = useState<BundleProductRef | null>(null);
  // FEAT-32 M6b: «Elige talla y color» de un pack «a elegir» (agregar, o «Cambiar variantes» de una línea).
  // Solo en la venta nueva y en la edición de un pedido: al confirmar un Lead ms-ventas no lo vende.
  const chooseEnabled = !leadId;
  const [choosing, setChoosing] = useState<{
    key: number;
    pack: PackView;
    lineId: string | null;
    initialPicks: UnitPicks | null;
    keepVariantIds?: ReadonlySet<string>;
  } | null>(null);
  const choosingSeq = useRef(0);
  // DNI/RUC ya buscados en RENIEC/SUNAT en esta pantalla: no se pagan dos veces.
  const identityLookedUpKeys = useRef(new Set<string>());

  const qtyInCartByVariant = useCallback(
    (variantId: string) =>
      cart
        .filter((l) => l.variantId === variantId && !l.isGift)
        .reduce((a, l) => a + l.quantity, 0),
    [cart],
  );

  // Pedido que ya salió del almacén: prendas y cantidades quedan como están (el precio sí se puede editar).
  const linesLockReason = orderLinesLockReason(orderData);
  const rejectLockedLines = () => {
    if (linesLockReason) toast.error(linesLockReason, { id: "prendas-bloqueadas" });
    return Boolean(linesLockReason);
  };

  const handleAutoFillVolume = async (pack: Pack) => {
    if (pack.type !== "VOLUME" || rejectLockedLines()) return;
    const falta = pack.minQty - packsEngine.modelQtyInCart(pack.product.productKey);
    if (falta <= 0) return;
    const variants = await getVariantsForProduct(pack.product.productKey);
    const best = variants.reduce<InventoryItemForSale | null>(
      (a, b) => (b.availableStock > (a?.availableStock ?? -1) ? b : a),
      null,
    );
    if (!best) {
      toast.error("No hay variantes disponibles para este producto");
      return;
    }
    addVariantQty(best, falta);
    toast.success("Unidades agregadas — ya califica el pack");
  };

  const handleAutoAddBundleItem = async (item: BundleProductRef) => {
    const session = tokenStore.snapshot();
    const scope = bundleScope.current;
    const isCurrent = () => editorActive.current && tokenStore.isCurrent(session) &&
      bundleScope.current.companyId === scope.companyId &&
      bundleScope.current.inventoryId === scope.inventoryId;
    try {
      let variant: InventoryItemForSale | null;
      if ("variantId" in item) {
        variant = await resolveBundleVariant(item, scope);
      } else if (saleEngineOn) {
        // FEAT-32 M6a (§6.18): el vendedor elige la variante; ya no se toma sola la de más stock.
        setBundlePick(item);
        return;
      } else {
        const variants = await getVariantsForProduct(item.productKey);
        variant = variants.reduce<InventoryItemForSale | null>(
          (a, b) => (b.availableStock > (a?.availableStock ?? -1) ? b : a),
          null,
        );
      }
      if (!isCurrent()) return;
      if (!variant) throw new Error("La variante del bundle no está disponible en el almacén seleccionado.");
      if (bundleScope.current.unitSelectionLocked && isTracked(variant.trackingMode)) {
        throw new Error("La selección de unidades ya no se puede cambiar en este estado.");
      }
      if (rejectLockedLines()) return;
      addToCart(variant);
      toast.success(`${variant.productName} agregado`);
    } catch (error) {
      if (isCurrent()) toast.error(trackingError(error, "No se pudo consultar la variante del bundle."));
    }
  };

  const handleUndoPack = (packId: string) => {
    packsEngine.undoPack(packId);
    toast.success("Promo deshecha");
  };

  const handleApplyPack = (pack: Pack) => {
    if (packsEngine.applyPack(pack) === false) return;
    if (pack.type !== "VOLUME" || !pack.variantFree) {
      if (pack.type !== "GIFT") toast.success(`${pack.name} aplicado`);
    }
  };

  const handlePvsConfirm = () => {
    if (unitSelectionLocked && packsEngine.pvsOpen?.variants.some((variant) => isTracked(variant.trackingMode))) { toast.error("La selección de unidades ya no se puede cambiar en este estado."); return; }
    if (rejectLockedLines()) return;
    const ok = packsEngine.pvsConfirm();
    if (ok) toast.success("Pack aplicado");
    else
      toast.error(
        `Asigna ${(packs.find((p) => p.id === packsEngine.pvsOpen?.packId) as VolumePack | undefined)?.minQty ?? 0} unidades`,
      );
  };

  const handleChooseGift = async (packId: string, gift: GiftOption) => {
    const session = tokenStore.snapshot();
    try {
      const variants = await getVariantsForProduct(gift.productName);
      if (!editorActive.current || !tokenStore.isCurrent(session)) return;
      const variant = variants.find((entry) => entry.variantId === gift.variantId);
      if (!variant) throw new Error("El regalo no está disponible en el almacén seleccionado.");
      if (unitSelectionLocked && isTracked(variant.trackingMode)) throw new Error("La selección de unidades ya no se puede cambiar en este estado.");
      packsEngine.chooseGift(packId, { ...gift, trackingMode: variant.trackingMode });
      toast.success(`Regalo: ${gift.productName}`);
    } catch (error) {
      if (editorActive.current && tokenStore.isCurrent(session)) toast.error(trackingError(error, "No se pudo consultar el regalo."));
    }
  };

  const selectClient = (client: Client) => {
    setClientMatches([]);
    setQueryHint("");
    setClientFound(client);
    setSearchState("found");
    setOriginalClient(client);
  };

  // Un solo buscador: según lo escrito busca por teléfono, por DNI/RUC o por nombre.
  // Si un número puede ser teléfono o DNI, busca por los dos y junta los resultados.
  const searchClient = useCallback(async () => {
    const intent = classifyClientQuery(clientQuery);
    setClientMatches([]);
    if (intent.kind !== "search") {
      setQueryHint(intent.message);
      toast.error(intent.message);
      return;
    }
    if (!companyId) {
      console.warn("Company ID no disponible todavía");
      return;
    }

    setQueryHint("");
    setLoadingClient(true);
    setSearchState("idle");

    try {
      const [byPhone, byText] = await Promise.allSettled([
        intent.phone ? findSaleClientByPhone(crmCtx, companyId, intent.phone) : Promise.resolve(null),
        intent.text
          ? listSaleClients(crmCtx, companyId).then((clients) => matchClientsByNameOrDocument(clients, intent.text as string))
          : Promise.resolve([] as Client[]),
      ]);
      const matches = mergeClients(
        byText.status === "fulfilled" ? byText.value : [],
        byPhone.status === "fulfilled" && byPhone.value ? [byPhone.value] : [],
      );
      if (matches.length === 0 && (byPhone.status === "rejected" || byText.status === "rejected")) {
        throw new Error("search failed");
      }

      if (matches.length === 1) {
        selectClient(matches[0]);
      } else if (matches.length > 1) {
        setClientFound(null);
        setClientMatches(matches);
        setQueryHint(`Hay ${matches.length} clientes con ese dato. Elige uno de la lista.`);
      } else if (Object.keys(intent.prefill).length === 0) {
        // Número que no es teléfono, DNI ni RUC y no existe: no se abre cliente nuevo con datos inventados.
        setClientFound(null);
        setQueryHint("No hay ningún cliente con ese número. Revisa el dato o escribe el celular, el DNI o el nombre.");
        toast.error("No hay ningún cliente con ese número.");
      } else {
        setClientFound(null);
        setOriginalClient(null);
        // Cliente nuevo: lo buscado (teléfono, documento o nombre) ya queda escrito en su campo.
        if (!leadId) setClientForm({ ...emptyClientForm, ...intent.prefill });
        setSearchState("not_found");
        toast.error("No hay ningún cliente con ese teléfono, nombre o DNI.");
      }
    } catch {
      setClientFound(null);
      // Sin resultado fiable: lo escrito pasa al formulario y los datos ya completados se conservan.
      // El teléfono oculto del cliente anterior no pasa al formulario manual.
      if (!leadId) {
        setClientForm((prev) => ({
          ...prev,
          ...(isMaskedPhone(prev.phoneNumber) ? { phoneNumber: "" } : {}),
          ...intent.prefill,
        }));
      }
      setSearchState("error");
      toast.error("No se pudo buscar el cliente. Intenta de nuevo.");
    } finally {
      setLoadingClient(false);
    }
  }, [clientQuery, companyId, leadId, crmCtx]);

  const clearClient = () => {
    setClientQuery("");
    setClientMatches([]);
    setQueryHint("");
    setClientFound(null);
    setSearchState("idle");
    setClientForm(emptyClientForm);
    setOriginalClient(null);
    setTypedDocumentNumber(null);
  };

  const resetForm = () => {
    origin.reset();
    // Cliente
    setClientQuery("");
    setClientMatches([]);
    setQueryHint("");
    setClientFound(null);
    setSearchState("idle");
    setClientForm(emptyClientForm);
    setOriginalClient(null);
    setTypedDocumentNumber(null);

    // Productos
    setProductQuery("");
    setProducts([]);
    setProductsMeta(null);
    setCart([]);

    // Detalles de orden
    setOrderDetails({
      orderType: undefined,
      salesChannel: undefined,
      salesChannelId: undefined,
      closingChannel: undefined,
      deliveryType: undefined,
      entregaEn: undefined,
      enviaPor: undefined,
      customerNotes: "",
    });
    setOrderDeliveryAgency("");
    setPickupContact(null);
    setSecondAddress(null);
    setSecondChosen(false);
    setShalomAgencyApiName("");
    setShalomAgencyId("");
    setShalomCatalogDown(false);
    setCourierDropped(null);
    setAgencyForcedHome(false);
    setSalesRegion("LIMA");
    setSavedRegionPlace(null);
    setScheduleDelivery(false);
    setScheduledDeliveryDate("");

    // Pagos
    setPaymentMethod("");
    setCuentaDestinoId("");
    setShippingTotal(0);
    setShippingTotalDisplay("");
    setShippingManual(false);
    setShippingRecalc(false);
    setEnvioElegido(null);
    setShippingFromRule(false);
    setAdvancePayment(0);
    setAdvancePaymentDisplay("");
    setMontoYaAprobado(0);
    setPendingPaymentsCount(0);
    setPrefilledPayment(null);
    setPaymentProofFile(null);
    setPaymentOperationNo("");
    setSelectedProofPaymentId("");
    setPendingProofUpload(null);
    setTaxMode("INCLUIDO");
    setBillingSunatProfileId(null);

    // Order data (para modo edición)
    setOrderData(null);

    // Meta Publi ID
    setMetaPubliId("");
  };

  // Auto-calcular salesRegion con el departamento y la provincia del cliente (FEAT-39 D5: Lima Metropolitana y Callao
  // son Lima; Huaral, Cañete y el resto, provincia). En la edición queda la guardada hasta que cambien.
  useEffect(() => {
    if (!destination.department) return;
    if (savedRegionPlace !== null) {
      if (savedRegionPlace === salePlaceKey(destination.department, destination.province)) return;
      setSavedRegionPlace(null);
    }
    setSalesRegion(saleRegion(destination.department, destination.province));
  }, [destination.department, destination.province, savedRegionPlace]);

  // Auto-cargar productos cuando cambia el inventario (instantáneo, sin debounce).
  // OJO: no incluir `searchProducts` en las deps — su identidad cambia en cada
  // tecleo (depende de productQuery), y eso disparaba este efecto en cada
  // keystroke, saltándose el debounce de abajo y generando una carrera de
  // requests que pisaban resultados más nuevos con respuestas más viejas.
  useEffect(() => {
    if (selectedInventory) {
      searchProducts(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedInventory]);

  // Búsqueda debounced cuando cambia el query del producto.
  // `productsLoading` se activa de inmediato (no recién cuando dispara el
  // fetch a los 500ms) para que la grilla se atenúe apenas se escribe y no
  // parezca que los resultados viejos siguen siendo válidos para el texto
  // nuevo justo antes de que la búsqueda real los reemplace.
  useEffect(() => {
    const inventoryChanged = productDebounceInventory.current !== selectedInventory;
    productDebounceInventory.current = selectedInventory;
    // The inventory effect already fetches immediately; this dependency
    // cancels the previous warehouse's timer without issuing a second fetch.
    if (!selectedInventory || inventoryChanged) return;
    setProductsLoading(true);
    const timer = setTimeout(() => {
      searchProducts(1);
    }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productQuery, selectedInventory]);

  const isDocumentRequired = isClientDocumentRequired(salesRegion, isEditingCcCodOrder);
  const saleZone = saleZoneOf(destination.department, destination.province);
  // Edición sin cambiar el lugar: si la región guardada no es la que da hoy la regla, se muestra la guardada.
  const keptSavedRegion =
    savedRegionPlace !== null && !!saleZone && saleRegion(destination.department, destination.province) !== salesRegion;
  const clientDocumentErrors = validateClientDocument(
    clientForm.documentType,
    clientForm.documentNumber,
    isDocumentRequired,
  );
  const clientEmailError = validateClientEmail(clientForm.email);
  const hasValidClientDistrict = !!clientForm.district.trim();
  // Solo celular repetido o no válido (marcas de Verach) bloquean. Documento y ubicación son avisos.
  const clientDataIssues = getClientDataIssues(clientForm);
  const clientDataBlocked =
    isFound && (!!clientDataIssues.duplicatePhone || clientDataIssues.invalidPhone);
  const duplicatePhone = isFound ? clientDataIssues.duplicatePhone : null;
  const [duplicatePhoneOwnerName, setDuplicatePhoneOwnerName] = useState<string | null>(null);
  useEffect(() => {
    setDuplicatePhoneOwnerName(null);
    // Con el teléfono oculto el marcador llega tapado: se bloquea igual, pero no se busca a su dueño.
    if (!duplicatePhone || duplicatePhone.includes("*") || !companyId) return;
    let cancelled = false;
    findSaleClientByPhone(crmCtx, companyId, duplicatePhone)
      .then((owner) => {
        if (!cancelled) setDuplicatePhoneOwnerName(owner?.fullName ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [duplicatePhone, companyId, crmCtx]);
  const districtError = clientErrors.district ?? (
    isFound && !hasValidClientDistrict ? "Selecciona el distrito para continuar." : undefined
  );

  // https:// is added only in what gets sent; the field keeps what was typed.
  const clientMapsLink = normalizeGoogleMapsUrl(clientForm.googleMapsUrl);

  const validateClientForm = () => {
    const errors: Partial<Record<keyof typeof emptyClientForm, string>> = {
      ...clientDocumentErrors,
    };
    if (!clientForm.fullName.trim()) errors.fullName = "Debes completar este dato.";
    if (!clientForm.province.trim()) errors.province = "Debes completar este dato.";
    if (!clientForm.department.trim()) errors.department = "Debes completar este dato.";
    if (!hasValidClientDistrict) errors.district = "Selecciona el distrito para continuar.";
    if (!clientForm.address.trim()) errors.address = "Debes completar este dato.";
    if (clientEmailError) errors.email = clientEmailError;
    if (!clientMapsLink.valid) errors.googleMapsUrl = INVALID_GOOGLE_MAPS_LINK;

    setClientErrors(errors);
    return Object.keys(errors).length === 0;
  };

  /**
   * Blocks saving an existing client while its edited Google Maps link is not a
   * usable URL. An old value that was not touched never blocks.
   */
  const rejectInvalidMapsLink = () => {
    if (clientMapsLink.valid || !("googleMapsUrl" in clientChanges)) return false;
    setClientErrors((errors) => ({ ...errors, googleMapsUrl: INVALID_GOOGLE_MAPS_LINK }));
    toast.error(INVALID_GOOGLE_MAPS_LINK);
    return true;
  };

  const handleCreateClient = async () => {
    if (!auth?.company?.id) return;
    if (!validateClientForm()) {
      toast.error(
        clientMapsLink.valid
          ? "Por favor completa los campos requeridos correctamente."
          : INVALID_GOOGLE_MAPS_LINK,
      );
      return;
    }

    try {
      const createdClient = await createSaleClient(crmCtx, {
        companyId: auth.company.id,
        fullName: clientForm.fullName,
        phoneNumber: clientForm.phoneNumber || undefined, // Evita "" que falla en backend
        email: clientForm.email.trim() || undefined,
        documentType: clientForm.documentType,
        documentNumber: clientForm.documentType ? clientForm.documentNumber : undefined,
        clientType: clientForm.clientType,
        province: clientForm.province,
        city: clientForm.department,
        district: clientForm.district,
        address: clientForm.address,
        reference: clientForm.reference || undefined, // Evita "" que falla en backend
        latitude: clientForm.latitude ? Number(clientForm.latitude) : undefined,
        longitude: clientForm.longitude ? Number(clientForm.longitude) : undefined,
        googleMapsUrl: (clientMapsLink.valid && clientMapsLink.url) || undefined,
      });
      setClientFound(createdClient);
      setOriginalClient(createdClient);
      setSearchState("found");
      setClientErrors({});
      toast.success("Cliente creado correctamente.");
    } catch (error) {
      toast.error(clientCreateErrorMessage(error));
    }
  };

  const uploadSavedOrderProof = async (
    context: SavedOrderProof,
    file: File,
    isCurrentEditor: () => boolean,
    savedPayments?: ProofPayment[],
  ) => {
    if (!isCurrentEditor()) return false;
    // Retain the saved sale and file so retrying never creates another payment.
    setPendingProofUpload(context);
    let paymentId = savedPayments
      ? resolvePaymentProofTarget(savedPayments, context)
      : undefined;
    if (!paymentId) {
      const fresh = await axiosAuth.get<{ payments?: ProofPayment[] }>(
        withHiddenPhone(`${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${context.orderId}`, crmCtx),
      );
      if (!isCurrentEditor()) return false;
      paymentId = resolvePaymentProofTarget(fresh.data.payments ?? [], context);
    }
    if (!paymentId) throw new Error("No se pudo identificar el pago del comprobante");

    setPendingProofUpload({ ...context, paymentId });
    const formData = new FormData();
    formData.append("file", file);
    await axiosAuth.patch(
      withHiddenPhone(`${process.env.NEXT_PUBLIC_API_VENTAS}/payments/payments/${paymentId}/upload-proof`, crmCtx),
      formData,
      { headers: { "Content-Type": "multipart/form-data" } },
    );
    return isCurrentEditor();
  };

  const handleConfirmSale = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const submitSession = tokenStore.snapshot();
    const isCurrentEditor = () => editorActive.current && tokenStore.isCurrent(submitSession);
    if (!submitSession.active) {
      toast.error("La sesión está cambiando. Espera a que termine antes de guardar.");
      return;
    }

    if (
      !pendingProofUpload &&
      (!saleContext.data || saleContext.isError || !origin.hasStore || !origin.hasInventory)
    ) {
      toast.error(
        !origin.hasStore ? "Selecciona la tienda de la venta." : "Selecciona el almacén de salida.",
      );
      return;
    }
    if (!pendingProofUpload && orderId && !orderData) {
      toast.error("La venta aún no se ha cargado.");
      return;
    }
    if (!pendingProofUpload && !hasValidDelivery) {
      toast.error("Selecciona un método de envío disponible para esta empresa.");
      return;
    }
    if (!pendingProofUpload && !hasValidSalesChannel) {
      toast.error("Selecciona el canal de venta de esta tienda.");
      return;
    }

    if (pendingTrackedSale) return;
    if (!pendingProofUpload) {
      if (unknownVariantIds) { toast.error("Espera a que se verifique el seguimiento de los productos."); return; }
      const selectionError = validateSaleUnits(cart);
      if (selectionError) { toast.error(selectionError); return; }
    }

    // Guard: prevent double-click submission
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      // Cerrar cualquier Select/Popover abierto antes de iniciar el submit
      // para evitar que Radix quede en estado inconsistente si hay error
      (document.activeElement as HTMLElement)?.blur();

      if (pendingProofUpload) {
        if (!paymentProofFile) {
          toast.warning("El pedido ya está guardado. Selecciona el comprobante para reintentar la subida.");
          return;
        }
        try {
          if (!(await uploadSavedOrderProof(pendingProofUpload, paymentProofFile, isCurrentEditor))) return;
          toast.success("Comprobante guardado correctamente. El pedido ya estaba registrado.");
          const savedOrderId = pendingProofUpload.orderId;
          const savedLeadId = pendingProofUpload.commercialLeadId;
          if (isEditingCcCodOrder) {
            setPendingProofUpload(null);
            setCustomerServiceOpen(true);
            return;
          }
          if (pendingProofUpload.commercialStage === "LEAD") { notifyCommercialChange(companyId, savedLeadId ?? undefined); resetForm(); router.push(savedLeadId ? commercialLeadHref(savedLeadId) : "/leads-comerciales"); return; }
          resetForm();
          // Desde un chat se vuelve al chat, como al registrar: el recibo pediría el pedido sin tapar el teléfono.
          if (crmCtx) { router.push(crmCtx.returnTo); return; }
          if (orderId && returnTo) {
            const sep = returnTo.includes("?") ? "&" : "?";
            router.replace(`${returnTo}${sep}updated=${encodeURIComponent(savedOrderId)}`);
            return;
          }
          setReceiptOrderId(savedOrderId);
          setReceiptOpen(true);
        } catch (error) {
          if (!isCurrentEditor()) return;
          console.error("Error reintentando guardar el comprobante", error);
          const repeated = proofDuplicateMessage(error);
          if (repeated) {
            toast.error(`${repeated} El pedido ya está guardado: cambia el comprobante o escribe a finanzas.`);
            return;
          }
          toast.error("El pedido ya está guardado. No se pudo subir el comprobante; vuelve a reintentarlo.");
        }
        return;
      }

      if (leadId && (!commercialLead || commercialLead.id !== leadId || commercialLead.companyId !== companyId || loadedLeadScope !== actorScope || (commercialLead.storeId && commercialLead.storeId !== origin.storeId) || leadLoading || leadError || !/^[A-Z]{3}$/.test(leadCurrency) || !leadCollectionCondition)) {
        toast.error("Revisa el Lead, su tienda, moneda y condición de cobro antes de confirmar.");
        return;
      }
      if ((!!leadId && (advancePayment > 0 || paymentProofFile)) || (orderData?.commercialStage === "LEAD" && paymentProofFile)) {
        toast.error("Gestiona los anticipos y comprobantes desde el Lead antes de confirmar.");
        return;
      }

      // Validate the current form even when the client already exists. Changing
      // province/department clears the district and must block all sale writes.
      if (!hasValidClientDistrict) {
        setClientErrors((errors) => ({
          ...errors,
          district: "Selecciona el distrito para continuar.",
        }));
        toast.error("Selecciona el distrito del cliente antes de confirmar la venta.");
        return;
      }

      if (isFound && rejectInvalidMapsLink()) return;

      let activeClient = clientFound;

      // Auto-crear cliente nuevo si no existe en el sistema (o si la búsqueda falló y se completó a mano)
      if (isNotFound || isSearchError) {
        if (!auth?.company?.id) return;
        if (!validateClientForm()) {
          toast.error(
            clientMapsLink.valid
              ? "Por favor completa los campos del cliente correctamente."
              : INVALID_GOOGLE_MAPS_LINK,
          );
          return;
        }
        try {
          const createdClient = await createSaleClient(crmCtx, {
            companyId: auth.company.id,
            fullName: clientForm.fullName,
            phoneNumber: clientForm.phoneNumber || undefined,
            email: clientForm.email.trim() || undefined,
            documentType: clientForm.documentType,
            documentNumber: clientForm.documentType ? clientForm.documentNumber : undefined,
            clientType: clientForm.clientType,
            province: clientForm.province,
            city: clientForm.department,
            district: clientForm.district,
            address: clientForm.address,
            reference: clientForm.reference || undefined,
            latitude: clientForm.latitude ? Number(clientForm.latitude) : undefined,
            longitude: clientForm.longitude ? Number(clientForm.longitude) : undefined,
            googleMapsUrl: (clientMapsLink.valid && clientMapsLink.url) || undefined,
          });
          if (!isCurrentEditor()) return;
          setClientFound(createdClient);
          setOriginalClient(createdClient);
          setSearchState("found");
          setClientErrors({});
          activeClient = createdClient;
        } catch (error) {
          if (!isCurrentEditor()) return;
          toast.error(clientCreateErrorMessage(error));
          return;
        }
      }
      // Auto-guardar cambios del cliente si tiene modificaciones sin guardar
      else if (isFound && Object.keys(sharedClientChanges).length > 0 && clientFound?.id) {
        try {
          const response = await updateSaleClient(crmCtx, clientFound.id, {
            companyId: auth?.company?.id,
            ...keepingOrderAddresses(sharedClientChanges),
            ...sharedClientChanges,
          });
          const updated = keepHiddenPhone(response, clientFound);
          if (!isCurrentEditor()) return;
          if (!ownsAddress) {
            setClientFound(updated);
            setOriginalClient(updated);
          }
          activeClient = updated;
        } catch (error) {
          if (!isCurrentEditor()) return;
          toast.error(clientSaveErrorMessage(error));
          return;
        }
      }

      if (!activeClient?.id) {
        console.error("❌ No hay customerId");
        toast.error("No se pudo identificar el cliente");
        return;
      }

      // Al crear: un comprobante solo se puede adjuntar a un pago, y no se crea
      // ningún pago si no hay adelanto (> 0). Se bloquea el submit para evitar
      // perder el comprobante en silencio.
      if (!orderData && paymentProofFile && advancePayment <= 0) {
        toast.warning(
          "Adjuntaste un comprobante pero no ingresaste un adelanto — el comprobante no se guardará.",
        );
        return;
      }

      if (orderData && paymentProofFile) {
        if (!proofPaymentId) {
          toast.warning("Selecciona a qué pago corresponde el comprobante.");
          return;
        }
        const target = activeProofPayments.find((payment) => payment.id === proofPaymentId);
        if ((proofPaymentId === "new" || target?.status === "PENDING") && advancePayment <= 0) {
          toast.warning("Ingresa un adelanto mayor a cero para guardar el comprobante de ese pago.");
          return;
        }
      }

      const sellerDisplayName = `${auth?.user?.name || ""} ${auth?.user?.surname || ""}`.trim();

      // FEAT-32 M6a: si el motor está recalculando se espera su precio; si cambia el total, se muestra antes.
      const settled = await saleEngine.settle();
      if (!isCurrentEditor()) return;
      if (settled.changed) {
        toast.warning("Las promociones cambiaron el total. Revísalo y vuelve a registrar el pedido.");
        return;
      }

      const payload = {
        // --- Comprobante ---
        receiptType: "BOLETA",
        orderType: orderDetails.orderType, // VENTA

        // --- Contexto ---
        storeId: origin.storeId,
        ...(selectedInventory ? { inventoryId: selectedInventory } : {}),

        // --- Canales ---
        salesChannel: orderDetails.salesChannel,
        ...(orderDetails.salesChannelId ? { salesChannelId: orderDetails.salesChannelId } : {}),
        currency: leadId ? leadCurrency : "PEN",
        closingChannel: orderDetails.closingChannel,
        deliveryType: orderDetails.deliveryType,
        salesRegion: salesRegion,

        // --- Envío ---
        shippingTotal: shippingTotal ?? 0,
        courier: orderDetails.enviaPor ?? null,
        ...(selectedCourierId ? { courierId: selectedCourierId } : {}),
        ...(shippingRuleToSave !== undefined ? { shippingRule: shippingRuleToSave } : {}),
        ...(fletePagaToSave ? { fletePaga: fletePagaToSave } : {}),
        // Cada pedido que se envía nace con su propia dirección: la confirmada aquí (y la agencia, si la hay).
        ...(shipsOrder
          ? {
              delivery: {
                ...destinationPayload(addressOf(clientForm), secondAddress, secondChosen),
                ...(atAgency ? { agency: orderDeliveryAgency.trim(), ...(shalomAgencyId ? { agencyId: shalomAgencyId } : {}) } : {}),
              },
            }
          : {}),
        ...(shipsOrder && pickupContactPayload(pickupContact) ? { pickupContact: pickupContactPayload(pickupContact) } : {}),
        sellerName: sellerDisplayName || null,

        // --- Modo de impuestos ---
        taxMode: taxMode,
        billingSunatProfileId,

        // --- Notas ---
        customerNotes: orderDetails.customerNotes,

        // --- Cliente ---
        customerId: activeClient.id,

        // --- Ítems ---
        items: settled.cart.map(buildOrderItem),

        // The selected condition exists even when no payment has been collected.
        paymentCondition: leadId ? leadCollectionCondition : (["CONTRA_ENTREGA", "CONTRAENTREGA"].includes(paymentMethod) ? "COD" : "PREPAID"),

        // --- Pagos: solo se incluye si hay un adelanto real (> 0).
        //     Nunca se manda un pago fantasma { amount: 0 }. ---
        ...(!leadId && advancePayment > 0
          ? {
              payments: [
                {
                  paymentMethod,
                  amount: advancePayment,
                  paymentDate: new Date().toISOString(),
                  ...(paymentOperationNo.trim() ? { externalReference: paymentOperationNo.trim() } : {}),
                  ...(cuentaElegida ? { cuentaDestinoId: cuentaElegida } : {}),
                },
              ],
            }
          : {}),

        ...(saldoAplicado > 0 ? { saldoFavor: saldoAplicado } : {}),

        // --- Usuario (para log de auditoría) ---
        userId: auth?.user?.id ?? null,

        // --- Meta Publi ID (opcional) ---
        ...(metaPubliId.trim() ? { metaPubliId: metaPubliId.trim() } : {}),
      };

      // Si se programó el envío para otra fecha, se aplica el mismo
      // mecanismo que "Reprogramar" en Pedidos (callbackAt + callStatus
      // SCHEDULED) — automático acá, sin el paso manual de ir a reprogramar
      // después de crear la venta.
      // Se ancla al mediodía local (no medianoche) para que la conversión a
      // UTC nunca corra la fecha elegida al día anterior/siguiente.
      const scheduledCallbackAt =
        !leadId && scheduleDelivery && scheduledDeliveryDate
          ? new Date(`${scheduledDeliveryDate}T12:00:00`).toISOString()
          : null;

      try {
        if (!isCurrentEditor()) return;
        if (leadId && commercialLead) {
          if (!leadAttemptRef.current) leadAttemptRef.current = {
            commandId: crypto.randomUUID(), version: commercialLead.version,
            order: JSON.parse(JSON.stringify(payload)),
          };
          setLeadAttemptFrozen(true);
          const confirmation = await confirmCommercialLead(commercialLead.id, leadAttemptRef.current);
          if (!isCurrentEditor()) return;
          notifyCommercialChange(companyId, commercialLead.id);
          toast.success(`Compra confirmada: ${confirmation.order.orderNumber}. Los anticipos conservan sus IDs.`);
          router.push(commercialLeadHref(commercialLead.id));
          return;
        }
        if (!orderId) {
          let createPayload: Record<string, unknown> = { ...payload, ...crmSalePayload(crmCtx) };
          // Teléfono oculto en el chat: la respuesta del pedido llega con los teléfonos tapados.
          const createUrl = withHiddenPhone(`${GATEWAY.ventas}/order-header/manual`, crmCtx);
          const conSeries = cart.some((item) => isTracked(item.trackingMode));
          // Con saldo a favor también: si la respuesta se pierde, repetir la venta gastaría saldo de más.
          if (conSeries || saldoAplicado > 0) {
            const operationId = crypto.randomUUID();
            createPayload = { ...(conSeries ? payload : createPayload), operationId };
            const operation: PendingSaleOperation = { operationId, method: "post", url: createUrl, payload: createPayload };
            persistSaleOperation(trackedSaleKey, operation);
            setPendingTrackedSale(operation);
          }
          const response = await axiosAuth.post(createUrl, createPayload);
          persistSaleOperation(trackedSaleKey, null);
          if (isCurrentEditor()) setPendingTrackedSale(null);
          if (!isCurrentEditor()) return;

          const createdOrderId = response.data.id;
          // Un backend sin soporte descarta `delivery` sin avisar: que no pase desapercibido.
          if ((createPayload.delivery as { agency?: string } | undefined)?.agency && !response.data?.deliverySnapshot?.agency) {
            toast.warning("La venta se registró, pero la agencia de recojo no se guardó. Indícala al editar el pedido o en la guía.");
          }
          const createdAsLead = response.data.commercialStage === "LEAD";
          if (crmCtx) await linkSaleToConversation(crmCtx, { id: createdOrderId, orderNumber: response.data.orderNumber });
          const recordedLabel = createdAsLead ? "Lead registrado" : "Venta registrada";

          let proofFailed = false;
          if (paymentProofFile && advancePayment > 0) {
            try {
              if (!(await uploadSavedOrderProof(
                { orderId: createdOrderId, previousPaymentIds: [], commercialStage: response.data.commercialStage, commercialLeadId: response.data.commercialLeadId },
                paymentProofFile,
                isCurrentEditor,
                response.data.payments,
              ))) return;
            } catch (error) {
              if (!isCurrentEditor()) return;
              console.error("Error guardando comprobante", error);
              proofFailed = true;
              toast.error(
                "El pedido se registró, pero el comprobante no se guardó. Conservamos el archivo para que puedas reintentar.",
              );
            }
          }

          if (scheduledCallbackAt) {
            try {
              await axiosAuth.patch(withHiddenPhone(`${GATEWAY.ventas}/order-header/${createdOrderId}`, crmCtx), {
                callbackAt: scheduledCallbackAt,
                callStatus: "SCHEDULED",
              });
              if (!isCurrentEditor()) return;
              if (!proofFailed) {
                toast.success(
                  `${recordedLabel} y con seguimiento para el ${new Date(scheduledCallbackAt).toLocaleDateString("es-PE")}`,
                );
              }
            } catch {
              if (!isCurrentEditor()) return;
              toast.warning(`${recordedLabel}, pero no se pudo programar la fecha`);
            }
          } else if (!proofFailed) {
            toast.success(
              advancePayment > 0
                ? `${recordedLabel}. El adelanto quedó pendiente de aprobación en Finanzas.`
                : createdAsLead ? "Lead registrado. La compra queda pendiente de confirmación del vendedor." : recordedLabel,
            );
          }
          if (proofFailed) return;
          notifyCommercialChange(companyId, response.data.commercialLeadId);
          if (crmCtx) { resetForm(); router.push(crmCtx.returnTo); return; }
          if (createdAsLead) { router.push(response.data.commercialLeadId ? commercialLeadHref(response.data.commercialLeadId) : "/leads-comerciales"); resetForm(); return; }
          setReceiptOrderId(createdOrderId);
          setReceiptOpen(true);
          resetForm();
        } else {
          if (!orderData) return;
          // Actualizar orden existente
          // El status solo se resetea a PENDIENTE si el usuario seleccionó manualmente el tipo CAMBIO
          const newStatus =
            orderDetails.orderType === OrderType.CAMBIO ? "PENDIENTE" : orderData.status;

          // Solo se mandan paymentMethod/paymentAmount si el usuario tocó el
          // pago respecto a lo precargado. Si no cambió, se omiten para no
          // disparar la manipulación de pagos de updateFull (§6.5).
          // NOTA: en la UI "Adelanto de Pago" (advancePayment) y
          // prefilledPayment.amount son pending-scoped (solo pagos PENDING).
          // El backend updateFull §6.5 espera `paymentAmount` como el TOTAL de
          // adelanto deseado para la orden (PAID + PENDING), así que al enviar
          // se reescala sumando montoYaAprobado.
          const round2 = (n: number) => Math.round(n * 100) / 100;
          // Con 2+ pagos PENDING, §6.5 solo tocaría el más antiguo y dejaría los
          // demás intactos → total incorrecto y silencioso. En ese caso el campo
          // "Adelanto" está bloqueado y nunca se manda info de pago.
          const paymentEditable = orderData.commercialStage !== "LEAD" && pendingPaymentsCount <= 1;
          const paymentChanged =
            paymentEditable &&
            (!prefilledPayment ||
              round2(advancePayment) !== round2(prefilledPayment.amount) ||
              (paymentMethod || "") !== prefilledPayment.method);

          const updatePayload = {
            orderType: orderDetails.orderType,
            status: newStatus,
            salesChannel: orderDetails.salesChannel,
            ...(!orderData.salesChannelId && orderDetails.salesChannelId
              ? { salesChannelId: orderDetails.salesChannelId }
              : {}),
            closingChannel: orderDetails.closingChannel,
            deliveryType: orderDetails.deliveryType,
            salesRegion: salesRegion,
            shippingTotal: shippingTotal ?? 0,
            courier: orderDetails.enviaPor ?? null,
            // FEAT-39 T3b: si cambió el courier, también su id (Otros = sin id); si no, queda el guardado.
            ...((orderDetails.enviaPor ?? null) !== (orderData.courier ?? null) ? { courierId: selectedCourierId } : {}),
            // FEAT-39 T3b: solo si se escribió el monto o se recalculó (si no, queda la regla guardada).
            ...((shippingManual || shippingRecalc) && shippingRuleToSave !== undefined ? { shippingRule: shippingRuleToSave } : {}),
            ...(fletePagaToSave ? { fletePaga: fletePagaToSave } : {}),
            // FEAT-39 T6 (6.2): pasó a «Retira en la tienda»: sin envío y sin regla.
            ...(orderData.deliveryType !== DeliveryType.RETIRO_TIENDA && orderDetails.deliveryType === DeliveryType.RETIRO_TIENDA
              ? { shippingRule: null }
              : {}),
            taxMode: taxMode,
            ...(billingSunatProfileId !== (orderData.billingSunatProfileId ?? null)
              ? { billingSunatProfileId }
              : {}),
            ...(orderDetails.customerNotes !== (orderData.customerNotes ?? "")
              ? { customerNotes: orderDetails.customerNotes }
              : {}),
            customerId: activeClient.id,
            ...(deliveryUpdate(activeClient.id) ? { delivery: deliveryUpdate(activeClient.id) } : {}),
            ...(pickupChanged ? { pickupContact: nextPickup } : {}),
            items: cart.map((item) => ({
              ...buildOrderItem(item),
              // Campos de promo del día (solo para items nuevos cuando isPromo=true)
              isPromoItem: isPromo ? true : undefined,
              addedByUserId: isPromo ? auth?.user?.id : undefined,
              addedAt: isPromo ? new Date().toISOString() : undefined,
            })),
            userId: auth?.user?.id ?? null,
            // Datos de pago — solo si el usuario los modificó (ver paymentChanged).
            // paymentAmount se envía en la escala del backend (PAID + PENDING).
            ...(paymentChanged
              ? {
                  paymentMethod: paymentMethod || null,
                  paymentAmount: round2(montoYaAprobado + advancePayment),
                  ...(paymentOperationNo.trim() ? { paymentReference: paymentOperationNo.trim() } : {}),
                }
              : {}),
            sellerName: sellerDisplayName || null,
            // Solo se toca si se activó/mantuvo el toggle acá — si se
            // desactiva al editar no se limpia automáticamente, para no
            // pisar callStatus si lo estaba usando el flujo de llamadas.
            ...(scheduledCallbackAt
              ? { callbackAt: scheduledCallbackAt, callStatus: "SCHEDULED" }
              : {}),
          };

          let fullPayload: Record<string, unknown> = updatePayload;
          if (cart.some((item) => isTracked(item.trackingMode)) || orderData.items.some((item) => isTracked(item.trackingMode))) {
            const operationId = crypto.randomUUID();
            fullPayload = { ...updatePayload, operationId };
            const operation: PendingSaleOperation = { operationId, orderId: orderData.id, method: "put", url: `${GATEWAY.ventas}/order-header/manual/${orderData.id}/full`, payload: fullPayload };
            persistSaleOperation(trackedSaleKey, operation);
            setPendingTrackedSale(operation);
          }
          const response = await axiosAuth.put(
            `${GATEWAY.ventas}/order-header/manual/${orderData.id}/full`,
            fullPayload,
          );
          persistSaleOperation(trackedSaleKey, null);
          if (isCurrentEditor()) setPendingTrackedSale(null);
          if (!isCurrentEditor()) return;

          if (paymentProofFile) {
            try {
              if (!(await uploadSavedOrderProof(
                {
                  orderId: orderData.id,
                  paymentId: proofPaymentId === "new" ? undefined : proofPaymentId,
                  previousPaymentIds: orderPayments.map((payment) => payment.id),
                },
                paymentProofFile,
                isCurrentEditor,
                response.data?.payments,
              ))) return;
            } catch (error) {
              if (!isCurrentEditor()) return;
              console.error("Error guardando comprobante de la venta editada", error);
              toast.error(
                "La venta se actualizó, pero el comprobante no se guardó. Conservamos el archivo para que puedas reintentar.",
              );
              return;
            }
          }

          const updatedId = orderData.id;
          if (isEditingCcCodOrder) {
            if (orderData.commercialStage === "LEAD") {
              notifyCommercialChange(companyId, orderData.commercialLeadId ?? undefined);
            }
            toast.success("Datos del pedido actualizados correctamente");
            setPendingProofUpload(null);
            setCustomerServiceOpen(true);
            return;
          }
          if (orderData.commercialStage === "LEAD") { notifyCommercialChange(companyId, orderData.commercialLeadId ?? undefined); toast.success("Datos del Lead actualizados. La compra sigue pendiente de confirmación."); router.push(orderData.commercialLeadId ? commercialLeadHref(orderData.commercialLeadId) : "/leads-comerciales"); return; }
          toast.success("Venta actualizada correctamente");
          resetForm();
          if (returnTo) {
            // `updated` solo se agrega acá, tras guardar con éxito: el
            // "Volver" del header usa el returnTo pelado y no anuncia nada.
            const sep = returnTo.includes("?") ? "&" : "?";
            router.replace(`${returnTo}${sep}updated=${encodeURIComponent(updatedId)}`);
            return;
          }
          setReceiptOrderId(updatedId);
          setReceiptOpen(true);
        }
      } catch (error) {
        if (!isCurrentEditor()) return;
        if (leadId) {
          if ((error as {response?: {status?: number}})?.response?.status === 409) { setLeadError("El Lead cambió mientras confirmabas. Revisa su estado y anticipos desde la bandeja."); notifyCommercialChange(companyId, leadId); }
          toast.error(commercialLeadError(error));
          return;
        }
        const pending = readSaleOperation(trackedSaleKey);
        if (pending && canCorrectTrackingRequest(error)) {
          // Sin series no quedó nada a medias: se corrige en el mismo formulario.
          const rejected = cart.some((item) => isTracked(item.trackingMode)) || orderData ? { ...pending, definitiveRejection: true } : null;
          persistSaleOperation(trackedSaleKey, rejected);
          setPendingTrackedSale(rejected);
        }
        if (orderData) {
          // El form no se resetea en error: lo editado sigue cargado.
          const response = (error as {
            response?: { status?: number; data?: { message?: string | string[] } };
          })?.response;
          const apiMessage = response?.data?.message;
          const detail = (Array.isArray(apiMessage) ? apiMessage.join(", ") : apiMessage)?.trim().replace(/[.\s]+$/, "");
          toast.error(
            response?.status === 401
              ? "Tu sesión venció y no se pudo renovar. Tus cambios siguen en el formulario. Inicia sesión en otra pestaña y vuelve a intentar guardar."
              : `No se pudo actualizar la venta${detail ? `: ${detail}` : ""}. Tus cambios siguen en el formulario; podés reintentar.`,
          );
        } else {
          // El saldo pudo haberse usado en otra venta: se vuelve a leer.
          if (saldoAplicado > 0) void saldoCliente.refetch();
          toast.error(trackingError(error, "Error al registrar la venta. Si la operación quedó pendiente, consulta su resultado antes de volver a registrar."));
        }
      } finally {
        setIsSubmitting(false);
      }
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const setCartLines = (update: (lines: CartItem[]) => CartItem[]) => {
    if (linesLockReason && linesSignature(update(cart)) !== linesSignature(cart)) {
      toast.error(linesLockReason, { id: "prendas-bloqueadas" });
      return;
    }
    setCart(update);
  };

  const addToCart = (product: InventoryItemForSale) => {
    if (unitSelectionLocked && isTracked(product.trackingMode)) { toast.error("La selección de unidades ya no se puede cambiar en este estado."); return; }
    setProductFrequencies(bumpProductFrequency(companyId, product.productName));
    setCartLines((prev) => {
      // Permitir ventas bajo pedido (stock negativo)
      // El badge "Sin stock - Venta bajo pedido" ya se muestra en el listado

      const existing = prev.find(
        (p) =>
          p.inventoryItemId === product.inventoryItemId &&
          p.variantId === product.variantId &&
          !p.packId &&
          !p.isGift,
      );

      if (existing) {
        return prev.map((p) => (p.id === existing.id ? { ...p, quantity: p.quantity + 1 } : p));
      }

      return [
        ...prev,
        {
          id: crypto.randomUUID(),
          inventoryItemId: product.inventoryItemId,
          variantId: product.variantId,
          trackingMode: product.trackingMode,
          productName: product.productName,
          sku: product.sku,
          imageUrl: product.imageUrl,
          attributes: product.attributes,
          quantity: 1,
          price: product.price,
          pvp: product.price,
          discount: 0,
          packId: null,
          priceSource: "catalog",
        },
      ];
    });
  };

  // FEAT-24 H9: un pack va con su variante; ms-ventas lo expande por componentes al reservar.
  // FEAT-32 M6b: el «a elegir» pide antes la talla y el color de cada unidad.
  const addPackToCart = (pack: PackView) => {
    if (packTypeOf(pack) === "CHOOSE") {
      if (chooseEnabled) setChoosing({ key: ++choosingSeq.current, pack, lineId: null, initialPicks: null });
      return;
    }
    setProductFrequencies(bumpProductFrequency(companyId, pack.name));
    setCartLines((prev) => addPackLine(prev, pack));
  };

  // FEAT-32 M6b: «Cambiar variantes» de una línea de un «a elegir» (la cargada de un pedido se busca por su variante).
  const openChoiceEditor = async (lineId: string) => {
    const line = cart.find((entry) => entry.id === lineId);
    if (!line || !isChooseLine(line)) return;
    const session = tokenStore.snapshot();
    try {
      const pack = await findPackForVariant(line.variantId, {
        productId: line.choosePack?.packProductId,
        sku: line.sku,
        name: line.productName,
      });
      if (!editorActive.current || !tokenStore.isCurrent(session)) return;
      if (!pack || packTypeOf(pack) !== "CHOOSE") {
        toast.error(`No se encontró el pack a elegir «${line.productName}».`);
        return;
      }
      setChoosing({
        key: ++choosingSeq.current,
        pack,
        lineId,
        initialPicks: picksFromLine(pack, line),
        keepVariantIds: lineChoiceVariantIds(line),
      });
    } catch {
      if (editorActive.current && tokenStore.isCurrent(session)) toast.error("No se pudo cargar el pack. Intenta de nuevo.");
    }
  };

  const confirmPackChoice = (chosen: ChosenPack) => {
    if (!choosing) return;
    const { pack, lineId } = choosing;
    if (lineId) {
      setCartLines((prev) => changePackChoice(prev, lineId, pack, chosen));
    } else if (!rejectLockedLines()) {
      setProductFrequencies(bumpProductFrequency(companyId, pack.name));
      setCartLines((prev) => addChosenPackLine(prev, pack, chosen));
      toast.success(`${pack.name} agregado`);
    }
    setChoosing(null);
  };

  const addVariantQty = (product: InventoryItemForSale, qty: number) => {
    if (unitSelectionLocked && isTracked(product.trackingMode)) { toast.error("La selección de unidades ya no se puede cambiar en este estado."); return; }
    setCartLines((prev) => {
      const existing = prev.find(
        (p) =>
          p.inventoryItemId === product.inventoryItemId &&
          p.variantId === product.variantId &&
          !p.packId &&
          !p.isGift,
      );
      if (existing) {
        return prev.map((p) => (p.id === existing.id ? { ...p, quantity: p.quantity + qty } : p));
      }
      return [
        ...prev,
        {
          id: crypto.randomUUID(),
          inventoryItemId: product.inventoryItemId,
          variantId: product.variantId,
          trackingMode: product.trackingMode,
          productName: product.productName,
          sku: product.sku,
          imageUrl: product.imageUrl,
          attributes: product.attributes,
          quantity: qty,
          price: product.price,
          pvp: product.price,
          discount: 0,
          packId: null,
          priceSource: "catalog",
        },
      ];
    });
  };

  const removeFromCart = (cartItemId: string) => {
    if (unitSelectionLocked && isTracked(cart.find((line) => line.id === cartItemId)?.trackingMode)) { toast.error("La selección de unidades ya no se puede cambiar en este estado."); return; }
    setCartLines((prev) => prev.filter((item) => item.id !== cartItemId));
  };

  const handleCartQtyChange = (cartItemId: string, delta: number) => {
    if (unitSelectionLocked && isTracked(cart.find((line) => line.id === cartItemId)?.trackingMode)) { toast.error("La selección de unidades ya no se puede cambiar en este estado."); return; }
    setCartLines((prev) =>
      prev
        .map((p) => (p.id === cartItemId ? { ...p, quantity: p.quantity + delta } : p))
        .filter((p) => p.quantity > 0),
    );
  };

  const handleSetPrice = (cartItemId: string, price: number) => {
    const net = Math.round(price * 100) / 100;
    setCart((prev) =>
      prev.map((p) =>
        p.id === cartItemId ? { ...p, price: net, discMode: "man", discValue: net, priceSource: "manual" } : p,
      ),
    );
  };

  const handleApplyDiscount = (cartItemId: string, mode: "pct" | "amt", value: number) => {
    setCart((prev) =>
      prev.map((p) => {
        if (p.id !== cartItemId) return p;
        const pvp = p.pvp ?? p.price;
        const net = mode === "pct" ? pvp * (1 - value / 100) : pvp - value;
        return {
          ...p,
          price: Math.max(0, Math.round(net * 100) / 100),
          discMode: mode,
          discValue: value,
        };
      }),
    );
  };

  const handleClearDiscount = (cartItemId: string) => {
    setCart((prev) =>
      prev.map((p) =>
        p.id === cartItemId
          ? { ...p, price: p.pvp ?? p.price, discMode: null, discValue: null }
          : p,
      ),
    );
  };

  const editableCartLines = () => cart.filter((l) => !l.packId && !l.isGift);

  const handleBulkPrice = (price: number) => {
    const ids = new Set(editableCartLines().map((l) => l.id));
    const net = Math.round(price * 100) / 100;
    setCart((prev) =>
      prev.map((p) => (ids.has(p.id) ? { ...p, price: net, discMode: "man", discValue: net, priceSource: "manual" } : p)),
    );
    toast.success(`Precio S/ ${price.toFixed(2)} aplicado a ${ids.size} ítem(s)`);
  };

  const handleBulkDiscount = (pct: number) => {
    const ids = new Set(editableCartLines().map((l) => l.id));
    setCart((prev) =>
      prev.map((p) =>
        ids.has(p.id)
          ? {
              ...p,
              price: Math.max(0, Math.round((p.pvp ?? p.price) * (1 - pct / 100) * 100) / 100),
              discMode: "pct",
              discValue: pct,
            }
          : p,
      ),
    );
    toast.success(`${pct}% aplicado a ${ids.size} ítem(s)`);
  };

  const handleRestorePvp = () => {
    const ids = new Set(editableCartLines().map((l) => l.id));
    setCart((prev) =>
      prev.map((p) =>
        ids.has(p.id) ? { ...p, price: p.pvp ?? p.price, discMode: null, discValue: null } : p,
      ),
    );
    toast.success("Precios restaurados a PVP");
  };

  const handleUpdateClient = async () => {
    if (!clientFound?.id || !auth?.company?.id) return;
    if (rejectInvalidMapsLink()) return;
    if (!Object.keys(sharedClientChanges).length) {
      if (deliveryChanges) toast.info("La entrega se guardará solo en este pedido al confirmar los cambios.");
      return;
    }

    try {
      const response = await updateSaleClient(crmCtx, clientFound.id, {
        companyId: auth.company.id,
        ...keepingOrderAddresses(sharedClientChanges),
        ...sharedClientChanges,
      });
      const updated = keepHiddenPhone(response, clientFound);

      // En un pedido con dirección propia, el formulario sigue mostrando la del pedido, no la de la ficha.
      const saved = ownsAddress && originalClient ? withFirstAddress(updated, addressOf(clientToFormFields(originalClient))) : updated;
      setClientFound(saved);
      setOriginalClient(saved);
      toast.success("Cliente actualizado");
    } catch (error) {
      toast.error(clientSaveErrorMessage(error));
    }
  };

  /* ---------------- Totales ---------------- */
  // El bruto debe coincidir con lo enviado al backend, incluso cuando un
  // precio manual supera el PVP, para no compensar descuentos de otras líneas.
  const subtotalBruto = saleCart.reduce(
    (acc, p) => acc + getOrderItemPricing(p).unitPrice * p.quantity,
    0,
  );
  // Subtotal neto (precio de cierre real, después de descuentos/packs; FEAT-32 M6a: el neto del motor)
  const subtotal = saleCart.reduce((acc, p) => acc + (p.lineTotal ?? p.price * p.quantity), 0);
  // Total de descuentos por item, derivado (bruto - neto)
  const totalItemDiscounts = Math.max(0, subtotalBruto - subtotal);
  // Si INCLUIDO, los precios ya incluyen impuestos
  const taxes = taxMode === "INCLUIDO" ? 0 : subtotal * 0.18;

  const grandTotal = subtotal + taxes + shippingTotal;

  /* ---------------- FEAT-39 T6 (6.1, 6.2): couriers del canal y tipo de entrega ---------------- */
  // Las ventas de Live tienen reglas propias: su entrega siempre es a domicilio o agencia, con todos los datos.
  const isLiveOrder = orderData?.externalSource === "POWIP_LIVE";
  const agencyDeliveryAllowed = !isLiveOrder || !!orderData?.deliverySnapshot;
  const pickupOffered = !isLiveOrder || !orderData?.deliverySnapshot;
  const saleChannelId = orderDetails.salesChannelId || orderData?.salesChannelId || null;
  // C1: los couriers habilitados en la tienda y el canal. Si no responde, la lista de la empresa (como antes).
  const saleCouriers = useSaleCouriers(companyId, origin.storeId, saleChannelId);
  const fallbackCouriers = useMemo(() => fallbackSaleCouriers(couriers), [couriers]);
  const courierOptions = saleCouriers.data?.couriers ?? fallbackCouriers;
  const usingFallbackCouriers = !saleCouriers.data;
  // Sin la lista de C1, se espera la de la empresa (como antes); con C1, no.
  const couriersListLoading = usingFallbackCouriers && isLoadingCouriers;
  const chosenCourier = courierOptions.find((courier) => courier.name === orderDetails.enviaPor) ?? null;
  const chosenIsOther = orderDetails.enviaPor === OTHER_COURIER;
  // Venta nueva: cambió la tienda o el canal y la lista nueva no llegó (se ve la anterior). Con un courier de la lista no
  // se registra hasta que llegue; si falla o tarda más que el tope, se usa la de la empresa (nunca traba para siempre).
  const saleCouriersStale = !orderId && !!saleCouriers.data && !saleCouriers.fresh && !!orderDetails.enviaPor && !chosenIsOther;
  // Edición: el courier guardado se muestra aunque ya no esté en la lista (no se borra).
  const savedCourierOutside = !!orderId && !!orderDetails.enviaPor && !chosenIsOther && !chosenCourier ? orderDetails.enviaPor : null;
  const chosenMode: DeliveryMode | null = !orderDetails.enviaPor
    ? null
    : chosenIsOther
      ? "AMBOS"
      : (chosenCourier?.deliveryMode ?? fallbackDeliveryMode(orderDetails.enviaPor));
  const deliveryChoices = chosenMode ? deliveryChoicesOf(chosenMode, agencyDeliveryAllowed) : [];
  // Un pedido guardado con un tipo que el courier ya no da lo sigue mostrando (no se cambia solo).
  const visibleDeliveryChoices =
    orderDetails.deliveryType && orderDetails.deliveryType !== DeliveryType.RETIRO_TIENDA && !deliveryChoices.includes(orderDetails.deliveryType)
      ? [DeliveryType.DOMICILIO, DeliveryType.PUNTO_EXTERNO].filter((type) => type === orderDetails.deliveryType || deliveryChoices.includes(type))
      : deliveryChoices;
  // Pedido anterior a la entrega por agencia en el que se eligió un courier que entrega en agencia: queda a domicilio.
  const legacyAgencyNote = agencyForcedHome && chosenMode === "AGENCIA";
  const shalomChosen = isShalomCourier(chosenCourier ?? (orderDetails.enviaPor && !chosenIsOther ? { name: orderDetails.enviaPor } : null));
  // El id va con la lista de C1 y, si el nombre no está ahí, con la de la empresa (como antes).
  const selectedCourierId = chosenCourier?.courierId ?? couriers.find((courier) => courier.name === orderDetails.enviaPor)?.id ?? null;

  const clearAgency = () => {
    setShalomAgencyApiName("");
    setShalomAgencyId("");
    if (!isLiveOrder) setOrderDeliveryAgency("");
  };

  const handleShippingMethodChange = (value: string) => {
    setCourierDropped(null);
    setShalomCatalogDown(false);
    clearAgency();
    if (value === PICKUP_OPTION) {
      setAgencyForcedHome(false);
      setOrderDetails((prev) => ({ ...prev, enviaPor: undefined, deliveryType: DeliveryType.RETIRO_TIENDA, entregaEn: "SUCURSAL" }));
      // Retira en la tienda = sin envío: el monto anterior (de la regla o escrito) no se cobra.
      setShippingTotal(0);
      setShippingTotalDisplay("");
      setShippingManual(false);
      setShippingFromRule(false);
      setEnvioElegido(null);
      return;
    }
    // Edición: al volver de «Retira en la tienda» vuelve el envío guardado (y su regla, que no se manda), salvo que el
    // pedido ya estuviera guardado como retiro o se esté recalculando (lo pone la regla).
    if (
      orderId && orderData && orderDetails.deliveryType === DeliveryType.RETIRO_TIENDA &&
      orderData.deliveryType !== DeliveryType.RETIRO_TIENDA && !shippingRecalc
    ) {
      const saved = Number(orderData.shippingTotal) || 0;
      setShippingTotal(saved);
      setShippingTotalDisplay(saved === 0 ? "" : String(saved));
      setShippingManual(false);
      setShippingFromRule(false);
    }
    const mode = value === OTHER_COURIER
      ? "AMBOS"
      : (courierOptions.find((courier) => courier.name === value)?.deliveryMode ?? fallbackDeliveryMode(value));
    const choices = deliveryChoicesOf(mode, agencyDeliveryAllowed);
    setAgencyForcedHome(mode === "AGENCIA" && !agencyDeliveryAllowed);
    setOrderDetails((prev) => ({
      ...prev,
      enviaPor: value,
      deliveryType: prev.deliveryType && choices.includes(prev.deliveryType) ? prev.deliveryType : choices[0],
      entregaEn: "DOMICILIO",
    }));
  };

  const handleDeliveryTypeChoice = (type: DeliveryType) => {
    if (type === orderDetails.deliveryType) return;
    if (type !== DeliveryType.PUNTO_EXTERNO) clearAgency();
    setOrderDetails((prev) => ({ ...prev, deliveryType: type }));
  };

  // «A domicilio» con una agencia de Shalom escrita como dirección: se ofrece pasar a «Recojo en agencia».
  const chosenAddress = ((secondChosen && secondAddress?.address) || clientForm.address).trim();
  const agencyAsAddress =
    orderDetails.deliveryType === DeliveryType.DOMICILIO &&
    deliveryChoices.includes(DeliveryType.PUNTO_EXTERNO) &&
    /\bshalom\b/i.test(chosenAddress);

  // Venta nueva: si la tienda o el canal no habilitan el courier elegido, se saca (con la agencia) y se avisa; si el
  // courier ya no da el tipo de entrega elegido (llegó su ficha), pasa al suyo.
  useEffect(() => {
    if (orderId || !orderDetails.enviaPor || orderDetails.enviaPor === OTHER_COURIER) return;
    const name = orderDetails.enviaPor;
    const option = courierOptions.find((courier) => courier.name === name);
    if (!option) {
      if (!saleCouriers.fresh) return;
      setCourierDropped(name);
      setShalomCatalogDown(false);
      setShalomAgencyApiName("");
      setShalomAgencyId("");
      setOrderDeliveryAgency("");
      setOrderDetails((prev) => ({ ...prev, enviaPor: undefined, deliveryType: undefined }));
      return;
    }
    const choices = deliveryChoicesOf(option.deliveryMode, true);
    if (orderDetails.deliveryType && !choices.includes(orderDetails.deliveryType)) {
      if (choices[0] !== DeliveryType.PUNTO_EXTERNO) {
        setShalomAgencyApiName("");
        setShalomAgencyId("");
        setOrderDeliveryAgency("");
      }
      setOrderDetails((prev) => ({ ...prev, deliveryType: choices[0] }));
    }
  }, [orderId, orderDetails.enviaPor, orderDetails.deliveryType, courierOptions, saleCouriers.fresh]);

  /* ---------------- FEAT-39 T3b: envío cobrado según la regla de la tienda y el canal ---------------- */
  const shipsToCustomer =
    orderDetails.deliveryType === DeliveryType.DOMICILIO || orderDetails.deliveryType === DeliveryType.PUNTO_EXTERNO;
  const saleIsCod = leadId
    ? leadCollectionCondition === "COD"
    : ["CONTRA_ENTREGA", "CONTRAENTREGA"].includes(paymentMethod) || (!!orderId && orderData?.paymentCondition === "COD");
  // Las reglas están en soles: una venta en otra moneda no se cotiza. En una venta guardada, solo con «Recalcular».
  const quotableCurrency = !leadId || leadCurrency === "PEN";
  const hasQuoteDestination =
    !!origin.storeId && !!destination.department.trim() && !!destination.province.trim() && !!destination.district.trim();
  const canQuote = shipsToCustomer && quotableCurrency && hasQuoteDestination;
  const quoteEnabled = canQuote && (!orderId || shippingRecalc);
  const atAgency = orderDetails.deliveryType === DeliveryType.PUNTO_EXTERNO && !!orderDeliveryAgency.trim();
  const shippingQuoteInput: ShippingQuoteInput | null = quoteEnabled
    ? {
        storeId: origin.storeId,
        channelId: saleChannelId,
        courierId: selectedCourierId,
        destination: {
          department: destination.department,
          province: destination.province,
          district: destination.district,
          ...(atAgency ? { agencyKey: shalomAgencyId || null, agencyName: agencyNameOf(orderDeliveryAgency) } : {}),
        },
        purchaseAmount: Math.max(0, Math.round((subtotal + taxes) * 100) / 100),
        cod: saleIsCod,
      }
    : null;
  const shippingQuote = useShippingQuote(companyId, shippingQuoteInput);
  const freshQuote = shippingQuote.fresh ? shippingQuote.quote : null;
  // Lo que dice la regla va al campo, salvo que el vendedor haya escrito el monto. «Por coordinar» y «no envío» lo dejan vacío.
  useEffect(() => {
    if (!freshQuote || shippingManual) return;
    const charged = chargedFromQuote(freshQuote);
    setShippingTotal(charged ?? 0);
    setShippingTotalDisplay(charged == null ? "" : String(charged));
    setShippingFromRule(true);
  }, [freshQuote, shippingManual]);
  // Sin cotización vigente (falló, cambió el cliente, pasó a «Retiro en tienda»…), lo que había puesto la regla se saca:
  // no se guarda el monto de otro destino sin su regla. Mientras calcula, queda (el registro está trabado).
  useEffect(() => {
    if (!shippingFromRule || shippingManual || freshQuote || (quoteEnabled && shippingQuote.loading)) return;
    // Al editar vuelve lo guardado; en una venta nueva, vacío.
    const fallback = orderId ? Number(orderData?.shippingTotal) || 0 : 0;
    setShippingTotal(fallback);
    setShippingTotalDisplay(fallback === 0 ? "" : String(fallback));
    setShippingFromRule(false);
  }, [shippingFromRule, shippingManual, freshQuote, quoteEnabled, shippingQuote.loading, orderId, orderData?.shippingTotal]);
  const shippingPending = quoteEnabled && !shippingManual && shippingQuote.loading;
  // 6.5 (D-B): «no envío», «por coordinar» o la cotización caída piden el monto escrito («0» vale; borrar no cuenta).
  const shippingNeed = shippingNeedsAmount({
    shipsToCustomer,
    quoteEnabled,
    quote: freshQuote,
    quoteError: shippingQuote.error,
    // FEAT-43 T2: con la opción elegida a mano, el monto lo pide «¿Quién paga el envío?».
    manualText: envioElegido ? "0" : shippingManual ? shippingTotalDisplay : null,
  });
  // Qué regla calculó lo cobrado: «Monto manual» si lo escribió el vendedor; sin cotización vigente, no se manda.
  const shippingRuleToSave: string | null | undefined = !shipsToCustomer
    ? undefined
    : shippingManual
      ? MANUAL_SHIPPING_RULE
      : freshQuote
        ? freshQuote.rule.label.slice(0, 120)
        : undefined;
  const handleShippingText = (text: string) => {
    // FEAT-39 T3b: lo escrito a mano manda; la regla ya no lo pisa.
    setShippingManual(true);
    setShippingTotalDisplay(text);
    // Solo actualizar el valor numérico si es un número válido (no estados intermedios como "10.").
    if (text === "" || !text.endsWith(".")) setShippingTotal(text === "" ? 0 : Number(text));
  };
  // «Volver al calculado» o el monto escrito y borrado (V5: vacío no vale): con la regla, la cotización vuelve a poner
  // su monto (si no da monto —por coordinar, no disponible o error— se sigue pidiendo); sin cotizar, vuelve lo guardado
  // (en una venta nueva, nada).
  const backToCalculatedShipping = () => {
    setShippingManual(false);
    setEnvioElegido(null);
    if (quoteEnabled) return;
    const base = orderId ? Number(orderData?.shippingTotal) || 0 : 0;
    setShippingTotal(base);
    setShippingTotalDisplay(base === 0 ? "" : String(base));
  };
  // FEAT-43 T2: quién paga = lo elegido a mano; si no, el monto escrito, la regla del canal o lo guardado en la venta.
  const envioPropio = guiasV23 && shipsToCustomer;
  const envioEnAgencia = orderDetails.deliveryType === DeliveryType.PUNTO_EXTERNO;
  const envioGuardado = orderId ? modoGuardado(orderData?.fletePaga, Number(orderData?.shippingTotal) || 0) : null;
  const envioRegla = quoteEnabled ? modoDeRegla(freshQuote) : envioGuardado;
  const envioModo: EnvioModo | null =
    envioElegido ??
    (shippingManual && shippingTotalDisplay.trim() !== "" && !(envioRegla === "cliente" && !envioEnAgencia)
      ? shippingTotal > 0 ? "cobrar" : "gratis"
      : envioRegla);
  const courierAceptaCliente = courierOptions.find((courier) => courier.name === orderDetails.enviaPor)?.aceptaClientePaga !== false;
  const envioSinMonto = !envioPropio
    ? null
    : envioModo === "gratis"
      ? "Lo asume el negocio."
      : envioModo === "cliente" && envioEnAgencia
        ? `El cliente se lo paga a ${agenciaDe(orderDetails.enviaPor ?? null, envioEnAgencia)} al recoger.`
        : null;
  // Una venta guardada antes de esta opción no obliga a definirla para poder editarla.
  const envioError =
    envioPropio && !shippingPending && (!orderId || envioElegido || shippingRecalc)
      ? errorEnvio({ modo: envioModo, monto: shippingTotal, aceptaCliente: courierAceptaCliente, courier: orderDetails.enviaPor ?? null })
      : null;
  const fletePagaToSave = envioPropio && envioModo && (!orderId || envioElegido || shippingManual || shippingRecalc) ? fletePagaDe(envioModo) : undefined;
  const elegirEnvio = (modo: EnvioModo) => {
    // Volver a lo que dice la regla no es un cambio a mano.
    if (modo === envioRegla) {
      if (envioElegido || shippingManual) backToCalculatedShipping();
      return;
    }
    setEnvioElegido(modo);
    setShippingManual(true);
    const tarifa = modo === "cliente" && !envioEnAgencia ? (freshQuote?.estimate?.cost ?? 0) : 0;
    const monto = modo === "gratis" || (modo === "cliente" && envioEnAgencia) ? 0 : shippingTotal > 0 ? shippingTotal : tarifa;
    setShippingTotal(monto);
    setShippingTotalDisplay(monto > 0 ? String(monto) : modo === "gratis" || (modo === "cliente" && envioEnAgencia) ? "0" : "");
  };
  // Pasó a recoger en agencia con «Cliente paga»: lo cobra el courier, la venta queda en 0 para no cobrarlo dos veces.
  const envioDebeSerCero = envioSinMonto !== null && shippingTotal > 0 && !shippingPending;
  useEffect(() => {
    if (!envioDebeSerCero) return;
    setShippingTotal(0);
    setShippingTotalDisplay("0");
  }, [envioDebeSerCero]);
  const shippingIdleHint = !quotableCurrency
    ? "La regla de envío se aplica a ventas en soles: escribe el monto."
    : !hasQuoteDestination
      ? "Se calcula con la regla del canal cuando completes el destino del cliente."
      : undefined;

  const saldoAplicado = usarSaldo ? saldoQueEntra(saldoDisponible, grandTotal, advancePayment) : 0;
  const pendingPayment = Math.max(grandTotal - (leadId ? leadApproved : montoYaAprobado) - advancePayment - saldoAplicado, 0);

  /* ---------------- Validaciones ---------------- */

  const hasValidCart =
    cart.length > 0 && cart.every((item) => item.quantity > 0 && item.price >= 0);
  // FEAT-32 M6a (§5.10): en la venta nueva toda línea lleva SKU.
  const linesMissingSku = saleEngineOn ? linesWithoutSku(cart) : [];
  // FEAT-32 M6b (§7.17): un pack «a elegir» sin la talla y el color de cada unidad no se puede registrar.
  const linesMissingChoice = linesWithIncompleteChoice(cart);

  const hasValidCourier = Boolean(orderDetails.enviaPor) &&
    (Boolean(orderId) || chosenIsOther || !!chosenCourier);
  const hasDeliveryAgency = !!orderDeliveryAgency.trim();
  // Shalom: la agencia de destino es opcional (salvo Live). Sin agencia el pedido queda «Por confirmar» y se elige
  // después (Gestión CC); sin agencia no se genera ni se envía la guía.
  const shalomAgencyOptional = shalomChosen && orderDetails.deliveryType === DeliveryType.PUNTO_EXTERNO && !isLiveOrder;
  const shalomAgencyPending = shalomAgencyOptional && !hasDeliveryAgency;

  // Un pedido guardado con dirección propia se puede editar aunque no tenga courier (p. ej. importado).
  const courierOrSaved = hasValidCourier || !!orderData?.deliverySnapshot;
  const hasValidDelivery = isLiveOrder && orderData?.deliverySnapshot
    ? orderDetails.deliveryType === DeliveryType.DOMICILIO ||
      (orderDetails.deliveryType === DeliveryType.PUNTO_EXTERNO && hasDeliveryAgency)
    : orderDetails.deliveryType === DeliveryType.RETIRO_TIENDA ||
    (orderDetails.deliveryType === DeliveryType.DOMICILIO && courierOrSaved) ||
    (orderDetails.deliveryType === DeliveryType.PUNTO_EXTERNO && courierOrSaved && (hasDeliveryAgency || shalomChosen));
  const deliveryChecklistMessage =
    !orderDetails.deliveryType || (!orderData?.deliverySnapshot && orderDetails.deliveryType !== DeliveryType.RETIRO_TIENDA && !hasValidCourier)
      ? "Elige el método de envío"
      : hasValidDelivery && shalomChosen && orderDetails.deliveryType === DeliveryType.PUNTO_EXTERNO && !hasDeliveryAgency
        ? "Agencia de Shalom por confirmar"
        : orderDetails.deliveryType === DeliveryType.PUNTO_EXTERNO && !agencyDeliveryAllowed
        // Pedido antiguo guardado en agencia sin entrega propia: el campo de agencia no se ofrece (no se puede guardar).
        ? "Este pedido no admite recojo en agencia: elige «A domicilio» u otro método de envío"
        : orderDetails.deliveryType === DeliveryType.PUNTO_EXTERNO && !hasDeliveryAgency
          ? "Elige la agencia de destino"
          : "Configura el método de entrega";

  const handleShalomAgencySelect = (agency: ShalomAgencyOption) => {
    setShalomAgencyApiName(agency.api_name);
    setShalomAgencyId(String(agency.id_agencia));
    setOrderDeliveryAgency(`Shalom — ${agency.nombre_agencia}`.slice(0, 150));
  };

  const hasValidPayments = !!leadId || orderData?.commercialStage === "LEAD" || !!paymentMethod;

  // La misma validación habilita la venta y valida clientes nuevos o encontrados.
  const hasValidDocumentForRegion = Object.keys(clientDocumentErrors).length === 0;

  // Los clientes nuevos requieren todos los datos mínimos; el distrito actual
  // también es obligatorio para clientes existentes.
  const hasValidClientForNew =
    (isNotFound || isSearchError) &&
    !!clientForm.fullName.trim() &&
    !!clientForm.province.trim() &&
    !!clientForm.department.trim() &&
    hasValidClientDistrict &&
    !!clientForm.address.trim();
  const hasValidClient = (!!clientFound || hasValidClientForNew) && hasValidClientDistrict && !clientDataBlocked;

  const atAgencyType = orderDetails.deliveryType === DeliveryType.PUNTO_EXTERNO;
  const shipsOrder = orderDetails.deliveryType === DeliveryType.DOMICILIO || atAgencyType;
  const pickupError = shipsOrder ? pickupContactError(pickupContact, atAgencyType) : null;
  const secondError = shipsOrder ? secondAddressError(secondAddress, atAgencyType) : null;

  // Validar pagos v2.0 (11.3): todo pago que no es efectivo lleva Nº de operación y captura.
  // Al editar solo se exige si el pago cambió respecto a lo guardado.
  const paymentNeedsProof =
    !leadId &&
    orderData?.commercialStage !== "LEAD" &&
    advancePayment > 0 &&
    PAYMENT_METHODS_WITH_PROOF.includes(paymentMethod) &&
    (!orderData ||
      (pendingPaymentsCount <= 1 &&
        (!prefilledPayment ||
          Math.round(advancePayment * 100) !== Math.round(prefilledPayment.amount * 100) ||
          paymentMethod !== prefilledPayment.method)));
  // El Nº de operación se pide siempre; la captura, salvo que el administrador exente el perfil.
  // Aquí solo se avisa en pantalla: el pedido se guarda primero y la captura se sube después.
  const paymentProofRequired = paymentNeedsProof && !proofPolicy.exempt;
  const paymentProofOk =
    !paymentNeedsProof ||
    (nroOperacionValido(paymentOperationNo) && (!paymentProofRequired || !!paymentProofFile || (!!pendingProofUpload)));
  const operationCheck = useOperationCheck(paymentNeedsProof ? paymentMethod : "", paymentOperationNo);

  const canSubmit =
    paymentProofOk &&
    !pickupError &&
    !secondError &&
    (!leadId || (!!commercialLead && commercialLead.id === leadId && loadedLeadScope === actorScope && !leadLoading && !leadError && (!commercialLead.storeId || commercialLead.storeId === origin.storeId) && /^[A-Z]{3}$/.test(leadCurrency) && !!leadCollectionCondition)) &&
    !!saleContext.data &&
    !saleContext.isError &&
    origin.hasStore &&
    origin.hasInventory &&
    (!orderId || !!orderData) &&
    hasValidClient &&
    hasValidDocumentForRegion &&
    !clientEmailError &&
    hasValidCart &&
    !validateSaleUnits(cart) &&
    !unknownVariantIds &&
    !pendingTrackedSale &&
    !!orderDetails.orderType &&
    hasValidSalesChannel &&
    !!orderDetails.closingChannel &&
    hasValidDelivery &&
    hasValidPayments &&
    !linesMissingSku.length &&
    !linesMissingChoice.length &&
    !packsEngine.pvsOpen &&
    !shippingPending &&
    !shippingNeed &&
    !envioError &&
    !saleCouriersStale;

  const checklist = [
    { ok: origin.hasStore, msg: "Selecciona la tienda de la venta" },
    { ok: origin.hasInventory, msg: "Selecciona el almacén de salida" },
    { ok: hasValidCart, msg: "Agrega al menos un producto al carrito" },
    ...(linesMissingSku.length ? [{ ok: false, msg: `Hay productos sin SKU: ${linesMissingSku.map((line) => line.productName).join(", ")}` }] : []),
    ...(linesMissingChoice.length ? [{ ok: false, msg: `Elige talla y color de ${linesMissingChoice.map((line) => line.productName).join(", ")}` }] : []),
    ...(cart.some((line) => isTracked(line.trackingMode)) ? [{ ok: !validateSaleUnits(cart), msg: validateSaleUnits(cart) || "IMEI/series seleccionados" }] : []),
    {
      ok: hasValidClient,
      msg: formEnabled && !hasValidClientDistrict
        ? "Selecciona el distrito del cliente"
        : "Completa los datos del cliente (nombre, dirección y distrito)",
    },
    ...(clientDataBlocked ? [{ ok: false, msg: "Corrige el celular del cliente antes de continuar" }] : []),
    ...(pickupError ? [{ ok: false, msg: pickupError }] : []),
    ...(secondError ? [{ ok: false, msg: secondError }] : []),
    {
      ok: hasValidDocumentForRegion,
      msg: "Completa el documento de identidad del cliente (obligatorio para ventas de provincia)",
    },
    ...(clientEmailError ? [{ ok: false, msg: "Corrige el correo electrónico del cliente" }] : []),
    { ok: !!orderDetails.orderType, msg: "Selecciona el tipo de orden" },
    { ok: hasValidSalesChannel, msg: "Selecciona el canal de venta de esta tienda" },
    { ok: !!orderDetails.closingChannel, msg: "Selecciona el canal de cierre" },
    { ok: hasValidDelivery, msg: deliveryChecklistMessage },
    ...(saleCouriersStale ? [{ ok: false, msg: "Cargando los couriers del canal…" }] : []),
    ...(shippingPending ? [{ ok: false, msg: "Calculando el envío…" }] : []),
    ...(shippingNeed ? [{ ok: false, msg: SHIPPING_NEED_MESSAGE[shippingNeed] }] : []),
    ...(envioError && !shippingNeed ? [{ ok: false, msg: envioError }] : []),
    { ok: hasValidPayments, msg: "Selecciona el método de pago" },
  ];
  const checklistDone = checklist.filter((c) => c.ok).length;
  const checklistPct = Math.round((checklistDone / checklist.length) * 100);

  const clientChanges = originalClient ? buildClientUpdatePayload(originalClient, clientForm) : {};
  // La dirección de un pedido guardado que se envía es del pedido: nunca se reescribe en la ficha al editarlo.
  const ownsAddress = !!orderData && shipsOrder && (!isLiveOrder || !!orderData.deliverySnapshot);
  const { sharedClientChanges, deliveryChanges: destinationChanges } = splitOrderClientChanges(clientChanges, ownsAddress);
  const savedSnapshot = orderData?.deliverySnapshot;
  const agencyChanged = ownsAddress && atAgencyType && orderDeliveryAgency.trim() !== (savedSnapshot?.agency ?? "").trim();
  const agencyPatch = agencyChanged
    ? { agency: orderDeliveryAgency.trim() || null, ...(shalomAgencyId ? { agencyId: shalomAgencyId } : {}) }
    : undefined;
  const deliveryChanges = agencyPatch ? { ...destinationChanges, ...agencyPatch } : destinationChanges;
  // Con segunda dirección (ahora o antes) se compara y se envía la entrega completa.
  const savedAddresses = orderData
    ? orderAddresses(addressOf(clientToFormFields(orderData.customer)), savedSnapshot)
    : null;
  const nextDestination = destinationPayload(addressOf(clientForm), secondAddress, secondChosen);
  const addressesChanged = !!savedAddresses && (!!secondAddress || !!savedAddresses.second) &&
    JSON.stringify(nextDestination) !== JSON.stringify(destinationPayload(savedAddresses.first, savedAddresses.second, savedAddresses.secondChosen));
  const deliveryUpdate = (customerId: string) => {
    if (!ownsAddress || !orderData) return undefined;
    // Cambio de cliente, segunda dirección o pedido anterior que recién pasa a enviarse: va la entrega completa.
    const startsShipping = !savedSnapshot && orderData.deliveryType !== orderDetails.deliveryType;
    if (customerId !== orderData.customer.id || addressesChanged || startsShipping) {
      return {
        ...nextDestination,
        agency: atAgencyType ? orderDeliveryAgency.trim() || null : null,
        ...(atAgencyType && shalomAgencyId ? { agencyId: shalomAgencyId } : {}),
      };
    }
    return secondAddress || savedAddresses?.second ? agencyPatch : deliveryChanges;
  };
  const hasClientChanges = Object.keys(clientChanges).length > 0 || agencyChanged || addressesChanged;
  const nextPickup = shipsOrder ? pickupContactPayload(pickupContact) : null;
  const pickupChanged = JSON.stringify(nextPickup) !== JSON.stringify(pickupContactPayload(pickupContactForm(orderData?.pickupContact)));

  if (!auth) return null;

  return (
    <div className="flex h-screen w-full">
      <main className="flex-1 overflow-auto bg-gradient-to-b from-muted/40 to-transparent">
        {pendingTrackedSale && <PendingSaleRecovery operation={pendingTrackedSale} storageKey={trackedSaleKey} disabled={isSubmitting} requestParams={hiddenPhoneParams(crmCtx)} onCorrect={() => setPendingTrackedSale(null)} onResolved={(saved) => {
          const recovered = pendingTrackedSale;
          setPendingTrackedSale(null);
          toast.success("Venta recuperada. Revisa la confirmación de sus unidades.");
          if (paymentProofFile) toast.info("Vuelve a adjuntar el comprobante de pago si aún no se guardó.");
          if (orderId === saved.id) setOrderData(saved);
          // Desde un chat se vuelve a él, como al registrar: abrir la edición mostraría el teléfono. Solo se enlaza
          // si la venta se registró desde este mismo chat (la operación pendiente no es de un chat en particular).
          else if (crmCtx) {
            const ctx = crmCtx;
            const sameChat = recovered?.payload.conversationId === ctx.conversationId;
            void (sameChat ? linkSaleToConversation(ctx, { id: saved.id, orderNumber: saved.orderNumber }) : Promise.resolve(false)).finally(() => {
              resetForm();
              router.push(ctx.returnTo);
            });
          } else if (recovered && isHiddenPhoneOperation(recovered)) {
            resetForm();
            router.push("/ventas");
          }
          else router.replace(`/registrar-venta?orderId=${encodeURIComponent(saved.id)}`);
        }} />}
        <fieldset disabled={Boolean(pendingTrackedSale)} className={pendingTrackedSale ? "pointer-events-none opacity-60" : ""}>

        <div className="mx-auto max-w-[1400px] p-6 space-y-6 lg:p-8">
          {/* Header */}
          <div className="flex items-center gap-4">
            {isEditingCcCodOrder ? (
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => setCustomerServiceOpen(true)}
              >
                <ArrowLeft className="h-4 w-4 mr-1" />
                Volver
              </Button>
            ) : (
              <Link href={returnTo ?? crmCtx?.returnTo ?? "/ventas"}>
                <Button variant="outline" size="sm" className="rounded-full">
                  <ArrowLeft className="h-4 w-4 mr-1" />
                  Volver
                </Button>
              </Link>
            )}
            <HeaderConfig title={leadId ? "Confirmar compra del Lead" : isEditingCcCodOrder ? "Editar pedido" : orderData?.commercialStage === "LEAD" ? "Editar pedido del Lead" : "Registrar pedido"} description={leadId ? "Confirma la compra acordada con el cliente" : isEditingCcCodOrder ? "Actualiza los datos y continúa en la ficha del pedido" : "La venta requiere confirmación de compra del vendedor"} />
          </div>

          {returnTo && !isEditingCcCodOrder && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-500/10 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Editá el <b>tipo de entrega</b> en &quot;Detalles de la venta&quot; y guardá con
                &quot;Actualizar venta&quot;. Al guardar volverás a Por Despachar con tu selección
                para revisar la generación de guía; la guía no se genera automáticamente. Si tocás
                &quot;Volver&quot; sin guardar, no se aplica ningún cambio.
              </span>
            </div>
          )}

          {orderId && orderLoadError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 p-3 text-sm"
            >
              <span>No se pudo cargar la venta.</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadOrder()}
                disabled={orderLoading}
              >
                Reintentar
              </Button>
            </div>
          )}

          {leadId && (
            <div
              role={leadError ? "alert" : "status"}
              className="rounded-xl border p-4 text-sm space-y-2"
            >
              {leadLoading ? (
                <p>Cargando Lead y anticipos…</p>
              ) : leadError ? (
                <p className="text-destructive">{leadError}</p>
              ) : (
                <>
                  <p>
                    <strong>{commercialLead?.contactName ?? "Lead"}</strong> ·{" "}
                    {commercialLead?.type?.name ?? commercialLead?.typeCode}
                  </p>
                  {commercialLead?.contactEmail ? (
                    <p>{commercialLead.contactEmail}</p>
                  ) : null}
                  {Object.keys(commercialLead?.customFields ?? {}).length >
                  0 ? (
                    <dl className="grid gap-1 sm:grid-cols-2">
                      {Object.entries(commercialLead?.customFields ?? {}).map(
                        ([key, value]) => (
                          <div key={key}>
                            <dt className="font-medium">
                              {commercialLead?.type?.fields.find(
                                (field) => field.key === key,
                              )?.label ?? key}
                            </dt>
                            <dd className="break-words">
                              {typeof value === "object"
                                ? JSON.stringify(value)
                                : String(value ?? "—")}
                            </dd>
                          </div>
                        ),
                      )}
                    </dl>
                  ) : null}
                  <p>
                    Anticipos aprobados: {leadCurrency || "Moneda pendiente"}{" "}
                    {leadApproved.toFixed(2)} · Pendientes:{" "}
                    {leadPending.toFixed(2)}. Se vincularán sin volver a
                    cobrarlos.
                  </p>
                  <Label htmlFor="lead-collection-condition">
                    Condición de cobro *
                  </Label>
                  <select
                    id="lead-collection-condition"
                    value={leadCollectionCondition}
                    disabled={leadAttemptFrozen}
                    onChange={(event) =>
                      setLeadCollectionCondition(
                        event.target.value as "COD" | "PREPAID",
                      )
                    }
                    className="h-10 rounded border bg-background px-3"
                  >
                    <option value="">Selecciona cómo se cobrará</option>
                    <option value="COD">Contra entrega</option>
                    <option value="PREPAID">Pago previo</option>
                  </select>
                  <Label htmlFor="lead-order-currency">
                    Moneda del pedido *
                  </Label>
                  <Input
                    id="lead-order-currency"
                    value={leadCurrency}
                    maxLength={3}
                    disabled={!!commercialLead?.currency || leadAttemptFrozen}
                    onChange={(event) =>
                      setLeadCurrency(event.target.value.toUpperCase())
                    }
                    placeholder="PEN, USD…"
                    className="max-w-40"
                  />
                </>
              )}
              <Link className="underline" href={commercialLeadHref(leadId)}>
                Volver al Lead y gestionar anticipos
              </Link>
              {leadAttemptFrozen && (
                <p>
                  El reintento conserva el mismo pedido y comando. Revisa el
                  Lead antes de iniciar una confirmación distinta.
                </p>
              )}
            </div>
          )}
          {isEditingCcCodOrder && orderData?.commercialStage === "LEAD" && (
            <p role="status" className="rounded-xl border p-4 text-sm">
              Guarda los datos para continuar con la confirmación desde la ficha
              del pedido.
            </p>
          )}
          {!isEditingCcCodOrder && orderData?.commercialStage === "LEAD" &&
            orderData.commercialLeadId && (
              <p role="status" className="rounded-xl border p-4 text-sm">
                Este documento pertenece a un Lead. Guardar sus datos no
                confirma la compra.{" "}
                <Link
                  className="underline"
                  href={commercialLeadHref(orderData.commercialLeadId)}
                >
                  Volver al Lead para confirmar
                </Link>
              </p>
            )}
          {pendingProofUpload && (
            <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              El pedido ya está guardado. Falta guardar el comprobante de pago.
              El archivo sigue seleccionado: pulsa «Reintentar comprobante» para
              terminar sin volver a registrar la venta.
            </div>
          )}

          <div className="grid gap-6 items-start lg:grid-cols-[1fr_400px]">
            <div className="space-y-6 min-w-0" inert={!!pendingProofUpload || (!!leadId && (leadLoading || !!leadError || leadAttemptFrozen))}>
              {/* Cliente */}
              <Card>
                <CardHeader>
                  <CardTitle>
                    <SectionTitle icon={User} hint="Busca por teléfono, nombre o DNI, o crea uno nuevo">
                      Cliente
                    </SectionTitle>
                  </CardTitle>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Un solo campo: teléfono, nombre o DNI */}
                  <div className="space-y-1">
                    <Label htmlFor="client-query">Número de teléfono, nombre o DNI</Label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input
                        id="client-query"
                        className={cn(
                          "min-w-0 flex-1",
                          isFound && "border-green-500 focus-visible:ring-green-500",
                          (isNotFound || isSearchError) && "border-amber-400 focus-visible:ring-amber-400",
                        )}
                        placeholder="Ej. 987654321, 45678912 o María Quispe"
                        autoComplete="off"
                        value={clientQuery}
                        onChange={(e) => {
                          setClientQuery(e.target.value);
                          setClientMatches([]);
                          setQueryHint("");
                          if (!isIdle) setSearchState("idle");
                        }}
                        onKeyDown={(e) => e.key === "Enter" && searchClient()}
                      />
                      <Button
                        className="w-full sm:w-auto"
                        aria-label="Buscar cliente"
                        onClick={searchClient}
                        disabled={loadingClient}
                      >
                        {loadingClient ? (
                          <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                        ) : (
                          <Search className="h-4 w-4" />
                        )}
                      </Button>

                      {(isFound || isNotFound || isSearchError || clientMatches.length > 0) && (
                        <Button variant="ghost" size="icon" aria-label="Limpiar cliente" onClick={clearClient}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Celular de 9 dígitos, DNI de 8 o nombre. Si el celular es de otro país, escríbelo con + y el código.
                    </p>

                    {!loadingClient && queryHint && (
                      <p role="alert" className="text-xs text-destructive">
                        {queryHint}
                      </p>
                    )}
                    {!loadingClient && clientMatches.length > 0 && (
                      <ul aria-label="Clientes encontrados" className="divide-y rounded-md border text-sm">
                        {clientMatches.map((match) => (
                          <li key={match.id}>
                            <button
                              type="button"
                              className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left hover:bg-muted"
                              onClick={() => selectClient(match)}
                            >
                              <span className="font-medium">{match.fullName}</span>
                              <span className="text-xs text-muted-foreground">
                                {[match.documentNumber ? `${match.documentType ?? "Doc."} ${match.documentNumber}` : "", match.phoneNumber]
                                  .filter(Boolean)
                                  .join(" · ") || "Sin documento ni teléfono"}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {loadingClient && (
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="h-3 w-3 animate-spin rounded-full border-2 border-muted-foreground/40 border-t-transparent" />
                        Buscando cliente…
                      </p>
                    )}
                    {!loadingClient && isFound && (
                      <p className="flex items-center gap-1.5 text-xs text-green-700 dark:text-green-400">
                        <Check className="h-3.5 w-3.5" />
                        Cliente encontrado: <b>{clientFound?.fullName}</b>
                        {saldoDisponible > 0 && <span>· Saldo a favor: {moneyPrefix} {saldoDisponible.toFixed(2)}</span>}
                      </p>
                    )}
                    {!loadingClient && isNotFound && (
                      <p className="text-xs text-amber-700 dark:text-amber-400">
                        {chatHidesPhone(crmCtx) && !clientForm.phoneNumber.trim()
                          ? "Cliente nuevo. El teléfono del chat está oculto para ti: completa los datos y se guardará con el número del chat."
                          : "Cliente no encontrado. Completa los datos para crear uno nuevo."}
                      </p>
                    )}
                    {!loadingClient && isSearchError && (
                      <p className="text-xs text-destructive">
                        No se pudo buscar el cliente. Intenta de nuevo o completa los datos
                        manualmente.
                      </p>
                    )}
                  </div>

                  {/* Formulario */}
                  <div className="p-4 space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label className={clientErrors.fullName ? "text-destructive" : ""}>
                          Nombre completo
                        </Label>
                        <Input
                          disabled={!formEnabled}
                          value={clientForm.fullName}
                          className={clientErrors.fullName ? "border-destructive" : ""}
                          onChange={(e) => {
                            setClientForm({
                              ...clientForm,
                              fullName: e.target.value,
                            });
                            if (clientErrors.fullName) {
                              setClientErrors({
                                ...clientErrors,
                                fullName: undefined,
                              });
                            }
                          }}
                        />
                        {clientErrors.fullName && (
                          <p className="text-xs text-destructive">{clientErrors.fullName}</p>
                        )}
                      </div>

                      <div className="space-y-1">
                        <Label>Tipo de cliente</Label>
                        <Select
                          disabled={!formEnabled || isSubmitting}
                          value={clientForm.clientType}
                          onValueChange={(v) =>
                            setClientForm({
                              ...clientForm,
                              clientType: v as any,
                            })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Seleccionar tipo de cliente" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="TRADICIONAL">Tradicional</SelectItem>
                            <SelectItem value="MAYORISTA">Mayorista</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="space-y-1">
                        <Label>Numero de Telefono</Label>
                        {isMaskedPhone(clientForm.phoneNumber) ? (
                          // PhoneInput quitaría los «*» y formaría un número falso.
                          <>
                            <Input
                              disabled
                              aria-label="Teléfono oculto"
                              value={clientForm.phoneNumber}
                            />
                            <p className="text-xs text-muted-foreground">Oculto para ti.</p>
                          </>
                        ) : (
                          <PhoneInput
                            compact
                            disabled={!formEnabled}
                            placeholder="Numero de telefono"
                            value={clientForm.phoneNumber}
                            onChange={(phoneNumber) =>
                              setClientForm({ ...clientForm, phoneNumber })
                            }
                          />
                        )}
                      </div>

                      <div className="space-y-1">
                        <Label className={clientErrors.documentType ? "text-destructive" : ""}>
                          Tipo de documento
                          {isDocumentRequired && (
                            <span className="text-destructive"> *</span>
                          )}
                        </Label>
                        <Select
                          disabled={!formEnabled || isSubmitting}
                          value={clientForm.documentType ?? "NONE"}
                          onValueChange={(v) => {
                            if (v === "NONE") {
                              setClientForm({
                                ...clientForm,
                                documentType: undefined,
                                documentNumber: "",
                              });
                            } else {
                              const cleaned = cleanDocumentOnTypeChange(v, clientForm.documentNumber);
                              // Si el número lo escribió la persona, al limpiarlo por el cambio de tipo sigue siendo suyo.
                              if (typedDocumentNumber === clientForm.documentNumber) setTypedDocumentNumber(cleaned);
                              setClientForm({
                                ...clientForm,
                                documentType: v as DocumentType,
                                documentNumber: cleaned,
                              });
                            }
                            if (clientErrors.documentType) {
                              setClientErrors({
                                ...clientErrors,
                                documentType: undefined,
                              });
                            }
                          }}
                        >
                          <SelectTrigger
                            className={clientErrors.documentType ? "border-destructive" : ""}
                          >
                            <SelectValue placeholder="Tipo de documento" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="NONE">No aplica</SelectItem>
                            <SelectItem value="DNI">DNI</SelectItem>
                            <SelectItem value="CARNET">Carnet de Extranjería</SelectItem>
                            <SelectItem value="PASAPORTE">Pasaporte</SelectItem>
                            <SelectItem value="RUC">RUC</SelectItem>
                          </SelectContent>
                        </Select>
                        {clientErrors.documentType && (
                          <p className="text-xs text-destructive mt-1">
                            {clientErrors.documentType}
                          </p>
                        )}
                      </div>

                      <div className="space-y-1">
                        <Label className={clientErrors.documentNumber ? "text-destructive" : ""}>
                          N° Documento
                          {isDocumentRequired && (
                            <span className="text-destructive"> *</span>
                          )}
                        </Label>
                        <Input
                          disabled={!formEnabled || !clientForm.documentType}
                          placeholder="Número"
                          inputMode={
                            clientForm.documentType === "DNI" || clientForm.documentType === "RUC" ? "numeric" : undefined
                          }
                          value={clientForm.documentNumber}
                          className={clientErrors.documentNumber ? "border-destructive" : ""}
                          onChange={(e) => {
                            const cleaned = cleanDocumentInput(clientForm.documentType, e.target);
                            setClientForm({
                              ...clientForm,
                              documentNumber: cleaned,
                            });
                            // Se guarda el número ya limpio (igual que el formulario) para poder compararlo.
                            setTypedDocumentNumber(cleaned);
                            if (clientErrors.documentNumber) {
                              setClientErrors({
                                ...clientErrors,
                                documentNumber: undefined,
                              });
                            }
                          }}
                        />
                        {clientErrors.documentNumber && (
                          <p className="text-xs text-destructive mt-1">
                            {clientErrors.documentNumber}
                          </p>
                        )}
                        {formEnabled &&
                          (clientForm.documentType === "DNI" || clientForm.documentType === "RUC") && (
                            <VerifyIdentityButton
                              className="mt-1"
                              documentType={clientForm.documentType}
                              documentNumber={clientForm.documentNumber}
                              lookedUpKeys={identityLookedUpKeys.current}
                              autoLookup={
                                identityAutoLookup &&
                                clientForm.documentNumber === typedDocumentNumber
                              }
                              onVerified={(result) =>
                                // RENIEC/SUNAT devuelven el nombre o la razón social oficial.
                                setClientForm((prev) => ({ ...prev, fullName: result.fullName }))
                              }
                            />
                          )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label
                        className={
                          clientErrors.address ||
                          clientErrors.department ||
                          clientErrors.province ||
                          districtError
                            ? "text-destructive"
                            : ""
                        }
                      >
                        Dirección
                      </Label>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div>
                          <Combobox
                            disabled={!formEnabled || isSubmitting}
                            value={clientForm.department}
                            onValueChange={(value) => {
                              setClientForm({
                                ...clientForm,
                                department: value,
                                province: "",
                                district: "",
                              });
                              if (clientErrors.department) {
                                setClientErrors({
                                  ...clientErrors,
                                  department: undefined,
                                });
                              }
                            }}
                            options={departmentOptions}
                            placeholder="Departamento"
                            searchPlaceholder="Buscar departamento..."
                            className={clientErrors.department ? "border-destructive" : ""}
                          />
                          {clientErrors.department && (
                            <p className="text-[10px] text-destructive mt-1">
                              {clientErrors.department}
                            </p>
                          )}
                        </div>

                        <div>
                          <Combobox
                            disabled={!formEnabled || !clientForm.department || isSubmitting}
                            value={clientForm.province}
                            onValueChange={(value) => {
                              setClientForm({
                                ...clientForm,
                                province: value,
                                district: "",
                              });
                              if (clientErrors.province) {
                                setClientErrors({
                                  ...clientErrors,
                                  province: undefined,
                                });
                              }
                            }}
                            options={provinceOptions}
                            placeholder="Provincia"
                            searchPlaceholder="Buscar provincia..."
                            className={clientErrors.province ? "border-destructive" : ""}
                          />
                          {clientErrors.province && (
                            <p className="text-[10px] text-destructive mt-1">
                              {clientErrors.province}
                            </p>
                          )}
                        </div>

                        <div>
                          <Combobox
                            disabled={!formEnabled || !clientForm.province || isSubmitting}
                            value={clientForm.district}
                            onValueChange={(value) => {
                              setClientForm({ ...clientForm, district: value });
                              if (clientErrors.district) {
                                setClientErrors({
                                  ...clientErrors,
                                  district: undefined,
                                });
                              }
                            }}
                            options={districtOptions}
                            placeholder="Distrito"
                            searchPlaceholder="Buscar distrito..."
                            className={districtError ? "border-destructive" : ""}
                          />
                          {districtError && (
                            <p className="text-[10px] text-destructive mt-1">
                              {districtError}
                            </p>
                          )}
                        </div>
                      </div>

                      <div>
                        <Input
                          disabled={!formEnabled}
                          placeholder="Dirección exacta"
                          value={clientForm.address}
                          className={clientErrors.address ? "border-destructive" : ""}
                          onChange={(e) => {
                            setClientForm({
                              ...clientForm,
                              address: e.target.value,
                            });
                            if (clientErrors.address) {
                              setClientErrors({
                                ...clientErrors,
                                address: undefined,
                              });
                            }
                          }}
                        />
                        {clientErrors.address && (
                          <p className="text-xs text-destructive mt-1">{clientErrors.address}</p>
                        )}
                      </div>
                    </div>

                    {shipsOrder && (
                      <SecondAddressField
                        value={secondAddress}
                        onChange={setSecondAddress}
                        secondChosen={secondChosen}
                        onChosenChange={setSecondChosen}
                        disabled={!formEnabled || isSubmitting}
                        agency={atAgencyType}
                      />
                    )}

                    {/* Zona calculada (FEAT-39 T6, 6.6): sale del departamento y la provincia, sin botón manual */}
                    <div className="space-y-2">
                      {saleZone && !keptSavedRegion ? (
                        <p className="text-xs font-medium text-muted-foreground">{`Zona calculada: ${ZONE_LABEL[saleZone]}`}</p>
                      ) : orderId ? (
                        <p className="text-xs font-medium text-muted-foreground">
                          {`Zona guardada: ${salesRegion === "LIMA" ? "Lima" : "Provincia"}`}
                        </p>
                      ) : null}
                      {salesRegion === "PROVINCIA" && (
                        <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-800 dark:border-amber-800 dark:bg-amber-500/10 dark:text-amber-400">
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                          <p className="text-xs font-medium">
                            Venta de provincia detectada. Completa el documento
                            de identidad del cliente (DNI, CE, pasaporte o RUC).
                          </p>
                        </div>
                      )}
                    </div>

                    <Disclosure label="Agregar referencia y ubicación (opcional)" forceOpen={!!clientErrors.googleMapsUrl}>
                      <div className="space-y-1">
                        <Label
                          htmlFor="client-email"
                          className={clientEmailError ? "text-destructive" : ""}
                        >
                          Correo electrónico{" "}
                          <span className="text-muted-foreground font-normal">(opcional)</span>
                        </Label>
                        <Input
                          id="client-email"
                          disabled={!formEnabled}
                          type="email"
                          inputMode="email"
                          autoComplete="email"
                          placeholder="Ej. compras@empresa.com"
                          value={clientForm.email}
                          aria-invalid={!!clientEmailError}
                          className={clientEmailError ? "border-destructive" : ""}
                          onChange={(e) =>
                            setClientForm({
                              ...clientForm,
                              email: e.target.value,
                            })
                          }
                        />
                        {clientEmailError && (
                          <p className="text-xs text-destructive mt-1">{clientEmailError}</p>
                        )}
                      </div>

                      <div className="space-y-1">
                        <Label>
                          Referencia{" "}
                          <span className="text-muted-foreground font-normal">(opcional)</span>
                        </Label>
                        <Textarea
                          disabled={!formEnabled}
                          placeholder="Ej. frente al parque, casa celeste"
                          value={clientForm.reference}
                          onChange={(e) =>
                            setClientForm({
                              ...clientForm,
                              reference: e.target.value,
                            })
                          }
                        />
                      </div>

                      <div className="space-y-1">
                        <Label>
                          Link de Google Maps{" "}
                          <span className="text-muted-foreground font-normal">(opcional)</span>
                        </Label>
                        <Input
                          disabled={!formEnabled}
                          type="text"
                          placeholder="Pega aquí el link de Google Maps…"
                          value={clientForm.googleMapsUrl}
                          onChange={(e) => handleMapsLinkChange(e.target.value)}
                          className={clientErrors.googleMapsUrl ? "border-destructive" : ""}
                          aria-invalid={!!clientErrors.googleMapsUrl}
                        />
                        {clientErrors.googleMapsUrl && (
                          <p className="text-xs text-destructive mt-1">{clientErrors.googleMapsUrl}</p>
                        )}
                        {mapsLinkStatus === "ok" && (
                          <p className="text-xs text-green-600 dark:text-green-400">
                            ✓ Coordenadas detectadas y completadas abajo.
                          </p>
                        )}
                        {mapsLinkStatus === "unrecognized" && (
                          <p className="text-xs text-amber-600 dark:text-amber-400">
                            No pudimos leer coordenadas en este link. Abre el link, copia la URL
                            completa (con “@lat,lng”) o completa Latitud/Longitud a mano.
                          </p>
                        )}
                        {!mapsLinkStatus && (
                          <p className="text-xs text-muted-foreground">
                            Pega el link para completar Latitud y Longitud automáticamente.
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">
                            Latitud (opcional)
                          </Label>
                          <Input
                            disabled={!formEnabled}
                            type="text"
                            inputMode="decimal"
                            placeholder="-12.046374"
                            value={clientForm.latitude}
                            onChange={(e) =>
                              setClientForm({
                                ...clientForm,
                                latitude: e.target.value,
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">
                            Longitud (opcional)
                          </Label>
                          <Input
                            disabled={!formEnabled}
                            type="text"
                            inputMode="decimal"
                            placeholder="-77.042793"
                            value={clientForm.longitude}
                            onChange={(e) =>
                              setClientForm({
                                ...clientForm,
                                longitude: e.target.value,
                              })
                            }
                          />
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Coordenadas para envíos Aliclik
                      </p>
                    </Disclosure>

                    {/* Acciones */}
                    {(isNotFound || isSearchError) && clientForm.fullName.trim() && (
                      <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-700 dark:border-blue-800 dark:bg-blue-500/10 dark:text-blue-300">
                        <span>ℹ️</span>
                        <span>Se creará un nuevo cliente al confirmar la venta.</span>
                      </div>
                    )}

                    {isFound && duplicatePhone && (
                      <div data-testid="client-duplicate-phone-alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-500/10 dark:text-red-300">
                        <span>⚠️</span>
                        <span>Antes de continuar edita el número de celular: solo es un número por cliente. Este número pertenece a {duplicatePhoneOwnerName ?? "otro cliente"}.</span>
                      </div>
                    )}
                    {isFound && clientDataIssues.invalidPhone && (
                      <div data-testid="client-invalid-phone-alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-500/10 dark:text-red-300">
                        <span>⚠️</span>
                        <span>Antes de continuar: este número de celular no es válido, valídalo por favor.</span>
                      </div>
                    )}
                    {isFound && clientDataIssues.invalidDocument && (
                      <div data-testid="client-invalid-document-alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-500/10 dark:text-red-300">
                        <span>⚠️</span>
                        <span>Antes de continuar corrige el documento del cliente.</span>
                      </div>
                    )}
                    {isFound && clientDataIssues.incompleteFields.length > 0 && (
                      <div data-testid="client-incomplete-alert" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700 dark:border-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                        <span>⚠️</span>
                        <span>
                          <strong>Aviso: datos del cliente por completar.</strong> Falta:{" "}
                          {clientDataIssues.incompleteFields.map((f) => INCOMPLETE_FIELD_LABELS[f]).join(", ")}.
                        </span>
                      </div>
                    )}

                    {isFound && hasClientChanges && (
                      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700 dark:border-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                        <span>⚠️</span>
                        <span>
                          {ownsAddress
                            ? "La entrega se guardará solo en este pedido al confirmar los cambios."
                            : "Los datos del cliente se actualizarán automáticamente al confirmar la venta."}
                        </span>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Productos */}
              <Card>
                <CardHeader>
                  <CardTitle>
                    <SectionTitle icon={Package} hint="Elige el almacén y busca modelos">
                      Productos
                    </SectionTitle>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="rounded-xl border bg-muted/20 p-3">
                    <SaleOriginField
                      label="Almacén de salida"
                      options={warehouseOptions}
                      value={origin.inventoryId}
                      onChange={origin.chooseInventory}
                      readOnly={Boolean(orderId)}
                      disabled={isSubmitting || cart.length > 0 || saleContext.isError}
                      loading={saleContext.isLoading}
                      hint={
                        !orderId && cart.length > 0 && inventories.length > 1
                          ? "Vacía el carrito para cambiar de almacén."
                          : undefined
                      }
                    />
                    {origin.browsingHistoricalSale && (
                      <div className="mt-3">
                        <SaleOriginField
                          label="Almacén para buscar productos"
                          options={warehouseOptions}
                          value={selectedInventory}
                          onChange={origin.chooseInventory}
                          disabled={isSubmitting || saleContext.isError}
                          loading={saleContext.isLoading}
                          required={false}
                          hint={inventories.length
                            ? "Puedes agregar productos de este almacén. El origen de la venta se conserva."
                            : "No hay almacenes disponibles para buscar productos."}
                        />
                      </div>
                    )}
                  </div>

                  {/* Buscador de productos */}
                  <div className="space-y-1.5">
                    <div className="relative">
                      <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        className="h-11 rounded-xl pl-10 pr-9 text-[15px] focus-visible:ring-4 focus-visible:ring-primary/10"
                        disabled={!selectedInventory || isSubmitting}
                        placeholder='Buscar por modelo, color, talla o SKU — ej. "negro XL", "botines 39"...'
                        value={productQuery}
                        onChange={(e) => setProductQuery(e.target.value)}
                      />
                      {productQuery && (
                        <button
                          type="button"
                          onClick={() => setProductQuery("")}
                          className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-muted text-muted-foreground text-xs flex items-center justify-center hover:bg-muted-foreground/20"
                        >
                          ×
                        </button>
                      )}
                    </div>
                    <div className="flex items-center justify-between px-0.5 text-xs text-muted-foreground">
                      <span>
                        {productsLoading
                          ? "Buscando…"
                          : productQuery
                            ? `${productsMeta?.total ?? products.length} resultado(s) para "${productQuery}"`
                            : `${productsMeta?.total ?? products.length} producto(s) en este almacén`}
                      </span>
                      <button
                        type="button"
                        onClick={() => (window.location.href = "/productos")}
                        className="flex items-center gap-1 font-bold text-primary hover:underline"
                      >
                        <Plus className="h-3 w-3" />
                        Nuevo producto
                      </button>
                    </div>
                  </div>

                  {/* Resultados */}
                  <div className="border-t pt-4 space-y-3">
                    <SalePackResults
                      query={productQuery}
                      inventoryId={selectedInventory}
                      disabled={isSubmitting}
                      chooseEnabled={chooseEnabled}
                      qtyInCartByVariant={qtyInCartByVariant}
                      onAddPack={addPackToCart}
                    />
                    <ProductSearchMatrix
                      products={products}
                      query={productQuery}
                      loading={productsLoading}
                      isAdmin={isAdmin}
                      onAddVariant={addToCart}
                      qtyInCartByVariant={qtyInCartByVariant}
                      modelQtyInCart={packsEngine.modelQtyInCart}
                      activePacksForProduct={packsEngine.activePacksForProduct}
                      frequencies={productFrequencies}
                      onLoadMore={handleLoadMore}
                      hasMore={productsMeta ? productsPage < productsMeta.totalPages : false}
                    />
                  </div>
                </CardContent>
              </Card>
            </div>
            <div className="space-y-6 min-w-0">
              {/* Sugerencias para cerrar (FEAT-32 M6a: las del motor; debajo, las de bundles anteriores) */}
              <SaleSuggestions
                enabled={saleEngine.enabled}
                suggestions={saleEngine.suggestions}
                hasProducts={cart.length > 0}
                failed={saleEngine.failed}
                onAddPack={saleEngine.addPack}
              >
              <SuggestionsPanel
                embedded={saleEngine.enabled}
                packs={packs}
                channel={orderDetails.salesChannel}
                storeId={origin.storeId}
                appliedPacks={packsEngine.appliedPacks}
                pendingHints={packsEngine.pendingHints}
                modelQtyInCart={packsEngine.modelQtyInCart}
                bundleQtyInCart={packsEngine.bundleQtyInCart}
                subtotalPayable={packsEngine.subtotalPayable}
                totalUnits={packsEngine.totalUnits}
                isAdmin={isAdmin}
                onApplyPack={handleApplyPack}
                onAutoFillVolume={handleAutoFillVolume}
                onAutoAddBundleItem={handleAutoAddBundleItem}
              />
              </SaleSuggestions>
              <BundleVariantPicker
                item={bundlePick}
                inventoryId={selectedInventory}
                loadVariants={getVariantsForProduct}
                onPick={(variant) => {
                  addToCart(variant);
                  toast.success(`${variant.productName} agregado`);
                }}
                onClose={() => setBundlePick(null)}
              />
              {choosing && (
                <ChoosePackPicker
                  key={choosing.key}
                  pack={choosing.pack}
                  inventoryId={selectedInventory}
                  initialPicks={choosing.initialPicks}
                  keepVariantIds={choosing.keepVariantIds}
                  confirmLabel={choosing.lineId ? "Guardar cambios" : "Agregar al pedido"}
                  onConfirm={confirmPackChoice}
                  onClose={() => setChoosing(null)}
                />
              )}

              {/* Carrito */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    <SectionTitle icon={ShoppingCart}>Detalle de la venta</SectionTitle>
                    <Badge variant="outline">
                      {cart.reduce((a, l) => a + l.quantity, 0)} ítems
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <CartLines
                    cart={saleCart}
                    packs={packs}
                    appliedPacks={packsEngine.appliedPacks}
                    isAdmin={isAdmin}
                    onQtyChange={handleCartQtyChange}
                    onRemove={removeFromCart}
                    onSetPrice={handleSetPrice}
                    onApplyDiscount={handleApplyDiscount}
                    onClearDiscount={handleClearDiscount}
                    onBulkPrice={handleBulkPrice}
                    onBulkDiscount={handleBulkDiscount}
                    onRestorePvp={handleRestorePvp}
                    onUndoPack={handleUndoPack}
                    pvsOpen={packsEngine.pvsOpen}
                    pvsLoading={packsEngine.pvsLoading}
                    pvsTotal={packsEngine.pvsTotal}
                    onPvsChg={packsEngine.pvsChg}
                    onPvsConfirm={handlePvsConfirm}
                    onPvsCancel={packsEngine.pvsCancel}
                    giftOpen={packsEngine.giftOpen}
                    onChooseGift={handleChooseGift}
                    onChangeGift={packsEngine.changeGift}
                    onGiftCancel={packsEngine.giftCancel}
                    onChangeChoice={(lineId) => { void openChoiceEditor(lineId); }}
                  />
                  <div className="mt-3"><SaleGiftLines gifts={saleEngine.gifts} skipped={saleEngine.skippedGifts} /></div>
                  {orderData && <SaleUnitLifecycleActions key={orderData.id} order={orderData} onUpdated={() => { void loadOrder(); }} />}
                  {orderData && <SaleAssignmentStatus order={orderData} onRefresh={(saved) => setCart((lines) => lines.map((line) => {
                    const units = saved.items.flatMap((item) => item.units ?? []).filter((unit) => line.unitIds?.includes(unit.id));
                    return units.length ? { ...line, units } : line;
                  }))} />}
                  {unknownVariantIds && <div className="mt-3 rounded border p-3" role="status">
                    <p>{trackingLookupError || "Verificando el seguimiento de los productos…"}</p>
                    {trackingLookupError && <Button type="button" variant="outline" onClick={() => setTrackingLookupRetry((value) => value + 1)}>Reintentar verificación</Button>}
                  </div>}
                  {linesLockReason && <p className="mt-3 text-sm text-muted-foreground">{linesLockReason}</p>}
                  {unitSelectionLocked && cart.some((line) => isTracked(line.trackingMode)) && <p className="mt-3 text-sm text-muted-foreground">La selección de unidades ya no se puede cambiar en este estado. Los códigos se conservan para consulta.</p>}
                  <SaleUnitSelection companyId={companyId ?? ""} inventoryId={selectedInventory ?? ""} orderId={orderId ?? undefined} cart={cart} disabled={isSubmitting || Boolean(pendingTrackedSale) || unitSelectionLocked} onChange={(lineId, units: InventoryUnit[]) => setCart((lines) => lines.map((line) => line.id === lineId ? { ...line, unitIds: units.map((unit) => unit.id), units } : line))} />
                </CardContent>
              </Card>

              {/* Cierre */}
              <Card>
                <CardHeader>
                  <CardTitle>
                    <SectionTitle icon={CreditCard} tone="green">
                      Cierre de venta
                    </SectionTitle>
                  </CardTitle>
                </CardHeader>

                <CardContent className="space-y-4">
                  {usesLeadPayments && (
                    <div className="rounded-lg border p-3 text-sm space-y-3">
                      <p>Registra el adelanto y su comprobante por separado. El pago queda pendiente de aprobación en Finanzas y no confirma la compra.</p>
                      {orderId && orderData?.commercialStage === "LEAD" ? (
                        canRecordOrderPayment ? (
                          <Button type="button" variant="outline" disabled={isSubmitting} onClick={() => setLeadPaymentOpen(true)}>
                            Registrar adelanto
                          </Button>
                        ) : <p className="text-muted-foreground">No tienes permiso para registrar pagos.</p>
                      ) : leadId ? (
                        <Button asChild variant="outline"><Link href={commercialLeadHref(leadId)}>Registrar adelanto en el Lead</Link></Button>
                      ) : null}
                      {orderId && advancePayment > 0 && <p>Adelantos pendientes: {moneyPrefix} {advancePayment.toFixed(2)}</p>}
                    </div>
                  )}
                  {orderData?.id && <OrderPaymentMethodPanel orderId={orderData.id} />}
                  <div className="space-y-4" inert={!!leadId || orderData?.commercialStage === "LEAD"}>
                  {/* Método de pago */}
                  <div className="space-y-1">
                    <Label>
                      Método de pago <span className="text-destructive">*</span>
                    </Label>
                    <Select
                      disabled={isSubmitting}
                      value={paymentMethod}
                      onValueChange={(v) => {
                        setPaymentMethod(v);
                        setCuentaDestinoId("");
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Seleccionar método de pago">
                          {paymentMethod === "MERCADO_PAGO"
                            ? "Mercado Pago (registrado)"
                            : undefined}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="YAPE">Yape</SelectItem>
                        <SelectItem value="PLIN">Plin</SelectItem>
                        <SelectItem value="TRANSFERENCIA">Transferencia</SelectItem>
                        <SelectItem value="EFECTIVO">Efectivo</SelectItem>
                        <SelectItem value="CONTRA_ENTREGA">Contraentrega</SelectItem>
                        <SelectItem value="BCP">BCP</SelectItem>
                        <SelectItem value="BANCO_NACION">Banco de la Nación</SelectItem>
                        <SelectItem value="POS">POS</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {cuentasDelMetodo.length > 0 && (
                    <div className="space-y-1" data-testid="sale-cuenta-destino">
                      <Label htmlFor="sale-cuenta-destino">Cuenta</Label>
                      <Select disabled={isSubmitting} value={cuentaElegida || "__ninguna__"} onValueChange={setCuentaDestinoId}>
                        <SelectTrigger id="sale-cuenta-destino">
                          <SelectValue placeholder="Seleccionar..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__ninguna__">Sin indicar cuenta</SelectItem>
                          {cuentasDelMetodo.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {cuentaLabel(c)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  </div>

                  <div className="space-y-4" inert={!!leadId || orderData?.commercialStage === "LEAD"}>
                  {/* Adelanto de pago */}
                  <div className="space-y-1">
                    <Label>Adelanto de Pago</Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={advancePaymentDisplay}
                      disabled={pendingPaymentsCount > 1}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === "" || /^\d*\.?\d*$/.test(val)) {
                          setAdvancePaymentDisplay(val);
                          if (val === "" || !val.endsWith(".")) {
                            setAdvancePayment(val === "" ? 0 : Number(val));
                          }
                        }
                      }}
                      onBlur={(e) => {
                        const val = e.target.value;
                        const numVal = parseFloat(val) || 0;
                        setAdvancePayment(numVal);
                        setAdvancePaymentDisplay(numVal === 0 ? "" : String(numVal));
                      }}
                    />
                    {pendingPaymentsCount > 1 && (
                      <p className="text-xs text-muted-foreground">
                        Esta venta tiene varios pagos pendientes. Gestionalos desde Finanzas ›
                        Gestionar Pagos.
                      </p>
                    )}
                  </div>

                  {saldoDisponible > 0 && (
                    <label className="flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm" data-testid="sale-saldo-favor">
                      <input type="checkbox" className="mt-0.5" checked={usarSaldo} disabled={isSubmitting} onChange={(e) => setUsarSaldo(e.target.checked)} />
                      <span>
                        <b>Usar su saldo a favor: {moneyPrefix} {saldoDisponible.toFixed(2)}</b>
                        {saldoAplicado > 0 && saldoAplicado < saldoDisponible && (
                          <span className="block text-muted-foreground">Se usan {moneyPrefix} {saldoAplicado.toFixed(2)}. Le quedan {moneyPrefix} {(saldoDisponible - saldoAplicado).toFixed(2)}.</span>
                        )}
                      </span>
                    </label>
                  )}

                  {PAYMENT_METHODS_WITH_PROOF.includes(paymentMethod) && advancePayment > 0 && (
                    <div className="space-y-1">
                      <Label htmlFor="sale-payment-operation">
                        Nº de operación{paymentNeedsProof ? <span className="text-destructive"> *</span> : null}
                      </Label>
                      <Input
                        id="sale-payment-operation"
                        data-testid="sale-payment-operation"
                        value={paymentOperationNo}
                        disabled={isSubmitting}
                        onChange={(e) => setPaymentOperationNo(e.target.value)}
                      />
                      {operationCheck.state === "duplicate" && (
                        <p className="text-xs text-destructive" data-testid="sale-operation-duplicate">{operationCheck.message}</p>
                      )}
                      {operationCheck.state === "warning" && (
                        <p className="text-xs text-amber-700" data-testid="sale-operation-warning">{operationCheck.message}</p>
                      )}
                      {paymentNeedsProof && !nroOperacionValido(paymentOperationNo) && (
                        <p className="text-xs text-destructive" data-testid="sale-operation-missing">
                          Falta el Nº de operación. Es obligatorio si no es efectivo.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Comprobante de pago */}
                  <div className="space-y-1">
                    <Label htmlFor="sale-payment-proof">
                      Comprobante de pago{paymentProofRequired ? <span className="text-destructive"> *</span> : " (opcional)"}
                    </Label>
                    {(orderData?.payments ?? [])
                      .filter((payment) => payment.paymentProofUrl)
                      .map((payment) => (
                        <a
                          key={payment.id}
                          href={payment.paymentProofUrl!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block text-sm text-primary underline"
                        >
                          Ver comprobante guardado · Método registrado en recaudo: {orderMethodLabel(payment.paymentMethod)} · {moneyPrefix} {Number(payment.amount).toFixed(2)}
                          {payment.status === "PAID" ? " (aprobado)" : payment.status === "LOST" ? " (rechazado)" : " (pendiente)"}
                        </a>
                      ))}
                    {orderData && activeProofPayments.length > 0 && (
                      <div className="space-y-1 pb-2">
                        <Label htmlFor="proof-payment">Pago al que corresponde el comprobante</Label>
                        <Select
                          value={proofPaymentId}
                          onValueChange={setSelectedProofPaymentId}
                          disabled={isSubmitting}
                        >
                          <SelectTrigger id="proof-payment">
                            <SelectValue placeholder="Selecciona un pago" />
                          </SelectTrigger>
                          <SelectContent>
                            {activeProofPayments.map((payment) => (
                              <SelectItem key={payment.id} value={payment.id}>
                                {orderMethodLabel(payment.paymentMethod)} · {moneyPrefix} {Number(payment.amount).toFixed(2)} · {payment.status === "PAID" ? "Aprobado" : "Pendiente"}
                              </SelectItem>
                            ))}
                            {pendingProofPayments.length === 0 && advancePayment > 0 && (
                              <SelectItem value="new">Nuevo adelanto · {moneyPrefix} {advancePayment.toFixed(2)}</SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    <ProofDropzone
                      variant="full"
                      testId="sale-proof-zone"
                      inputId="sale-payment-proof"
                      inputLabel="Comprobante de pago"
                      file={paymentProofFile}
                      onFile={setPaymentProofFile}
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      validate={validateSaleProofFile}
                      disabled={isSubmitting}
                      globalPaste
                    />
                        {paymentProofRequired && !paymentProofFile && !pendingProofUpload && (
                          <p className="text-xs text-destructive" data-testid="sale-proof-missing">
                            Falta la captura del pago. Es obligatoria si no es efectivo.
                          </p>
                        )}
                  </div>

                  </div>
                  {/* Modo de impuestos */}
                  <div className="space-y-1">
                    <Label>Modo de impuestos</Label>
                    <Select
                      disabled={isSubmitting}
                      value={taxMode}
                      onValueChange={(v) => setTaxMode(v as "AUTOMATICO" | "INCLUIDO")}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Seleccionar modo" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="AUTOMATICO">Cálculo automático (+18% IGV)</SelectItem>
                        <SelectItem value="INCLUIDO">Impuestos incluidos en precio</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      {taxMode === "AUTOMATICO"
                        ? "El sistema agregará 18% de IGV al subtotal"
                        : "Los precios ya incluyen impuestos"}
                    </p>
                  </div>
                  <BillingIssuerField
                    value={billingSunatProfileId}
                    onChange={setBillingSunatProfileId}
                    disabled={isSubmitting}
                  />
                </CardContent>
              </Card>

              {/* Detalles */}
              <Card>
                <CardHeader>
                  <CardTitle>
                    <SectionTitle icon={ClipboardList}>Detalles de la venta</SectionTitle>
                  </CardTitle>
                </CardHeader>

                <CardContent className="space-y-4">
                  {saleContext.isError && (
                    <div
                      role="alert"
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm"
                    >
                      <span>No se pudieron cargar las tiendas y los almacenes.</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void saleContext.refetch()}
                        disabled={saleContext.isFetching}
                      >
                        Reintentar
                      </Button>
                    </div>
                  )}
                  {saleContext.data && !stores.length && !orderId && (
                    <div role="alert" className="space-y-2 text-sm">
                      <p>
                        Crea una tienda comercial para registrar la venta. Puedes usar el almacén
                        actual.
                      </p>
                      <Button variant="outline" size="sm" asChild>
                        <Link href="/configuracion/tiendas">Crear tienda comercial</Link>
                      </Button>
                    </div>
                  )}
                  {saleContext.data && !inventories.length && !orderId && (
                    <p role="alert" className="text-sm text-destructive">
                      La empresa no tiene almacenes activos.
                    </p>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <SaleOriginField
                      label="Tienda de la venta"
                      options={stores}
                      value={origin.storeId}
                      onChange={(storeId) => {
                        origin.chooseStore(storeId);
                        if (storeId !== origin.storeId)
                          setOrderDetails((current) => ({
                            ...current,
                            salesChannelId: undefined,
                            salesChannel: undefined,
                          }));
                      }}
                      readOnly={Boolean(orderId)}
                      disabled={isSubmitting || saleContext.isError}
                      loading={saleContext.isLoading}
                    />
                    {/* Tipo de orden */}
                    <div className="space-y-1">
                      <Label>
                        Tipo de orden <span className="text-destructive">*</span>
                      </Label>
                      <Select
                        disabled={isSubmitting}
                        value={orderDetails.orderType ?? ""}
                        onValueChange={(v) =>
                          setOrderDetails({
                            ...orderDetails,
                            orderType: v as OrderType,
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Seleccionar tipo de orden" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={OrderType.VENTA}>Venta</SelectItem>
                          <SelectItem value={OrderType.CAMBIO}>Cambio</SelectItem>
                          <SelectItem value={OrderType.RESERVA}>Reserva</SelectItem>
                          <SelectItem value={OrderType.PREVENTA}>Preventa</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Canal de venta */}
                    <SaleChannelField
                      channels={storeChannels}
                      legacyChannels={salesChannels}
                      valueId={orderDetails.salesChannelId}
                      valueType={orderDetails.salesChannel}
                      fixedId={orderData?.salesChannelId}
                      editing={Boolean(orderId)}
                      disabled={isSubmitting || !origin.hasStore || saleContext.isError}
                      onChange={(salesChannelId, salesChannel) =>
                        setOrderDetails((current) => ({ ...current, salesChannelId, salesChannel }))
                      }
                    />

                    {/* Canal de cierre */}
                    <div className="space-y-1">
                      <Label>
                        Canal de cierre <span className="text-destructive">*</span>
                      </Label>
                      <Select
                        disabled={isSubmitting}
                        value={orderDetails.closingChannel ?? ""}
                        onValueChange={(v) =>
                          setOrderDetails({
                            ...orderDetails,
                            closingChannel: v as any,
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Seleccionar canal de cierre" />
                        </SelectTrigger>
                        <SelectContent>
                          {closingChannels.map((channel: string) => (
                            <SelectItem key={channel} value={channel}>
                              {channel.replace(/_/g, " ")}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Método de envío (FEAT-39 T6, 6.1): los couriers del canal, «Otros» y «Retira en la tienda» */}
                    <div className="md:col-span-2 space-y-1">
                      <Label>
                        Método de envío <span className="text-destructive">*</span>
                      </Label>
                      <Select
                        disabled={isSubmitting || couriersListLoading}
                        value={orderDetails.deliveryType === DeliveryType.RETIRO_TIENDA ? PICKUP_OPTION : (orderDetails.enviaPor ?? "")}
                        onValueChange={handleShippingMethodChange}
                      >
                        <SelectTrigger>
                          <SelectValue
                            placeholder={couriersListLoading ? "Cargando..." : "Seleccionar método de envío"}
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {courierOptions.map((courier) => (
                            <SelectItem key={courier.courierId} value={courier.name}>
                              {courier.name}
                              {saleCourierSuffix(courier, freshQuote)}
                            </SelectItem>
                          ))}
                          {savedCourierOutside && (
                            <SelectItem value={savedCourierOutside}>
                              {savedCourierOutside}
                              {usingFallbackCouriers ? "" : " — no habilitado en este canal"}
                            </SelectItem>
                          )}
                          <SelectItem value={OTHER_COURIER}>Otros</SelectItem>
                          {pickupOffered && <SelectItem value={PICKUP_OPTION}>Retira en la tienda (sin envío)</SelectItem>}
                        </SelectContent>
                      </Select>
                      {courierDropped && (
                        <p role="status" className="text-xs text-amber-700 dark:text-amber-400">
                          {courierDropped} no está habilitado en este canal: elige otro método de envío.
                        </p>
                      )}
                      {saleCouriers.failed && (
                        <p className="text-xs text-amber-700 dark:text-amber-400">
                          No se pudo leer la regla del canal: se muestran todos los couriers de la empresa.
                        </p>
                      )}
                      {usingFallbackCouriers && couriersError && (
                        <div role="alert" className="flex items-center gap-2 text-sm text-destructive">
                          <span>No se pudieron cargar los métodos de envío.</span>
                          <Button type="button" variant="outline" size="sm" onClick={() => void retryCouriers()}>
                            Reintentar
                          </Button>
                        </div>
                      )}

                      {/* Tipo de entrega (6.2): sale del courier; con dos opciones se elige */}
                      {orderDetails.deliveryType === DeliveryType.RETIRO_TIENDA ? (
                        <p className="text-sm text-muted-foreground">
                          Tipo de entrega: <span className="font-semibold text-foreground">{DELIVERY_TYPE_LABEL[DeliveryType.RETIRO_TIENDA]}</span>
                        </p>
                      ) : visibleDeliveryChoices.length > 1 ? (
                        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="group" aria-label="Tipo de entrega">
                          <span>Tipo de entrega:</span>
                          {visibleDeliveryChoices.map((type) => (
                            <Button
                              key={type}
                              type="button"
                              size="sm"
                              variant={orderDetails.deliveryType === type ? "default" : "outline"}
                              className="h-7 rounded-full px-3 text-xs"
                              aria-pressed={orderDetails.deliveryType === type}
                              disabled={isSubmitting}
                              onClick={() => handleDeliveryTypeChoice(type)}
                            >
                              {type === DeliveryType.DOMICILIO ? "A domicilio" : "Recojo en agencia"}
                            </Button>
                          ))}
                        </div>
                      ) : orderDetails.deliveryType ? (
                        <p className="text-sm text-muted-foreground">
                          Tipo de entrega: <span className="font-semibold text-foreground">{DELIVERY_TYPE_LABEL[orderDetails.deliveryType]}</span>
                        </p>
                      ) : null}
                      {agencyAsAddress && (
                        <div role="status" className="flex flex-wrap items-center gap-2 text-xs text-amber-700 dark:text-amber-400">
                          <span>La dirección parece una agencia de Shalom. Si el cliente la recoge ahí, elige la agencia de la lista.</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            disabled={isSubmitting}
                            onClick={() => {
                              handleDeliveryTypeChoice(DeliveryType.PUNTO_EXTERNO);
                              if (chosenIsOther) setOrderDeliveryAgency(chosenAddress.slice(0, 150));
                            }}
                          >
                            Pasar a «Recojo en agencia»
                          </Button>
                        </div>
                      )}
                      {legacyAgencyNote && orderDetails.deliveryType === DeliveryType.DOMICILIO && (
                        <p className="text-xs text-muted-foreground">Pedido anterior a la entrega por agencia: se mantiene a domicilio.</p>
                      )}
                    </div>

                    {/* Agencia de destino (6.3): obligatoria con «Recojo en agencia» */}
                    {agencyDeliveryAllowed && orderDetails.deliveryType === DeliveryType.PUNTO_EXTERNO && !shalomChosen && (
                      <div className="md:col-span-2 space-y-1">
                        <Label htmlFor="order-delivery-agency">Agencia y sucursal de este pedido</Label>
                        <Input
                          id="order-delivery-agency"
                          value={orderDeliveryAgency}
                          maxLength={150}
                          disabled={isSubmitting}
                          placeholder="Ej.: Olva — sucursal Centro"
                          aria-invalid={!hasDeliveryAgency}
                          onChange={(event) => {
                            setOrderDeliveryAgency(event.target.value);
                            setShalomAgencyId("");
                            setShalomAgencyApiName("");
                          }}
                        />
                        {/* «Otros» con Shalom escrito a mano: se ofrece la lista para que la guía salga con su agencia. */}
                        {/shalom/i.test(orderDeliveryAgency) && !shalomCatalogDown && (
                          <div className="space-y-1 pt-2">
                            <p className="text-xs text-amber-700 dark:text-amber-400">
                              ¿Va por Shalom? Elige la agencia de la lista: así la guía ya sale con ella. Si Shalom no aparece en
                              «Método de envío», habilítalo en Envíos por canal para esta tienda.
                            </p>
                            <ShalomAgencyField
                              label="Agencia de Shalom (destino)"
                              selectedAgency={shalomAgencyApiName}
                              onSelect={handleShalomAgencySelect}
                              onClear={() => {
                                setShalomAgencyApiName("");
                                setShalomAgencyId("");
                                setOrderDeliveryAgency("SHALOM");
                              }}
                              onCatalogUnavailable={() => setShalomCatalogDown(true)}
                              location={{
                                department: destination.department,
                                province: destination.province,
                                district: destination.district,
                              }}
                              disabled={isSubmitting}
                              required={false}
                            />
                          </div>
                        )}
                      </div>
                    )}
                    {agencyDeliveryAllowed && orderDetails.deliveryType === DeliveryType.PUNTO_EXTERNO && shalomChosen && (
                      <div className="md:col-span-2 space-y-1">
                        {shalomCatalogDown ? (
                          <>
                            <Label htmlFor="order-shalom-agency-text">{shalomAgencyOptional ? "Agencia de Shalom (destino) (opcional)" : "Agencia de Shalom (destino) *"}</Label>
                            <Input
                              id="order-shalom-agency-text"
                              value={orderDeliveryAgency.replace(/^Shalom — /, "")}
                              maxLength={140}
                              disabled={isSubmitting}
                              placeholder="Ej.: Trujillo Av. España"
                              aria-invalid={!shalomAgencyOptional && !hasDeliveryAgency}
                              onChange={(event) => {
                                const text = event.target.value;
                                setOrderDeliveryAgency(text.trim() ? `Shalom — ${text}`.slice(0, 150) : "");
                                setShalomAgencyId("");
                                setShalomAgencyApiName("");
                              }}
                            />
                            <p className="text-xs text-amber-700 dark:text-amber-400">
                              Escribe la agencia (no se pudo cargar el catálogo de Shalom).
                            </p>
                          </>
                        ) : (
                          <ShalomAgencyField
                            label={shalomAgencyOptional ? "Agencia de Shalom (destino) (opcional)" : "Agencia de Shalom (destino) *"}
                            selectedAgency={shalomAgencyApiName}
                            onSelect={handleShalomAgencySelect}
                            onClear={() => {
                              setShalomAgencyApiName("");
                              setShalomAgencyId("");
                              setOrderDeliveryAgency("");
                            }}
                            onCatalogUnavailable={() => setShalomCatalogDown(true)}
                            location={{
                              department: destination.department,
                              province: destination.province,
                              district: destination.district,
                            }}
                            disabled={isSubmitting}
                            required={!shalomAgencyOptional && !hasDeliveryAgency}
                          />
                        )}
                        {hasDeliveryAgency && (
                          <p className="text-sm text-muted-foreground">
                            Agencia elegida: <span className="font-medium text-foreground">{orderDeliveryAgency}</span>
                          </p>
                        )}
                        {shalomAgencyPending && (
                          <p className="text-sm text-muted-foreground" data-testid="shalom-agencia-por-confirmar">
                            Agencia: <span className="font-medium text-foreground">Por confirmar</span>. Puedes registrar la venta sin agencia y elegirla
                            después; sin agencia no se podrá generar ni enviar la guía de Shalom.
                          </p>
                        )}
                      </div>
                    )}
                    {shipsOrder && (
                      <div className="md:col-span-2">
                        <PickupContactField value={pickupContact} onChange={setPickupContact} disabled={isSubmitting} agency={atAgencyType} />
                      </div>
                    )}

                    {/* Envío cobrado al cliente (6.4): con domicilio o agencia */}
                    {shipsToCustomer && (
                      <div className="md:col-span-2">
                        <SaleShippingBox
                          editing={!!orderId && !shippingRecalc}
                          canRecalculate={canQuote}
                          quoting={quoteEnabled}
                          loading={shippingQuote.loading}
                          error={shippingQuote.error}
                          quote={freshQuote}
                          manual={shippingManual}
                          amountText={shippingTotalDisplay}
                          charged={shippingTotal}
                          savedRule={orderData?.shippingRule ?? null}
                          courierName={chosenIsOther ? null : (orderDetails.enviaPor ?? null)}
                          moneyPrefix={moneyPrefix}
                          disabled={isSubmitting}
                          idleHint={shippingIdleHint}
                          onAmountChange={handleShippingText}
                          onBackToQuote={backToCalculatedShipping}
                          sinMonto={envioSinMonto}
                          pagador={
                            envioPropio ? (
                              <div className="space-y-2">
                                <p className="text-sm font-semibold">¿Quién paga el envío?</p>
                                <EnvioOpciones value={envioModo} disabled={isSubmitting} aceptaCliente={courierAceptaCliente} onChange={elegirEnvio} />
                                <p className={`text-xs ${envioModo ? "text-muted-foreground" : "text-destructive"}`}>
                                  {!envioModo
                                    ? "No hay una regla que lo defina. Elige quién paga el envío."
                                    : envioElegido && envioRegla
                                      ? "Elegido a mano. "
                                      : null}
                                  {envioElegido && envioRegla && (
                                    <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={backToCalculatedShipping}>
                                      {orderId && !shippingRecalc ? "Volver a lo guardado" : "Volver a la regla"}
                                    </button>
                                  )}
                                </p>
                              </div>
                            ) : undefined
                          }
                          onRecalculate={() => {
                            setShippingManual(false);
                            setShippingRecalc(true);
                            setEnvioElegido(null);
                          }}
                        />
                      </div>
                    )}
                  </div>

                  {/* Programar envío para otra fecha */}
                  {!leadId && (<div className="space-y-2 rounded-lg border border-dashed p-3">
                    <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                      <Checkbox
                        checked={scheduleDelivery}
                        disabled={isSubmitting}
                        onCheckedChange={(v) => {
                          const checked = !!v;
                          setScheduleDelivery(checked);
                          if (checked && !scheduledDeliveryDate) {
                            setScheduledDeliveryDate(defaultScheduledDateValue());
                          }
                        }}
                      />
                      Programar venta para otra fecha
                    </label>
                    {scheduleDelivery && (
                      <div className="space-y-1 pl-6">
                        <Label htmlFor="scheduled-delivery-date" className="text-xs">
                          Fecha
                        </Label>
                        <Input
                          id="scheduled-delivery-date"
                          type="date"
                          className="h-9 max-w-xs"
                          disabled={isSubmitting}
                          value={scheduledDeliveryDate}
                          onChange={(e) => setScheduledDeliveryDate(e.target.value)}
                        />
                      </div>
                    )}
                  </div>

                  )}
                  <Disclosure label="Comentarios e ID de publicidad (opcional)">
                    <div className="space-y-1">
                      <Label htmlFor="order-notes">Comentarios del pedido</Label>
                      <Textarea
                        id="order-notes"
                        aria-describedby="order-notes-help"
                        placeholder="Ej.: Shampoo personalizado: ingredientes e indicaciones de elaboración"
                        maxLength={500}
                        rows={3}
                        value={orderDetails.customerNotes}
                        onChange={(e) =>
                          setOrderDetails({
                            ...orderDetails,
                            customerNotes: e.target.value,
                          })
                        }
                      />
                      <p id="order-notes-help" className="text-xs text-muted-foreground">
                        Se mostrarán en el pedido, en la etiqueta de picking y para el cliente en Powip Link. Máximo 500 caracteres.
                      </p>
                      {orderData?.customerNotes == null && orderData?.notes?.trim() ? (
                        <div className="rounded-md border border-dashed p-3 text-sm space-y-2">
                          <p className="font-medium">Comentario anterior (solo equipo)</p>
                          <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                            {orderData.notes}
                          </p>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isSubmitting || leadAttemptFrozen}
                            onClick={() => setOrderDetails((current) => ({
                              ...current,
                              customerNotes: orderData.notes ?? "",
                            }))}
                          >
                            Usar como comentario para el cliente
                          </Button>
                        </div>
                      ) : null}
                    </div>

                    <div className="space-y-1">
                      <AdvertisingAttributionSelect
                        storeId={origin.storeId}
                        value={metaPubliId}
                        onChange={setMetaPubliId}
                      />
                    </div>
                  </Disclosure>
                </CardContent>
              </Card>

              {/* Resumen */}
              <Card className="lg:sticky lg:top-6">
                <CardContent className="pt-6 text-sm space-y-1">
                  {saleEngine.enabled && !saleEngine.failed ? (
                    <SalePromoTotals lines={saleCart} moneyPrefix={moneyPrefix} pending={saleEngine.pending} />
                  ) : (<>
                  <div className="flex justify-between py-0.5 text-muted-foreground">
                    <span>Importe productos</span>
                    <span className="text-foreground">{moneyPrefix} {subtotalBruto.toFixed(2)}</span>
                  </div>
                  {totalItemDiscounts > 0 && (
                    <div className="flex justify-between py-0.5 text-emerald-600 dark:text-emerald-400">
                      <span>Total descuentos</span>
                      <span>- {moneyPrefix} {totalItemDiscounts.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between py-0.5 text-muted-foreground">
                    <span>Sub total</span>
                    <span className="text-foreground">{moneyPrefix} {subtotal.toFixed(2)}</span>
                  </div>
                  </>)}
                  {taxMode === "AUTOMATICO" && (
                    <div className="flex justify-between py-0.5 text-muted-foreground">
                      <span>IGV 18%</span>
                      <span className="text-foreground">{moneyPrefix} {taxes.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between py-0.5 text-muted-foreground">
                    <span>Envío cobrado al cliente</span>
                    <span className="text-foreground">
                      {envioPropio && envioModo === "cliente" && envioEnAgencia ? "Lo paga al recibir" : `${moneyPrefix} ${shippingTotal.toFixed(2)}`}
                    </span>
                  </div>
                  {montoYaAprobado > 0 && (
                    <div className="flex justify-between py-0.5 text-emerald-600 dark:text-emerald-400">
                      <span>Ya pagado</span>
                      <span>{moneyPrefix} {montoYaAprobado.toFixed(2)}</span>
                    </div>
                  )}
                  {advancePayment > 0 && (
                    <div className="flex justify-between py-0.5 text-muted-foreground">
                      <span>Adelanto de pago</span>
                      <span className="text-foreground">{moneyPrefix} {advancePayment.toFixed(2)}</span>
                    </div>
                  )}

                  {saldoAplicado > 0 && (
                    <div className="flex justify-between py-0.5 text-emerald-600 dark:text-emerald-400">
                      <span>Saldo a favor</span>
                      <span>{moneyPrefix} {saldoAplicado.toFixed(2)}</span>
                    </div>
                  )}

                  <div className="flex items-baseline justify-between border-t pt-3.5 mt-1.5">
                    <span className="text-sm font-bold">Total</span>
                    <span className="text-2xl font-extrabold tracking-tight">
                      {moneyPrefix} {grandTotal.toFixed(2)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded-lg bg-amber-50 border border-amber-100 px-3.5 py-2.5 mt-2.5 dark:bg-amber-500/10 dark:border-amber-800">
                    <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
                      Pendiente de pago
                    </span>
                    <span className="text-[15px] font-extrabold text-amber-600 dark:text-amber-400">
                      {moneyPrefix} {pendingPayment.toFixed(2)}
                    </span>
                  </div>
                  {envioPropio && envioModo === "cliente" && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {envioEnAgencia
                        ? `El cliente verá: «El envío se lo pagas a ${agenciaDe(orderDetails.enviaPor ?? null, true)} al recoger».`
                        : `El cliente verá: «El envío, ${moneyPrefix} ${shippingTotal.toFixed(2)}, se lo pagas a quien te entrega».`}
                    </p>
                  )}

                  <div className="h-1.5 rounded-full bg-muted overflow-hidden mt-3">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-primary to-green-500 transition-[width,opacity,transform]"
                      style={{ width: `${checklistPct}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground text-right mb-1">
                    {checklistDone} de {checklist.length} pasos completados
                  </p>

                  <ul className="space-y-2 py-1">
                    {checklist.map(({ ok, msg }) => (
                      <li
                        key={msg}
                        className={`flex items-center gap-2.5 text-xs font-medium ${
                          ok
                            ? "text-muted-foreground line-through decoration-border"
                            : "text-foreground"
                        }`}
                      >
                        <span
                          className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] ${
                            ok
                              ? "border-green-500 bg-green-500 text-white"
                              : "border-border bg-muted/40"
                          }`}
                        >
                          {ok && <Check className="h-2.5 w-2.5" strokeWidth={4} />}
                        </span>
                        {msg}
                      </li>
                    ))}
                  </ul>

                  <Button
                    type="button"
                    size="lg"
                    className={`w-full rounded-xl text-base font-semibold transition ${
                      (pendingProofUpload || canSubmit) && !isSubmitting
                        ? "bg-gradient-to-br from-primary to-green-600 text-white shadow-lg shadow-primary/25 hover:opacity-95"
                        : "bg-muted text-muted-foreground"
                    }`}
                    disabled={isSubmitting || (pendingProofUpload ? !paymentProofFile : !canSubmit)}
                    onClick={handleConfirmSale}
                  >
                    {isSubmitting ? (
                      <span className="flex items-center gap-2">
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                        Procesando...
                      </span>
                    ) : pendingProofUpload ? (
                      "Reintentar comprobante"
                    ) : orderId ? (
                      isEditingCcCodOrder ? "Guardar datos del pedido" : "Actualizar venta"
                    ) : (
                      leadId ? "Confirmar compra" : "Registrar pedido"
                    )}
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
        </fieldset>
      </main>
      {isEditingCcCodOrder && orderId && customerServiceOpen && (
        <CustomerServiceModal
          open={customerServiceOpen}
          orderId={orderId}
          onEditOrder={() => {
            setCustomerServiceOpen(false);
            void loadOrder();
          }}
          onClose={() => {
            setCustomerServiceOpen(false);
            router.push(returnTo ?? "/atencion-cliente");
          }}
        />
      )}
      {orderId && orderData?.commercialStage === "LEAD" && (
        <PaymentVerificationModal
          open={leadPaymentOpen}
          onClose={() => setLeadPaymentOpen(false)}
          orderId={orderId}
          orderNumber={orderData.orderNumber}
          canApprove={false}
          onPaymentUpdated={() => void refreshOrderPayments()}
        />
      )}
      <OrderReceiptModal
        open={receiptOpen}
        orderId={receiptOrderId}
        onClose={() => {
          setReceiptOpen(false);
          router.push("/ventas");
        }}
      />
    </div>
  );
}

function ScopedRegistrarVentaContent() {
  const { auth } = useAuth();
  const searchParams = useSearchParams();
  // Renewing the bearer keeps the draft. A different account, company or order
  // starts a fresh editor, including the pack engine's state.
  const scope = `${auth?.user.id ?? ""}:${auth?.company?.id ?? ""}:${searchParams.get("orderId") ?? "new"}`;
  return (
    <PacksProvider key={scope}>
      <RegistrarVentaContent />
    </PacksProvider>
  );
}

export default function RegistrarVentaPage() {
  return (
    <Suspense
      fallback={<div className="flex items-center justify-center h-screen">Cargando...</div>}
    >
      <ScopedRegistrarVentaContent />
    </Suspense>
  );
}
