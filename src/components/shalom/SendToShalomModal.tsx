"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Loader2,
  Truck,
  AlertCircle,
  Package,
  CheckCircle2,
  Plus,
  Printer,
  FileText,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";
import { useAuth } from "@/contexts/AuthContext";
import { API } from "@/lib/api";
import { getUserProfile } from "@/services/userService";
import { getCourierCard } from "@/features/shipping/shippingService";
import type { ProDefaults } from "@/features/shipping/types";
import { printShippingGuide } from "@/utils/printShippingGuide";
import { advancesAwaitingApproval } from "@/utils/guideOrderBalance";
import { usePendingAdvanceGuard } from "@/components/shared/PendingAdvanceDialog";
import type { OrderReceipt } from "@/utils/orderReceipt";
import { saleReceiptUrl, requiresAuthenticatedSaleMutation } from "@/services/saleTrackingService";
import type { ShippingGuide } from "@/components/modals/GuideDetailsModal";
import ShalomShippingLabelsModal from "@/components/modals/ShalomShippingLabelsModal";
import { useOrderLabelPrint } from "@/components/order-labels/useOrderLabelPrint";
import { buildWhatsAppUrl } from "@/utils/whatsapp/build-whatsapp-url";
import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import type { ShalomAgencyOption } from "@/services/shalomService";
import { isGenericShalomAgency, suggestAgencyFromAddress } from "@/components/shalom/shalomAgencyLocation";
import { ShalomAgencySelector as AgencySelector } from "@/components/shalom/ShalomAgencySelector";
import {
  useShalomAgencySearch,
  normalizeAgencyQuery,
  AGENCY_SEARCH_MIN_CHARS,
} from "@/components/shalom/useShalomAgencySearch";
import ShalomDniRetryForm from "@/components/shalom/ShalomDniRetryForm";
import { ShalomGuideNotice } from "@/components/guides-v23/ShalomGuideNotice";
import { guardarGuiaManual } from "@/components/guides-v23/registros";
import { usePagadorShalom } from "@/components/guides-v23/usePagadorShalom";
import type { FletePaga } from "@/components/guides-v23/pagador";
import ShalomManualRegisterForm, { type ShalomManualExtra } from "@/components/shalom/ShalomManualRegisterForm";
import { confirmarFleteShalom } from "@/services/courierLiquidationsService";
import { QueryClientContext } from "@tanstack/react-query";
import { fleteShalomNoticeKey } from "@/components/liquidaciones-courier/FleteShalomNotice";
import { plainShalomErrorMessage } from "@/components/shalom/shalomProviderOutage";
import { needsDniForDeclaracion } from "@/components/shalom/shalomPersonaNaturalFix";
import ShalomAlreadyRegisteredPanel from "@/components/shalom/ShalomAlreadyRegisteredPanel";
import {
  sendShalomInGroups,
  type ShalomRegisteredShipment,
  type ShalomSendResponse,
  type ShalomShipmentError,
  type ShalomShipmentTracking,
  type ShalomThrottleWaitState,
} from "@/components/shalom/shalomBatchSend";
import { ShalomSendStatus } from "@/components/shalom/ShalomSendStatus";
import { confirmShalomModality, type ShalomModalityItem } from "@/components/shalom/shalomModalityCheck";
import { buildTrackingUrl } from "@/lib/trackingToken";
import {
  DECLARACION_JURADA_NINGUNA,
  DECLARACION_JURADA_OPTIONS,
  declaracionJuradaErrorHint,
  SHALOM_PACKAGE_TYPES as PACKAGE_TYPES,
} from "@/components/shalom/shalomPackageTypes";
import { shipmentDefaultsFromCard } from "@/components/shalom/shalomCardDefaults";

/** Campos del paquete que precarga la ficha: al editar uno, el pedido pierde la pastilla «De la ficha de Shalom». */
/** Lo que el usuario edita del paquete: la ficha ya no lo pisa. */
const CARD_PACKAGE_FIELDS: readonly string[] = ["content", "aereo", "weight", "height", "width", "length"];
/** Lo que marca la pastilla «De la ficha» de «Detalles del paquete» (la modalidad no). */
const CARD_PACKAGE_PILL_FIELDS: readonly string[] = ["content", "weight", "height", "width", "length"];

/** FEAT-39 T6 (6.11) — pastilla de origen del dato («De la ficha de Shalom», «de la venta»), como en el mockup. */
function SourcePill({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium normal-case tracking-normal text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300",
        className,
      )}
    >
      {children}
    </span>
  );
}

type Agency = ShalomAgencyOption;

interface District {
  id_distrito: string;
  nombre_distrito: string;
}

interface ShipmentEntry {
  recipientDoc: string;
  recipientPhone: string;
  content: string;
  destinationSearch: string;
  destinationAgencyId: string;
  destinationAgencies: Agency[];
  loadingAgencies: boolean;
  securityCode: string;
  aereo: boolean;
  packageDetails: {
    quantity: number;
    weight: number;
    height: number;
    width: number;
    length: number;
  };
}

interface SendToShalomModalProps {
  open: boolean;
  onClose: () => void;
  orders: any[];
  onSuccess?: () => void;
  guideId?: string;
  companyId?: string;
  /** Guía completa (ya cargada por el padre) para poder imprimir la "Guía de
   * salida" desde el modal de éxito sin tener que volver a pedirla. */
  guide?: ShippingGuide | null;
  /** «Volver a registrar»: crea una guía nueva aunque el pedido ya tenga una (ya confirmado). */
  reRegister?: boolean;
  /**
   * FEAT-43: la empresa ve la versión 2.3 (casilla por pedido y «Ya lo registré» en todos). Cuántos pedidos de la guía ya
   * tienen guía de Shalom y cuántos faltan registrar, para el aviso de arriba. `vencidos`: ya se confirmó que su guía no
   * ingresó, así que se registran con una nueva. Sin esto, la pantalla de siempre.
   */
  guiasV23?: { withGuide: number; pending: number; vencidos?: ReadonlySet<string> } | null;
  /** FEAT-43 T2: última revisión de quién paga el flete (también en «Volver a registrar»). */
  conPagador?: boolean;
}

const extractRawShalomErrorMessage = (rawError: string): string => {
  if (!rawError) return "Error desconocido";
  try {
    const jsonMatch = rawError.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed.error) return parsed.error;
      if (parsed.message) return parsed.message;
    }
  } catch {}
  // Quitar el prefijo "Error en Shalom API: " si existe
  return rawError.replace(/^Error en Shalom API:\s*/i, "").trim();
};

/** Motivo para el usuario: el de Shalom o, si es por la declaración jurada, qué hacer. */
const extractShalomErrorMessage = (rawError: string): string => {
  const message = extractRawShalomErrorMessage(rawError);
  return declaracionJuradaErrorHint(message) ?? message;
};

export const isValidSecurityCode = (code: string): boolean => {
  if (!code || code.length !== 4) return false;

  // Detectar números consecutivos ascendentes: 1234, 2345, etc.
  const isAscending = code.split("").every((digit, i) => {
    if (i === 0) return true;
    return Number(digit) === Number(code[i - 1]) + 1;
  });

  // Detectar números consecutivos descendentes: 4321, 5432, etc.
  const isDescending = code.split("").every((digit, i) => {
    if (i === 0) return true;
    return Number(digit) === Number(code[i - 1]) - 1;
  });

  // Detectar todos los dígitos iguales: 1111, 2222, etc.
  const allSame = code.split("").every((digit) => digit === code[0]);

  return !isAscending && !isDescending && !allSame;
};

/** Genera `count` códigos de seguridad válidos (4 dígitos) y distintos entre sí. */
export const generateDistinctSecurityCodes = (count: number): string[] => {
  const codes = new Set<string>();
  while (codes.size < count) {
    const code = String(Math.floor(Math.random() * 10000)).padStart(4, "0");
    if (isValidSecurityCode(code)) codes.add(code);
  }
  return [...codes];
};

/**
 * FEAT-39 T2 — completa `count` códigos que faltan sin repetir los que ya tienen los demás pedidos.
 */
export const generateMissingSecurityCodes = (count: number, taken: string[]): string[] => {
  const used = new Set(taken);
  const codes: string[] = [];
  while (codes.length < count) {
    const [code] = generateDistinctSecurityCodes(1);
    if (!used.has(code)) {
      used.add(code);
      codes.push(code);
    }
  }
  return codes;
};

/** Datos que suma el registro a mano en la versión 2.3. */
type ManualExtra = ShalomManualExtra;

/** Agencia Shalom que el pedido ya trae guardada desde Registrar venta («Shalom — <nombre>»). */
interface SavedAgency {
  name: string;
  agencyId?: string;
  /** true cuando ya se buscó por el nombre de la agencia (último intento). */
  triedName: boolean;
  /** Distrito del cliente: si por el nombre no aparece, se vuelve a esta búsqueda. */
  place?: string;
}

const savedAgencyOfOrder = (order: any): SavedAgency | null => { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (order?.delivery?.type !== "AGENCY" || !order.delivery.agency) return null;
  const name = String(order.delivery.agency).replace(/^\s*Shalom\s*[—-]\s*/i, "").trim();
  // «SHALOM» a secas no es una agencia: buscarla taparía las del distrito.
  if (!name || (!order.delivery.agencyId && isGenericShalomAgency(name))) return null;
  const agencyId = order.delivery.agencyId ? String(order.delivery.agencyId) : undefined;
  return { name, agencyId, triedName: false };
};

const findSavedAgency = (agencies: Agency[], saved: SavedAgency): Agency | undefined => {
  const name = normalizeAgencyQuery(saved.name);
  return (
    (saved.agencyId
      ? agencies.find((a) => String(a.id_agencia) === saved.agencyId)
      : undefined) ??
    agencies.find((a) => normalizeAgencyQuery(a.nombre_agencia || "") === name)
  );
};

export default function SendToShalomModal({
  open,
  onClose,
  orders: allOrders,
  onSuccess,
  guideId,
  companyId: providedCompanyId,
  guide,
  reRegister = false,
  guiasV23,
  conPagador = false,
}: SendToShalomModalProps) {
  const { auth } = useAuth();
  // Sin provider (algunos tests) no hay caché que refrescar: se lee el contexto en vez de useQueryClient, que exige uno.
  const queryClient = React.useContext(QueryClientContext);
  const companyId = providedCompanyId || auth?.company?.id;
  // Pedidos guardados con «Ya lo registré en Shalom» antes de enviar: salen del formulario y no se mandan.
  const [savedManually, setSavedManually] = useState<ReadonlySet<string>>(new Set());
  const refreshOnClose = useRef(false);
  // FEAT-43: casilla por pedido. Sin marcar no se valida, no se cotiza y no se envía: sigue pendiente en la guía.
  const [uncheckedIds, setUncheckedIds] = useState<ReadonlySet<string>>(new Set());
  const listedOrders = useMemo(
    () => allOrders.filter((order) => !savedManually.has(order.id)),
    [allOrders, savedManually],
  );
  const orders = useMemo(
    () => (guiasV23 ? listedOrders.filter((order) => !uncheckedIds.has(order.id)) : listedOrders),
    [guiasV23, listedOrders, uncheckedIds],
  );
  useEffect(() => {
    if (open) setUncheckedIds(new Set());
  }, [open]);
  const pagador = usePagadorShalom({
    activo: conPagador,
    open,
    orders: listedOrders,
    guiaNueva: (id) => reRegister || (guiasV23?.vencidos?.has(id) ?? false),
  });
  const pagadorBloqueado = conPagador && pagador.bloqueado(orders.map((order) => order.id));
  const [originAgencies, setOriginAgencies] = useState<Agency[]>([]);
  const [originSearch, setOriginSearch] = useState<string>("");
  const [originAgency, setOriginAgency] = useState<string>("");
  const [globalSecurityCode, setGlobalSecurityCode] = useState<string>("");
  // true tras «Generar código distinto por pedido»: el código global deja de pisar los de cada pedido.
  const [codesPerOrder, setCodesPerOrder] = useState(false);
  // Agencia guardada en el pedido, pendiente de precargar cuando lleguen los resultados.
  const pendingSavedAgencyRef = useRef<Record<string, SavedAgency>>({});
  const [declaracionJurada, setDeclaracionJurada] = useState<string>(DECLARACION_JURADA_NINGUNA);
  const [loadingOrigins, setLoadingOrigins] = useState(false);
  // FEAT-39 T2: «Shalom Pro» de la ficha del courier de la guía (agencia de origen, paquete, peso, medidas, aéreo).
  const [cardDefaults, setCardDefaults] = useState<ProDefaults | null>(null);
  const appliedCardDefaultsRef = useRef(false);
  const cardOriginRef = useRef(false);
  // FEAT-39 T6 (6.11): lo que vino de la ficha (pastilla hasta que se edita) y de la venta (mientras sea la guardada).
  const [cardOrigin, setCardOrigin] = useState<string | null>(null);
  const [cardDeclaracion, setCardDeclaracion] = useState<string | null>(null);
  const [cardPackageOrders, setCardPackageOrders] = useState<Record<string, boolean>>({});
  const [saleAgencies, setSaleAgencies] = useState<Record<string, string>>({});
  // Lo que el usuario ya tocó en esta apertura: la ficha que llega después no lo pisa.
  const touchedRef = useRef({ origin: false, declaracion: false, packages: new Set<string>() });
  const [quoting, setQuoting] = useState(false);
  const [sending, setSending] = useState(false);
  // Avance del envío por grupos (solo con lotes grandes).
  const [sendProgress, setSendProgress] = useState<{ done: number; total: number } | null>(null);
  // Espera pedida por Shalom (429) y control para detener el envío en marcha.
  const [throttleWait, setThrottleWait] = useState<ShalomThrottleWaitState | null>(null);
  const [stopping, setStopping] = useState(false);
  const batchRunning = useRef(false);
  const sendAbort = useRef<AbortController | null>(null);
  const modalAbort = useRef<AbortController | null>(null);

  // Al cerrar o desmontar no se manda ni se consulta nada más.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    modalAbort.current = controller;
    return () => {
      controller.abort();
      sendAbort.current?.abort();
    };
  }, [open]);

  // Recargar o salir de la página corta el envío: el navegador pregunta antes.
  useEffect(() => {
    if (!sending) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [sending]);
  const {
    guard: guardAdvance,
    dismiss: dismissAdvanceWarning,
    dialog: advanceDialog,
  } = usePendingAdvanceGuard();

  // Si el modal se cierra con el aviso abierto, no debe reaparecer al reabrirlo.
  useEffect(() => {
    if (!open) dismissAdvanceWarning();
  }, [open, dismissAdvanceWarning]);
  const [totalQuoted, setTotalQuoted] = useState<number | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const [printingLabels, setPrintingLabels] = useState(false);
  const printGeneration = useRef(0);
  const printAbort = useRef<AbortController | null>(null);
  const printOwnerKey = JSON.stringify([companyId, auth?.company?.id, auth?.user?.id]);
  const openedPrintOwner = useRef(printOwnerKey);
  useEffect(() => {
    if (open) openedPrintOwner.current = printOwnerKey;
    // The orders belong to the session that opened this modal. A later login
    // cannot authorize printing its old, quantity-only public receipts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const printOrderKey = JSON.stringify(orders.map((order) => [
    order.id, order.companyId, order.status, order.stockVersion,
    order.confirmedStockVersion, order.unitAssignmentStatus,
    order.unitCatalogValidated, order.hasTrackedUnits,
  ]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
  const printScopeKey = JSON.stringify([
    open, companyId, auth?.company?.id, auth?.user?.id, auth?.accessToken, printOrderKey,
    guideId, guide?.id, guide?.guideNumber, guide?.status,
  ]);
  const currentPrintScope = useRef(printScopeKey);
  currentPrintScope.current = printScopeKey;
  useEffect(() => {
    setPrintingLabels(false);
    return () => {
      printGeneration.current += 1;
      printAbort.current?.abort();
      printAbort.current = null;
    };
  }, [printScopeKey]);

  // FEAT-40 F5: «Imprimir etiquetas de despacho» abre el modal de etiquetas (Despacho, sin ganchos). P2(c): ese
  // modal no sobrevive a este: se cierra al cerrar este modal, al cambiar de guía y al cambiar la empresa o el usuario.
  // Una recarga de la guía o de los pedidos, o renovar el token, no está en la clave: Despacho no tiene ganchos que una
  // recarga deje sin efecto, así que sigue abierto. El efecto cierra al limpiarse (cambia la clave o se desmonta).
  const labels = useOrderLabelPrint();
  const closeLabels = labels.close;
  const labelsHostKey = JSON.stringify([open, companyId, guideId, auth?.company?.id, auth?.user?.id]);
  useEffect(() => closeLabels, [labelsHostKey, closeLabels]);

  const [shipmentsData, setShipmentsData] = useState<Record<string, ShipmentEntry>>({});

  const [successSummary, setSuccessSummary] = useState<{
    total: number;
    successful: number;
    failed: number;
    errors: ShalomShipmentError[];
  } | null>(null);

  const [registeredShipments, setRegisteredShipments] = useState<ShalomRegisteredShipment[]>([]);
  const [registeredTrackingData, setRegisteredTrackingData] = useState<Record<string, ShalomShipmentTracking>>({});
  const [shalomLabelsOpen, setShalomLabelsOpen] = useState(false);
  const [aereoChangedShipments, setAereoChangedShipments] = useState<ShalomRegisteredShipment[]>([]);
  const [aereoUnverifiedShipments, setAereoUnverifiedShipments] = useState<ShalomRegisteredShipment[]>([]);

  // Búsqueda de agencias compartida con Registrar venta: caché por término mientras el modal
  // vive (20 pedidos del mismo distrito = UNA búsqueda), llamadas simultáneas compartidas,
  // respuestas viejas descartadas y espera a que se deje de tipear.
  const { fetchAgencies, scheduleFetchAgencies } = useShalomAgencySearch({
    onLoading: (type, loading) => {
      if (type === "origin") setLoadingOrigins(loading);
      else {
        setShipmentsData((prev) => ({
          ...prev,
          [type]: { ...prev[type], loadingAgencies: loading },
        }));
      }
    },
    onResult: (type, agencies) => {
      if (type === "origin") setOriginAgencies(agencies);
      else {
        // Precarga de la agencia que el pedido ya tiene guardada: primero se busca entre las
        // del distrito del cliente; si no está, se busca una vez por el nombre de la agencia.
        const pending = pendingSavedAgencyRef.current[type];
        const saved = pending ? findSavedAgency(agencies, pending) : undefined;
        if (saved) setSaleAgencies((prev) => ({ ...prev, [type]: saved.api_name }));
        let retryByName = "";
        let backToPlace = "";
        if (pending) {
          if (!saved && pending.triedName && pending.place) backToPlace = pending.place;
          if (saved || pending.triedName || pending.name.length < AGENCY_SEARCH_MIN_CHARS) {
            delete pendingSavedAgencyRef.current[type];
          } else {
            pending.triedName = true;
            retryByName = pending.name;
          }
        }
        setShipmentsData((prev) => ({
          ...prev,
          [type]: {
            ...prev[type],
            destinationAgencies: agencies,
            loadingAgencies: false,
            ...(saved && !prev[type]?.destinationAgencyId
              ? { destinationAgencyId: saved.api_name }
              : {}),
            ...(retryByName || backToPlace ? { destinationSearch: retryByName || backToPlace } : {}),
          },
        }));
        if (retryByName || backToPlace) void fetchAgencies(retryByName || backToPlace, type);
      }
    },
  });

  // Deps intencionalmente limitadas a [open]: el padre (GuideDetailsModal)
  // pasa `orders` como `ordersDetails.filter(...)`, que es un array NUEVO en
  // cada render del padre aunque el contenido no cambie. Si `orders` estuviera
  // en este array de deps, un envío exitoso (handleSend -> onSuccess() ->
  // fetchGuide() del padre, que actualiza ordersDetails) re-dispara este
  // efecto, que hace setIsSuccess(false) y pisa el setIsSuccess(true) recién
  // hecho — el modal "parpadea" y vuelve a la pantalla de configuración aunque
  // el envío a Shalom ya se haya completado correctamente en el backend.
  // `auth` es un estado de AuthContext que solo cambia por login/logout/
  // refresh de token — no hay un escenario legítimo donde deba resetearse todo
  // el formulario (agencias, código de seguridad, declaración jurada ya
  // cargados) mientras el modal ya está abierto. `fetchAgencies` es estable
  // (useCallback con deps []). auth/orders/fetchAgencies se siguen leyendo del
  // closure con su valor vigente; solo NO deben disparar una re-ejecución del
  // reset por sí solos.
  useEffect(() => {
    if (!open || allOrders.length === 0) return;

    setSavedManually(new Set());
    refreshOnClose.current = false;
    setIsSuccess(false);
    setSuccessSummary(null);
    setRegisteredShipments([]);
    setRegisteredTrackingData({});
    setShalomLabelsOpen(false);
    setAereoChangedShipments([]);
    setAereoUnverifiedShipments([]);
    setTotalQuoted(null);
    setGlobalSecurityCode("");
    setCodesPerOrder(false);
    pendingSavedAgencyRef.current = {};
    setDeclaracionJurada(DECLARACION_JURADA_NINGUNA);
    appliedCardDefaultsRef.current = false;
    cardOriginRef.current = false;
    setCardOrigin(null);
    setCardDeclaracion(null);
    setCardPackageOrders({});
    setSaleAgencies({});
    touchedRef.current = { origin: false, declaracion: false, packages: new Set<string>() };

    // Pre-fill origin: fetch perfil completo del usuario para obtener district/province
    const userId = auth?.user?.id;
    const accessToken = auth?.accessToken;
    if (userId && accessToken) {
      getUserProfile(userId, accessToken).then((profile) => {
        // La agencia de origen de la ficha del courier manda sobre el distrito del perfil.
        if (cardOriginRef.current) return;
        const storeDistrict =
          profile?.district || profile?.province || profile?.city || "";
        setOriginSearch(storeDistrict);
        if (storeDistrict) fetchAgencies(storeDistrict, "origin");
      });
    }

    const initialData: Record<string, ShipmentEntry> = {};
    allOrders.forEach((order) => {
      const savedAgency = savedAgencyOfOrder(order);
      const customerPlace =
        order.customer?.district || order.customer?.city || order.city || "";
      // Sin distrito del cliente se busca directo por el nombre de la agencia guardada.
      const destSearch = customerPlace || savedAgency?.name || "";
      if (savedAgency) {
        pendingSavedAgencyRef.current[order.id] = {
          ...savedAgency,
          triedName: !customerPlace,
          place: customerPlace || undefined,
        };
      }
      initialData[order.id] = {
        recipientDoc: order.customer?.dni || "",
        recipientPhone:
          order.recipientPhone || order.customer?.phoneNumber || "",
        content: "PAQUETE XXS",
        destinationSearch: destSearch,
        destinationAgencyId: "",
        destinationAgencies: [],
        loadingAgencies: false,
        securityCode: "",
        aereo: false,
        packageDetails: {
          quantity: 1,
          weight: 1,
          height: 10,
          width: 15,
          length: 10,
        },
      };
      if (destSearch) fetchAgencies(destSearch, order.id);
    });
    setShipmentsData(initialData);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // FEAT-39 T2: ficha del courier de la guía (solo lectura; si falla, el formulario queda como siempre).
  useEffect(() => {
    const courierId = guide?.courierId;
    if (!open || !companyId || !courierId) return;
    const controller = new AbortController();
    getCourierCard(companyId, courierId, controller.signal)
      .then((card) => {
        if (card?.profile?.integration === "SHALOM") setCardDefaults(card.profile.proDefaults ?? null);
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
      // FEAT-39 T6: se vuelve a leer en cada apertura (y si cambia el courier, no se aplica la ficha de otro).
      setCardDefaults(null);
    };
  }, [open, companyId, guide?.courierId]);

  // Se aplica una vez por apertura, cuando ya están los envíos armados. Solo a lo que sigue como al abrir: lo que el
  // usuario ya tocó (origen, declaración o el paquete de un pedido) no se pisa.
  useEffect(() => {
    if (!open || appliedCardDefaultsRef.current || Object.keys(shipmentsData).length === 0) return;
    const defaults = shipmentDefaultsFromCard(cardDefaults);
    if (!defaults) return;
    appliedCardDefaultsRef.current = true;
    const touched = touchedRef.current;
    if (defaults.originAgencyName && !touched.origin) {
      cardOriginRef.current = true;
      setOriginSearch(defaults.originAgencyName);
      setOriginAgency(defaults.originAgencyName);
      setCardOrigin(defaults.originAgencyName);
      void fetchAgencies(defaults.originAgencyName, "origin");
    }
    if (defaults.declaracion !== undefined && !touched.declaracion) {
      const value = defaults.declaracion === "" ? DECLARACION_JURADA_NINGUNA : defaults.declaracion;
      setDeclaracionJurada(value);
      setCardDeclaracion(value);
    }
    const hasPackage =
      !!defaults.content || !!defaults.weight || !!defaults.height || !!defaults.width || !!defaults.length;
    const packageOrderIds =
      hasPackage || defaults.aereo !== undefined
        ? orders.map((order) => String(order.id)).filter((id) => !touched.packages.has(id))
        : [];
    if (packageOrderIds.length === 0) return;
    const apply = new Set(packageOrderIds);
    setShipmentsData((prev) => {
      const next = { ...prev };
      for (const [orderId, entry] of Object.entries(prev)) {
        if (!apply.has(orderId)) continue;
        next[orderId] = {
          ...entry,
          ...(defaults.content ? { content: defaults.content } : {}),
          ...(defaults.aereo !== undefined ? { aereo: defaults.aereo } : {}),
          packageDetails: {
            ...entry.packageDetails,
            ...(defaults.weight ? { weight: defaults.weight } : {}),
            ...(defaults.height ? { height: defaults.height } : {}),
            ...(defaults.width ? { width: defaults.width } : {}),
            ...(defaults.length ? { length: defaults.length } : {}),
          },
        };
      }
      return next;
    });
    if (hasPackage) setCardPackageOrders(Object.fromEntries(packageOrderIds.map((id) => [id, true])));
  }, [open, cardDefaults, shipmentsData]); // eslint-disable-line react-hooks/exhaustive-deps

  // Propagar código global a todos los pedidos cuando cambia
  useEffect(() => {
    if (!open || orders.length === 0 || codesPerOrder) return;
    setShipmentsData((prev) => {
      const next = { ...prev };
      orders.forEach((order) => {
        if (next[order.id]) {
          next[order.id] = { ...next[order.id], securityCode: globalSecurityCode };
        }
      });
      return next;
    });
  }, [globalSecurityCode, orders, codesPerOrder]);

  // Un código aleatorio distinto para cada pedido (el código global deja de aplicarse).
  const handleGenerateCodesPerOrder = () => {
    const codes = generateDistinctSecurityCodes(orders.length);
    setGlobalSecurityCode("");
    setCodesPerOrder(true);
    setShipmentsData((prev) => {
      const next = { ...prev };
      orders.forEach((order, i) => {
        if (next[order.id]) {
          next[order.id] = { ...next[order.id], securityCode: codes[i] };
        }
      });
      return next;
    });
  };

  // FEAT-39 T2: «Faltan N códigos» completa solo los pedidos sin código válido.
  const ordersMissingCode = orders.filter((order) => !isValidSecurityCode(shipmentsData[order.id]?.securityCode || ""));
  const handleFillMissingCodes = () => {
    const taken = orders
      .map((order) => shipmentsData[order.id]?.securityCode || "")
      .filter((code) => isValidSecurityCode(code));
    const codes = generateMissingSecurityCodes(ordersMissingCode.length, taken);
    setShipmentsData((prev) => {
      const next = { ...prev };
      ordersMissingCode.forEach((order, i) => {
        if (next[order.id]) next[order.id] = { ...next[order.id], securityCode: codes[i] };
      });
      return next;
    });
  };

  /** FEAT-39 T6: el usuario editó el paquete del pedido; la ficha ya no lo pisa y se va la pastilla. */
  const markPackageEdited = (orderId: string, field: string) => {
    if (!CARD_PACKAGE_FIELDS.includes(field)) return;
    touchedRef.current.packages.add(orderId);
    if (!CARD_PACKAGE_PILL_FIELDS.includes(field)) return;
    setCardPackageOrders((prev) => (prev[orderId] ? { ...prev, [orderId]: false } : prev));
  };

  const updateShipmentField = (
    orderId: string,
    field: string,
    value: string | boolean | number | Agency[],
  ) => {
    markPackageEdited(orderId, field);
    setShipmentsData((prev) => {
      const current = prev[orderId] ?? ({} as ShipmentEntry);
      const newShipment: ShipmentEntry = { ...current, [field]: value } as ShipmentEntry;

      // If choosing a package type, sync dimensions
      if (field === "content") {
        const pkg = PACKAGE_TYPES.find((p) => p.value === value);
        if (pkg && pkg.h) {
          newShipment.packageDetails = {
            ...(current.packageDetails ?? {}),
            height: pkg.h,
            width: pkg.w ?? 0,
            length: pkg.l ?? 0,
          };
        }
      }

      return {
        ...prev,
        [orderId]: newShipment,
      };
    });

    if (field === "destinationSearch" && typeof value === "string") {
      scheduleFetchAgencies(value, orderId);
    }
  };

  const updatePackageDetail = (orderId: string, field: string, value: number) => {
    markPackageEdited(orderId, field);
    setShipmentsData((prev) => ({
      ...prev,
      [orderId]: {
        ...prev[orderId],
        packageDetails: {
          ...prev[orderId].packageDetails,
          [field]: value,
        },
      },
    }));
  };

  // `silent` se usa cuando `handleSend` cotiza automáticamente porque el
  // usuario no apretó "Cotizar Envío" a mano — sin toast ni spinner propio
  // (handleSend ya muestra "Enviando..."), y devuelve el monto para no
  // depender de leer el estado `totalQuoted` (podría no haberse
  // re-renderizado todavía dentro del mismo handleSend).
  const handleQuote = async (options?: { silent?: boolean }): Promise<number | null> => {
    const silent = options?.silent ?? false;
    try {
      if (!silent) setQuoting(true);
      const payload = {
        companyId: auth?.company?.id,
        shipments: orders.map((order) => {
          const data = shipmentsData[order.id];
          return {
            origin: originAgency,
            destination: data.destinationAgencyId,
            content: data.content,
            weight: String(data.packageDetails.weight),
            height: (Number(data.packageDetails.height) / 100).toFixed(2),
            width: (Number(data.packageDetails.width) / 100).toFixed(2),
            length: (Number(data.packageDetails.length) / 100).toFixed(2),
            quantity: String(data.packageDetails.quantity),
          };
        }),
      };

      // FEAT-24 SEC (sec6a): con la sesión; el `companyId` tiene que ser el del token (otro → 404).
      const res = await axiosAuth.post(`${API.integrations}/shalom/quote`, payload);
      if (res.data.success) {
        const amount = res.data.data.total_amount;
        setTotalQuoted(amount);
        if (!silent) toast.success(`Total: S/ ${amount}`);
        return amount;
      }
      return null;
    } catch (error: any) {
      if (!silent) toast.error(error.response?.data?.message || "Algo salió mal");
      return null;
    } finally {
      if (!silent) setQuoting(false);
    }
  };

  /** Manda a Shalom (vía ms-courier) solo los pedidos indicados, con los datos del formulario. */
  const postToShalom = async (
    orderIds: string[],
    extra: { quotedAmount?: number; onlyOrderIds?: string[]; reRegisterOrderIds?: string[] },
    docByOrder: Record<string, string> = {},
  ): Promise<ShalomSendResponse> => {
    const originAgencyObj = originAgencies.find((a) => a.api_name === originAgency);
    const orderDestinations: Record<string, string> = {};
    const orderDestinationNames: Record<string, string> = {};
    const packageDetails: Record<string, ShipmentEntry["packageDetails"] & { content: string; recipientDoc: string; recipientPhone: string; securityCode: string; aereo: boolean }> = {};

    orderIds.forEach((orderId) => {
      const data = shipmentsData[orderId];
      orderDestinations[orderId] = data.destinationAgencyId;

      const destAgencyObj = data.destinationAgencies?.find(
        (a: Agency) => a.api_name === data.destinationAgencyId,
      );
      orderDestinationNames[orderId] = destAgencyObj?.api_name || data.destinationAgencyId;

      packageDetails[orderId] = {
        weight: data.packageDetails.weight,
        height: data.packageDetails.height,
        width: data.packageDetails.width,
        length: data.packageDetails.length,
        content: data.content,
        recipientDoc: docByOrder[orderId] ?? data.recipientDoc,
        recipientPhone: data.recipientPhone,
        quantity: data.packageDetails.quantity,
        securityCode: data.securityCode,
        aereo: data.aereo ?? false,
      };
    });

    const nuevas = reRegister ? orderIds : orderIds.filter((id) => guiasV23?.vencidos?.has(id));
    const res = await axiosAuth.post(`${API.courier}/shipping-guides/${guideId}/send-to-shalom`, {
      companyId: auth?.company?.id,
      id: guideId,
      originAgencyId: originAgency,
      originAgencyName: originAgencyObj?.api_name || originAgency,
      orderDestinations,
      orderDestinationNames,
      packageDetails,
      securityCode: orderIds[0] ? shipmentsData[orderIds[0]]?.securityCode : "",
      quotedCurrency: "PEN",
      declaracionJurada: declaracionJurada === DECLARACION_JURADA_NINGUNA ? "" : declaracionJurada,
      ...extra,
      // Va aquí para que también lo lleve el reintento con DNI: sin esto volvería la guía vieja.
      // Sin `quotedAmount`: reemplazaría el costo de toda la guía de Powip con el de un solo pedido.
      ...(nuevas.length > 0 && { reRegisterOrderIds: nuevas, quotedAmount: undefined }),
    });
    return res.data;
  };

  // Confirma después la modalidad que Shalom no dejó verificar. No bloquea y se corta al cerrar.
  const checkModalityLater = (
    unverified: ShalomRegisteredShipment[],
    trackingData: Record<string, ShalomShipmentTracking>,
    signal: AbortSignal,
  ) => {
    const items: ShalomModalityItem[] = unverified.flatMap((r) => {
      const tracking = r.orderId ? trackingData[r.orderId] : undefined;
      return r.orderId && tracking?.orderNumber && tracking.orderCode
        ? [{ orderId: r.orderId, orderNumber: tracking.orderNumber, orderCode: tracking.orderCode }]
        : [];
    });
    void confirmShalomModality({
      items,
      signal,
      track: async (item) =>
        (
          await axiosAuth.post(`${API.integrations}/shalom/track`, {
            companyId: auth?.company?.id,
            orderNumber: item.orderNumber,
            orderCode: item.orderCode,
            refresh: true,
          })
        ).data,
      onConfirmed: (orderId, aereo) => {
        const shipment = unverified.find((r) => r.orderId === orderId);
        setAereoUnverifiedShipments((prev) => prev.filter((r) => r.orderId !== orderId));
        if (shipment && aereo && !shipmentsData[orderId]?.aereo) {
          setAereoChangedShipments((prev) => [...prev, shipment]);
          toast.warning("Algunos envíos fueron cambiados a aéreo por Shalom, no por Powip.");
        }
      },
    });
  };

  /** Número de guía para los avisos de modalidad. */
  const shipmentLabel = (s: ShalomRegisteredShipment, idx: number) =>
    s.trackingNumber ||
    s.guideNumber ||
    s.numero_guia ||
    (s.orderId ? registeredTrackingData[s.orderId]?.orderNumber : undefined) ||
    `Envío ${idx + 1}`;

  const stopSending = () => {
    setStopping(true);
    sendAbort.current?.abort();
  };

  const handleSend = async () => {
    // Un solo lote a la vez: un doble clic lanzaría dos.
    if (batchRunning.current) return;
    batchRunning.current = true;
    const abort = new AbortController();
    sendAbort.current = abort;
    const modalSignal = modalAbort.current?.signal;
    try {
      setSending(true);
      setStopping(false);
      // Primero lo que cambia en la venta: si algo no se pudo cambiar, no se registra nada en Shalom.
      if (conPagador && !(await pagador.guardar(orders.map((order) => order.id)))) return;
      if (modalSignal?.aborted) return;

      // "Cotizar Envío" es un botón separado y opcional — si el usuario
      // fue directo a "Confirmar y enviar" sin cotizar, `totalQuoted` queda
      // null y nunca se guarda el costo real de Shalom (Costo de envío
      // quedaba siempre en 0). Se cotiza acá mismo, en silencio, para que
      // el costo real siempre quede registrado sin depender de ese paso
      // manual. Se usa el valor devuelto (no el estado `totalQuoted`) por
      // si React no re-renderizó todavía dentro de este mismo handler.
      const quotedTotal = reRegister ? null : (totalQuoted ?? (await handleQuote({ silent: true })));

      const orderIds: string[] = orders.map((order) => order.id);
      const { summary, data: rawResults, errors: rawErrors, trackingData } = await sendShalomInGroups({
        orderIds,
        // Siempre se manda qué pedidos van: el modal puede tener solo los marcados de la guía y, sin la
        // lista, ms-courier toma todos los de la guía (los no marcados fallan por falta de agencia).
        send: (onlyOrderIds) =>
          postToShalom(onlyOrderIds, {
            quotedAmount: quotedTotal || undefined,
            onlyOrderIds,
          }),
        onProgress: (done, total) => setSendProgress({ done, total }),
        onWait: setThrottleWait,
        signal: abort.signal,
      });
      // Se cerró la ventana durante el envío: no queda dónde mostrar el resultado.
      if (modalSignal?.aborted) {
        if (summary.successful > 0) onSuccess?.();
        return;
      }

      // No usar `success` de la respuesta como gate: ms-courier lo calcula como
      // `successCount > 0`, así que en un fallo total (0 envíos exitosos)
      // viene en false aunque la petición haya resuelto 200 OK con
      // `errors` poblado. El feedback (toasts + resumen) debe mostrarse
      // siempre que la request HTTP haya resuelto, haya éxitos o no.

      // Enriquecer errores con el pedido: primero el orderId que manda ms-courier; si no viene,
      // por el documento enviado en este lote, luego por DNI del cliente y al final por index.
      const enrichedErrors: ShalomShipmentError[] = rawErrors.map((e) => {
        const byId = e.orderId ? orders.find((o) => o.id === e.orderId) : undefined;
        const sentDoc = e.shipmentInfo?.recipientDoc;
        const bySentDoc = sentDoc
          ? orders.filter((o) => shipmentsData[o.id]?.recipientDoc === sentDoc)
          : [];
        const byDoc = orders.find(
          (o) => o.customer?.dni && o.customer.dni === sentDoc,
        );
        const byIndex = typeof e.index === "number" ? orders[e.index] : undefined;
        const matchedOrder =
          byId || (bySentDoc.length === 1 ? bySentDoc[0] : undefined) || byDoc || byIndex;
        return {
          ...e,
          orderNumber: matchedOrder?.orderNumber || null,
          orderId: matchedOrder?.id || null,
        };
      });

      const successfulCount = summary.successful;

      setSuccessSummary({
        total: summary.total,
        successful: successfulCount,
        failed: summary.failed,
        errors: enrichedErrors,
      });

      setRegisteredShipments(rawResults);
      setRegisteredTrackingData(trackingData);
      if (summary.alreadyRegistered > 0) {
        toast.warning(
          `${summary.alreadyRegistered} pedido(s) ya tenían guía de Shalom: no se registró otra.`,
        );
      }

      const changedToAereo = rawResults.filter(
        (r) => r.shalomChangedToAereo === true,
      );
      setAereoChangedShipments(changedToAereo);
      if (changedToAereo.length > 0) {
        toast.warning(
          "Algunos envíos fueron cambiados a aéreo por Shalom, no por Powip.",
        );
      }

      const unverified = rawResults.filter(
        (r) => r.aereoVerificado === false && r.shalomChangedToAereo !== true,
      );
      setAereoUnverifiedShipments(unverified);
      if (unverified.length > 0 && modalSignal) {
        checkModalityLater(unverified, trackingData, modalSignal);
      }

      // Éxito total = hubo al menos un envío exitoso Y no vino ningún error.
      // No alcanza con "no vinieron errores": si el backend rompiera su
      // contrato y devolviera errors=[] junto con successful=0, esto caería
      // en un falso éxito (justo el bug que ya se corrigió para res.data.success).
      if (successfulCount > 0 && enrichedErrors.length === 0) {
        const newGuides = successfulCount - summary.alreadyRegistered;
        if (newGuides > 0) {
          toast.success(`¡Todas las guías (${newGuides}) han sido generadas en Shalom Pro!`);
        }
      } else if (enrichedErrors.length > 0) {
        const firstError = enrichedErrors[0];
        const orderLabel = firstError.orderNumber ? `[${firstError.orderNumber}] ` : "";
        const errorMsg = extractShalomErrorMessage(firstError?.error || "");
        const extraCount = enrichedErrors.length > 1 ? ` (+${enrichedErrors.length - 1} más)` : "";
        toast.warning(
          `${successfulCount} de ${summary.total} procesados correctamente`,
          {
            duration: 10000,
            description: `❌ ${orderLabel}${errorMsg}${extraCount}`,
          },
        );
      } else {
        toast.error("No se pudo registrar ningún envío en Shalom.");
      }

      // Sólo tratamos el envío como "exitoso" (pantalla de check + cierre)
      // si al menos una guía se generó. Con 0 éxitos ya se mostró el toast
      // de error/warning con el detalle — el modal permanece en la vista de
      // configuración para que el usuario pueda corregir y reintentar, en
      // vez de simular un cierre exitoso sin guías generadas.
      if (successfulCount > 0) {
        setIsSuccess(true);
        onSuccess?.();

        // FEAT-39 T2: ya no se reparte «Total Cotizado» en partes iguales. ms-courier guarda en cada pedido el precio
        // que devuelve Shalom al registrarlo (fuente COURIER); el reparto parejo lo pisaba con un promedio.
      }
    } catch (error: any) {
      const errorMessage =
        error.response?.data?.message || "No se pudieron registrar las guías";
      toast.error(errorMessage);
    } finally {
      batchRunning.current = false;
      setSending(false);
      setSendProgress(null);
      setThrottleWait(null);
    }
  };

  // Registra una guía más para un pedido que ya tenía una. Solo tras confirmar: la anterior sigue
  // viva en Shalom hasta que se anule allá.
  const handleRegisterAnother = async (orderId: string) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order || !shipmentsData[orderId] || !guideId) return;
    try {
      setSending(true);
      const res = await postToShalom([orderId], {
        onlyOrderIds: [orderId],
        reRegisterOrderIds: [orderId],
      });
      const result = res.data?.find((r) => r.orderId === orderId && r.success);
      if (!result) {
        const reason = extractShalomErrorMessage(res.errors?.[0]?.error || "");
        toast.error(`[${order.orderNumber}] ${reason}`);
        return;
      }
      setRegisteredShipments((prev) => [...prev.filter((r) => r.orderId !== orderId), result]);
      setRegisteredTrackingData((prev) => ({ ...prev, ...(res.trackingData || {}) }));
      toast.success(`Se registró una guía nueva para ${order.orderNumber}.`);
      onSuccess?.();
    } catch (error: any) {
      toast.error(error.response?.data?.message || "No se pudo registrar otra guía en Shalom");
    } finally {
      setSending(false);
    }
  };

  // Con la versión 2.3 pasa por ms-courier: suma oficina y clave, deja historial y reemplaza una guía vencida.
  const saveManualGuide = async (orderId: string, guideNumber: string, trackingCode: string, extra?: ManualExtra) => {
    // Con la guía ya guardada no se puede cambiar quién paga: va antes.
    if (conPagador && !(await pagador.guardar([orderId], "Registrado a mano en Shalom")))
      throw { response: { data: { message: "No se guardó la guía: revisa «¿Quién paga el flete?»." } } };
    if (!(guiasV23 && guideId))
      return axiosAuth.post(`${API.integrations}/shalom/manual-register`, { orderId, orderNumber: guideNumber, orderCode: trackingCode });
    const { fleteConfirmado, ...datos } = extra ?? {};
    const res = await guardarGuiaManual(guideId, orderId, { numero: guideNumber, codigo: trackingCode, ...datos });
    // Caso Dealer: el negocio marcó que en la página de Shalom ya quedó como pago en destino. La guía ya está guardada;
    // si confirmar falla, solo se avisa: se puede confirmar después en Liquidaciones.
    if (fleteConfirmado && companyId) {
      const aviso = "Guía guardada. No se confirmó el pago en destino: confírmalo en Liquidaciones.";
      await confirmarFleteShalom(companyId, guideId, [orderId]).then(
        (r) => {
          // El aviso «Falta confirmar en Shalom» de arriba baja al momento.
          void queryClient?.invalidateQueries({ queryKey: fleteShalomNoticeKey(companyId) });
          if (r.fleteCliente?.omitidos?.length) toast.warning(`${aviso} ${r.fleteCliente.omitidos[0].motivo}.`);
        },
        () => toast.warning(aviso),
      );
    }
    return res;
  };
  const manualExtended = (orderId: string) => {
    const order = orders.find((o) => o.id === orderId) ?? allOrders.find((o) => o.id === orderId);
    const paga = pagador.filas.get(orderId)?.paga;
    return guiasV23
      ? {
          oficina: savedAgencyOfOrder(order)?.name ?? order?.shippingOffice,
          ...(paga && { fletePaga: paga, onFletePaga: (value: FletePaga) => pagador.elegir(orderId, value) }),
        }
      : undefined;
  };

  // «Ya lo registré en Shalom»: guarda la guía que el usuario creó a mano en Shalom Pro.
  // No llama a Shalom. El pedido pasa de error a registrado en este resumen.
  const handleManualRegister = async (orderId: string, guideNumber: string, trackingCode: string, extra?: ManualExtra) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return;
    try {
      await saveManualGuide(orderId, guideNumber, trackingCode, extra);
      setRegisteredShipments((prev) => [
        ...prev.filter((r) => r.orderId !== orderId),
        { orderId, success: true, guideNumber, orderNumber: order.orderNumber },
      ]);
      setSuccessSummary((prev) =>
        prev
          ? {
              ...prev,
              successful: prev.successful + 1,
              failed: Math.max(0, prev.failed - 1),
              errors: prev.errors.filter((e) => e.orderId !== orderId),
            }
          : prev,
      );
      setIsSuccess(true);
      toast.success(`Pedido ${order.orderNumber} marcado como registrado en Shalom.`);
      onSuccess?.();
    } catch (error: any) {
      const message = error.response?.data?.message;
      toast.error(typeof message === "string" ? message : "No se pudo guardar la guía de Shalom");
    }
  };

  // Reenvía a Shalom un solo pedido que falló por «declaración jurada solo para persona natural»,
  // usando el DNI que escribió el usuario en lugar del RUC. El DNI solo va en este envío: no se
  // guarda en el cliente (su RUC sigue para la facturación). ms-courier no registra otra guía si el
  // pedido ya tiene una.
  const handleRetryWithDni = async (orderId: string, dni: string) => {
    const order = orders.find((o) => o.id === orderId);
    const data = shipmentsData[orderId];
    if (!order || !data || !guideId) return;

    try {
      const res = await postToShalom([orderId], { onlyOrderIds: [orderId] }, { [orderId]: dni });
      const registered = (res.summary?.successful || 0) > 0;
      if (registered) {
        const results = res.data || [];
        setRegisteredShipments((prev) => [
          ...prev.filter((r) => r.orderId !== orderId),
          ...results,
        ]);
        setRegisteredTrackingData((prev) => ({ ...prev, ...(res.trackingData || {}) }));
        // Solo el estado local del envío; el cliente no se modifica.
        setShipmentsData((prev) => ({ ...prev, [orderId]: { ...prev[orderId], recipientDoc: dni } }));
        setSuccessSummary((prev) =>
          prev
            ? {
                ...prev,
                successful: prev.successful + 1,
                failed: Math.max(0, prev.failed - 1),
                errors: prev.errors.filter((e) => e.orderId !== orderId),
              }
            : prev,
        );
        if (results[0]?.alreadyRegistered) {
          toast.warning(`El pedido ${order.orderNumber} ya tenía guía de Shalom: no se registró otra.`);
        } else {
          toast.success(`Pedido ${order.orderNumber} registrado en Shalom con el DNI.`);
        }
        setIsSuccess(true);
        onSuccess?.();
        return;
      }
      const newError: ShalomShipmentError | undefined = res.errors?.[0];
      // Se conserva el documento original (RUC) para que el formulario siga visible si Shalom
      // vuelve a pedir persona natural; si el error es otro, el formulario se oculta solo.
      setSuccessSummary((prev) =>
        prev
          ? {
              ...prev,
              errors: prev.errors.map((e) =>
                e.orderId === orderId ? { ...e, error: newError?.error || e.error } : e,
              ),
            }
          : prev,
      );
      toast.error(
        `[${order.orderNumber}] ${extractShalomErrorMessage(newError?.error || "")}`,
      );
    } catch (error: any) {
      toast.error(error.response?.data?.message || "No se pudo reenviar el pedido a Shalom");
    }
  };

  // El aviso al padre se deja para el cierre: recargar la guía ahora cambiaría los pedidos del formulario.
  const handleClose = () => {
    // Con el lote en marcha no se cierra sin querer (Escape o clic fuera): primero hay que detenerlo.
    if (batchRunning.current) {
      toast.info("Todavía estamos enviando. Para cerrar, primero cancela la espera o detén el envío.");
      return;
    }
    if (refreshOnClose.current) {
      refreshOnClose.current = false;
      onSuccess?.();
    }
    onClose();
  };

  // «Ya lo registré en Shalom» antes de enviar, para un pedido que ya había fallado.
  const handleManualBeforeSend = async (order: { id: string; orderNumber: string }, guideNumber: string, trackingCode: string, extra?: ManualExtra) => {
    try {
      await saveManualGuide(order.id, guideNumber, trackingCode, extra);
      toast.success(`Pedido ${order.orderNumber} marcado como registrado en Shalom.`);
      refreshOnClose.current = true;
      if (listedOrders.length === 1) {
        handleClose();
        return;
      }
      setSavedManually((prev) => new Set(prev).add(order.id));
    } catch (error: any) {
      const message = error.response?.data?.message;
      toast.error(typeof message === "string" ? message : "No se pudo guardar la guía de Shalom");
    }
  };

  const renderShalomErrors = (errors: ShalomShipmentError[]) =>
    errors.map((e, idx: number) => {
      const sentDoc =
        e.shipmentInfo?.recipientDoc ?? (e.orderId ? shipmentsData[e.orderId]?.recipientDoc : "");
      const showDniForm =
        !!e.orderId &&
        needsDniForDeclaracion({
          error: e.error,
          recipientDoc: sentDoc,
          declaracionJurada:
            declaracionJurada === DECLARACION_JURADA_NINGUNA ? "" : declaracionJurada,
        });
      return (
        <div key={e.orderId || idx} className="flex items-start gap-2" data-testid="shalom-send-error">
          <span className="font-mono text-amber-600 dark:text-amber-400">•</span>
          <div className="flex-1">
            <span className="font-semibold">
              {e.orderNumber
                ? `${e.orderNumber} — ${e.shipmentInfo?.recipientName || "Sin nombre"}`
                : e.shipmentInfo?.recipientName || "Sin nombre"}
              :
            </span>{" "}
            {plainShalomErrorMessage(e.error, extractShalomErrorMessage(e.error))}
            {showDniForm && e.orderId && (
              <ShalomDniRetryForm
                idPrefix={`shalom-${e.orderId}`}
                disabled={sending}
                onSubmit={(dni) => handleRetryWithDni(e.orderId as string, dni)}
              />
            )}
            {e.orderId && (
              <ShalomManualRegisterForm
                idPrefix={`shalom-${e.orderId}`}
                disabled={sending}
                extended={manualExtended(e.orderId)}
                onSubmit={(guide, code, extra) => handleManualRegister(e.orderId as string, guide, code, extra)}
              />
            )}
          </div>
        </div>
      );
    });

  const allDestinationsSet = useMemo(() => {
    if (!originAgency || orders.length === 0) return false;
    return orders.every((order) => {
      const data = shipmentsData[order.id];
      return (
        data?.destinationAgencyId &&
        data?.recipientDoc?.length >= 8 &&
        data?.recipientPhone?.length === 9 &&
        isValidSecurityCode(data?.securityCode || "")
      );
    });
  }, [originAgency, orders, shipmentsData]);

  // Calcula todos los problemas de validación para mostrar en el panel
  const validationIssues = useMemo(() => {
    const issues: { label: string; field: string; orderId?: string }[] = [];

    if (!originAgency)
      issues.push({ label: "Agencia de origen", field: "origen" });

    if (!codesPerOrder && (!globalSecurityCode || !isValidSecurityCode(globalSecurityCode)))
      issues.push({ label: "Código de seguridad global", field: "securityCode" });

    orders.forEach((order) => {
      const data = shipmentsData[order.id];
      const tag = `#${order.orderNumber}`;

      if (!data?.destinationAgencyId)
        issues.push({ label: "Agencia destino", field: "destino", orderId: tag });

      if (!data?.recipientDoc || data.recipientDoc.length < 8)
        issues.push({ label: "DNI / RUC", field: "doc", orderId: tag });

      if (!data?.recipientPhone || data.recipientPhone.length !== 9)
        issues.push({ label: "Teléfono (9 dígitos)", field: "phone", orderId: tag });

      if (!isValidSecurityCode(data?.securityCode || ""))
        issues.push({ label: "Código de seguridad", field: "code", orderId: tag });
    });

    return issues;
  }, [originAgency, globalSecurityCode, codesPerOrder, orders, shipmentsData]);

  // Compartido por los documentos de despacho y los rótulos Shalom:
  // incluye únicamente los pedidos que se registraron correctamente.
  const getSuccessfulOrders = () => {
    // Current responses identify each successful shipment by the Powip order ID.
    // Names are only a fallback for older responses; recipients can share a name.
    if (registeredShipments.some((shipment) => shipment.orderId)) {
      const successfulIds = new Set(registeredShipments
        .filter((shipment) => shipment.success === true)
        .map((shipment) => shipment.orderId));
      return orders.filter((order) => successfulIds.has(order.id));
    }
    return successSummary?.failed === 0
      ? orders
      : orders.filter((o) => {
          const failedNames = (successSummary?.errors || []).map(
            (e) => e.shipmentInfo?.recipientName,
          );
          return !failedNames.includes(o.customer?.fullName);
        });
  };

  const newShipments = registeredShipments.filter((s) => !s.alreadyRegistered);
  const alreadyRegisteredRows = registeredShipments
    .filter((s) => s.alreadyRegistered && s.orderId)
    .map((s) => {
      const order = orders.find((o) => o.id === s.orderId);
      return {
        orderId: s.orderId as string,
        orderNumber: order?.orderNumber || "",
        customerName: order?.customer?.fullName || "Sin nombre",
        guideNumber: s.orderNumber || registeredTrackingData[s.orderId as string]?.orderNumber,
        pickupKeyUnknown: s.pickupKeyUnknown,
      };
    });

  const shalomLabelOrders = getSuccessfulOrders().map((order) => ({
    ...order,
    courier: "Shalom",
    externalTrackingNumber: registeredTrackingData[order.id]?.orderNumber ||
      order.externalTrackingNumber || order.external_tracking_number,
    shippingCode: registeredTrackingData[order.id]?.orderCode ||
      order.shippingCode || order.shipping_code,
  }));

  const handlePrintGuideDeSalida = async () => {
    const successfulOrders = getSuccessfulOrders();
    if (successfulOrders.length === 0) {
      toast.warning("No hay pedidos exitosos para imprimir");
      return;
    }
    if (!guide) {
      toast.error(
        "No se pudo cargar la información de la guía para imprimir",
      );
      return;
    }
    const scope = printScopeKey;
    const token = auth?.accessToken;
    if (!open || openedPrintOwner.current !== printOwnerKey || !companyId || companyId !== auth?.company?.id ||
      !auth?.user?.id || (guideId && guide.id !== guideId) || successfulOrders.some((order) =>
        (order.companyId && order.companyId !== companyId) ||
        (requiresAuthenticatedSaleMutation(order) && !token))) {
      toast.error("La sesión o empresa cambió. Vuelve a abrir los pedidos para imprimir.");
      return;
    }
    printAbort.current?.abort();
    const controller = new AbortController();
    printAbort.current = controller;
    const generation = ++printGeneration.current;
    const isCurrent = () => !controller.signal.aborted &&
      currentPrintScope.current === scope && printGeneration.current === generation;
    setPrintingLabels(true);
    try {
      const printableOrders = successfulOrders.some(requiresAuthenticatedSaleMutation)
        ? await Promise.all(successfulOrders.map(async (order) => {
        // Quantity-only guide rows keep their existing totals, payments and rendering.
        if (!requiresAuthenticatedSaleMutation(order)) return order;
        const { data } = await axios.get<OrderReceipt>(saleReceiptUrl(API.ventas, order.id, order), {
          signal: controller.signal,
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!data || data.orderId !== order.id ||
          (data.companyId !== undefined && data.companyId !== companyId) ||
          (Number.isSafeInteger(order.stockVersion) && Number.isSafeInteger(data.stockVersion) && data.stockVersion! < order.stockVersion) ||
          typeof data.status !== "string" || !Array.isArray(data.items)) {
          throw new Error("El comprobante no corresponde al pedido solicitado.");
        }
        return {
          ...order,
          status: data.status,
          unitAssignmentStatus: data.unitAssignmentStatus,
          unitCatalogValidated: data.unitCatalogValidated,
          stockVersion: data.stockVersion,
          confirmedStockVersion: data.confirmedStockVersion,
          items: data.items,
        };
        }))
        : successfulOrders;
      if (!isCurrent()) return;
      await printShippingGuide(guide, printableOrders, auth?.company, { isCurrent, signal: controller.signal });
    } catch {
      if (isCurrent()) toast.error("No se pudieron cargar los datos de los pedidos para imprimir la guía");
    } finally {
      if (isCurrent()) {
        setPrintingLabels(false);
        printAbort.current = null;
      }
    }
  };

  // "Confirmar y enviar": si algún pedido tiene un adelanto sin aprobar, pide
  // confirmación explícita antes de despachar (aviso, no bloqueo).
  const handleSendClick = () =>
    guardAdvance(
      {
        rows: advancesAwaitingApproval(orders),
        action: "Si envías ahora",
        confirmLabel: "Enviar igual",
      },
      handleSend,
    );

  const handleShareTrackingWhatsApp = (order: any) => {
    const trackingUrl = buildTrackingUrl(order.orderNumber);
    const whatsappUrl = buildWhatsAppUrl(
      order.customer?.phoneNumber,
      `Hola ${order.customer?.fullName || ""}, tu pedido ${order.orderNumber} ya fue registrado con Shalom. Puedes seguir tu envío aquí: ${trackingUrl}`,
    );
    if (!whatsappUrl) {
      toast.error("El cliente no tiene un teléfono celular válido para WhatsApp");
      return;
    }
    window.open(whatsappUrl, "_blank", "noopener,noreferrer");
  };

  // FEAT-40 F5: «Imprimir etiquetas de despacho» abre el modal de etiquetas en Despacho con los pedidos que salieron
  // bien, en el orden de la pantalla. Sin ganchos (imprimir despacho no cambia el estado de ningún pedido) y sin
  // `isCurrent`: la sesión la cubre el hook del modal. El modal carga los pedidos y las plantillas por su cuenta, así
  // que acá no se piden recibos.
  const handlePrintLabels = () => {
    const successfulOrders = getSuccessfulOrders();

    if (successfulOrders.length === 0) {
      toast.warning("No hay pedidos exitosos para imprimir");
      return;
    }

    const token = auth?.accessToken;
    if (!open || openedPrintOwner.current !== printOwnerKey || !companyId || companyId !== auth?.company?.id ||
      !auth?.user?.id || successfulOrders.some((order) =>
        (order.companyId && order.companyId !== companyId) ||
        (requiresAuthenticatedSaleMutation(order) && !token))) {
      toast.error("La sesión o empresa cambió. Vuelve a abrir los pedidos para imprimir.");
      return;
    }
    // P6: el courier de la guía va como pista, para un pedido agregado a la guía sin courier propio (si no, saldría
    // con la plantilla General); uno que ya trae courier se queda con el suyo.
    labels.open({
      initialTab: "despacho",
      orders: successfulOrders.map(({ id, orderNumber }) => ({
        id,
        orderNumber,
        courierId: guide?.courierId ?? null,
        courier: guide?.courierName ?? null,
      })),
    });
  };

  return (
    <>
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-6xl max-h-[90vh] p-0 bg-white dark:bg-slate-900 overflow-visible">
        {/* Wrapper interno que maneja el layout — DialogContent mantiene su comportamiento nativo de Radix UI */}
        <div
          className="relative flex flex-col"
          style={{ maxHeight: "calc(90vh - 2rem)" }}
        >
          {/* Header fijo */}
          <div className="flex-shrink-0 bg-white dark:bg-slate-900 border-b dark:border-slate-700 p-6 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
                Enviar a Shalom Pro
              </h2>
            </div>
          </div>
          {/* Contenido scrolleable */}
          <div className="flex-1 overflow-y-auto min-h-0">
            <div className="p-6 space-y-6">
              {listedOrders.length === 0 ? (
                <div className="py-20 text-center text-slate-400 dark:text-slate-500">
                  No hay pedidos seleccionados
                </div>
              ) : isSuccess ? (
                <div className="flex flex-col items-center justify-center py-16 space-y-8 animate-in fade-in zoom-in duration-500">
                  <div className="relative">
                    <div className="absolute inset-0 bg-green-100 rounded-full animate-ping opacity-20 scale-150" />
                    <CheckCircle2 className="h-28 w-28 text-green-500 relative z-10" />
                  </div>

                  <div className="text-center space-y-3 max-w-md">
                    <h2 className="text-3xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                      {successSummary?.failed !== 0
                        ? "¡Registro Parcial!"
                        : alreadyRegisteredRows.length > 0 && newShipments.length === 0
                          ? "Estos pedidos ya tenían guía"
                          : "¡Registro Exitoso!"}
                    </h2>

                    {successSummary && (
                      <div className="space-y-2">
                        {successSummary.failed > 0 && (
                          <div className="mt-4 p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg">
                            <p className="text-amber-800 dark:text-amber-400 font-bold text-sm mb-2">
                              ⚠️ {successSummary.failed} envíos fallaron:
                            </p>
                            <div className="text-xs text-amber-700 dark:text-amber-500 space-y-1 text-left max-h-64 overflow-y-auto">
                              {renderShalomErrors(successSummary.errors)}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {aereoChangedShipments.length > 0 && (
                      <div className="mt-4 p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg text-left w-full max-w-md">
                        <p className="text-amber-800 dark:text-amber-400 font-bold text-sm mb-2">
                          Aviso: modalidad cambiada por Shalom
                        </p>
                        <div className="text-xs text-amber-700 dark:text-amber-500 space-y-1 max-h-32 overflow-y-auto">
                          {aereoChangedShipments.map((s, idx: number) => (
                            <div key={idx} className="flex items-start gap-2">
                              <span className="font-mono text-amber-600 dark:text-amber-400">•</span>
                              <span>
                                <span className="font-semibold font-mono">
                                  {shipmentLabel(s, idx)}
                                </span>{" "}
                                — Este envío fue cambiado a aéreo por Shalom, no por Powip.
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {aereoUnverifiedShipments.length > 0 && (
                      <div className="mt-4 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg text-left w-full max-w-md">
                        <p className="text-slate-700 dark:text-slate-300 font-bold text-sm mb-2">
                          Modalidad no confirmada
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
                          Las guías ya están creadas. Estamos confirmando de a una si quedaron terrestres o aéreas; las
                          que sigan aquí al cerrar, revísalas en Shalom Pro.
                        </p>
                        <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1 max-h-32 overflow-y-auto">
                          {aereoUnverifiedShipments.map((s, idx: number) => (
                            <div key={idx} className="flex items-start gap-2">
                              <span className="font-mono text-slate-400 dark:text-slate-500">•</span>
                              <span className="font-mono font-semibold">
                                {shipmentLabel(s, idx)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <ShalomAlreadyRegisteredPanel
                      rows={alreadyRegisteredRows}
                      disabled={sending}
                      onRegisterAnother={handleRegisterAnother}
                    />

                    {newShipments.length > 0 && (
                      <div className="mt-2 p-3 bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800 rounded-lg text-left w-full max-w-md">
                        <p className="text-xs font-bold text-green-700 dark:text-green-400 mb-2">
                          Guías registradas en Shalom:
                        </p>
                        <div className="space-y-1 max-h-32 overflow-y-auto">
                          {newShipments.map((s, i: number) => {
                            const registeredOrder = s.orderId
                              ? orders.find((order) => order.id === s.orderId)
                              : orders[i];
                            const tracking = s.orderId ? registeredTrackingData[s.orderId] : undefined;
                            return (
                              <div key={s.orderId || i} className="flex justify-between items-center gap-2 text-xs py-0.5 border-b border-green-100 dark:border-green-900 last:border-0">
                                <span className="text-green-800 dark:text-green-300 truncate pr-2">
                                  {s.recipientName || registeredOrder?.customer?.fullName || `Pedido ${i + 1}`}
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="font-mono font-bold text-green-700 dark:text-green-400">
                                    {tracking?.orderNumber || s.trackingNumber || s.guideNumber || s.numero_guia || "—"}
                                  </span>
                                  {registeredOrder && (
                                    <button
                                      type="button"
                                      title="Enviar seguimiento por WhatsApp"
                                      onClick={() => handleShareTrackingWhatsApp(registeredOrder)}
                                      className="text-[#25D366] hover:text-[#1EBE5A] shrink-0"
                                    >
                                      <WhatsAppIcon className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <p className="text-slate-500 dark:text-slate-400 font-medium text-sm leading-relaxed mt-4">
                      Puedes realizar el seguimiento detallado en la vista de{" "}
                      <span className="text-blue-600 font-bold italic underline underline-offset-4 decoration-blue-200">
                        Seguimiento Courier
                      </span>
                      .
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:flex-wrap justify-center gap-3">
                    <Button
                      onClick={handlePrintLabels}
                      disabled={printingLabels}
                      variant="outline"
                      className="gap-2 h-12 px-8 font-bold border-slate-300 dark:border-slate-600 dark:text-slate-200"
                    >
                      <Printer className="h-4 w-4" />
                      Imprimir etiquetas de despacho
                      {successSummary && successSummary.successful > 0 && (
                        <span className="ml-1 text-xs text-muted-foreground">
                          ({successSummary.successful})
                        </span>
                      )}
                    </Button>
                    <Button
                      onClick={() => setShalomLabelsOpen(true)}
                      disabled={openedPrintOwner.current !== printOwnerKey || !auth?.accessToken || companyId !== auth?.company?.id || !shalomLabelOrders.length}
                      variant="outline"
                      className="gap-2 h-12 px-8 font-bold border-slate-300 dark:border-slate-600 dark:text-slate-200"
                    >
                      <FileText className="h-4 w-4" />
                      Etiqueta de envío Shalom
                    </Button>
                    <Button
                      onClick={handlePrintGuideDeSalida}
                      disabled={printingLabels}
                      variant="outline"
                      className="gap-2 h-12 px-8 font-bold border-slate-300 dark:border-slate-600 dark:text-slate-200"
                    >
                      <FileText className="h-4 w-4" />
                      Imprimir guía
                    </Button>
                    <Button
                      onClick={handleClose}
                      className="bg-slate-900 hover:bg-black dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 text-white px-12 h-12 font-bold rounded-2xl shadow-xl shadow-slate-200 transition hover:-translate-y-0.5 active:translate-y-0 active:scale-95"
                    >
                      Entendido, cerrar
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Fallo total: el modal sigue en configuración; se listan los errores de
                      Shalom para corregir y, si aplica, reenviar con DNI. */}
                  {successSummary && successSummary.errors.length > 0 && (
                    <div
                      className="p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg"
                      data-testid="shalom-send-errors-panel"
                    >
                      <p className="text-amber-800 dark:text-amber-400 font-bold text-sm mb-2">
                        ⚠️ {successSummary.errors.length} envíos fallaron en Shalom:
                      </p>
                      <div className="text-xs text-amber-700 dark:text-amber-500 space-y-2 max-h-64 overflow-y-auto">
                        {renderShalomErrors(successSummary.errors)}
                      </div>
                    </div>
                  )}
                  {guiasV23 && (
                    <ShalomGuideNotice
                      guideNumber={guide?.guideNumber}
                      toRegister={listedOrders.length}
                      withGuide={guiasV23.withGuide}
                      stillPending={Math.max(0, guiasV23.pending - allOrders.length)}
                    />
                  )}
                  {/* Configuración Global */}
                  <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl p-6 mb-8 space-y-6">
                    <div className="relative">
                      {cardOrigin !== null && originAgency === cardOrigin && (
                        <SourcePill className="absolute right-0 top-0">De la ficha de Shalom</SourcePill>
                      )}
                      <AgencySelector
                        label="Agencia de origen (tu tienda)"
                        agencyLabel="Agencia (Origen)"
                        searchPlaceholder="Lima, Arequipa, etc."
                        agencies={originAgencies}
                        searchValue={originSearch}
                        selectedAgency={originAgency}
                        onSearchChange={(val) => {
                          touchedRef.current.origin = true;
                          setOriginSearch(val);
                          scheduleFetchAgencies(val, "origin");
                        }}
                        onAgencyChange={(val) => {
                          touchedRef.current.origin = true;
                          setCardOrigin(null);
                          setOriginAgency(val);
                        }}
                        isLoadingAgencies={loadingOrigins}
                        error={!originAgency}
                      />
                    </div>

                    {/* Código de seguridad global */}
                    <div className="border-t dark:border-slate-700 pt-5">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <Label className="text-sm font-bold text-slate-700 dark:text-slate-200">
                              Código de seguridad{" "}
                              <span className="text-blue-500 text-xs font-medium">
                                {codesPerOrder
                                  ? "— un código distinto por pedido"
                                  : "— aplica a todos los pedidos"}
                              </span>
                            </Label>
                            {globalSecurityCode &&
                              !isValidSecurityCode(globalSecurityCode) && (
                                <span className="text-[10px] font-bold text-red-500">
                                  INVÁLIDO
                                </span>
                              )}
                            {!globalSecurityCode && !codesPerOrder && (
                              <span className="text-[10px] font-bold text-red-500">
                                FALTANTE
                              </span>
                            )}
                          </div>
                          <div className="space-y-1">
                            <Input
                              value={globalSecurityCode}
                              onChange={(e) => {
                                const val = e.target.value.replace(/\D/g, "").slice(0, 4);
                                setGlobalSecurityCode(val);
                                // Escribir un código vuelve al modo «uno para todos».
                                setCodesPerOrder(false);
                                if (
                                  val.length === 4 &&
                                  !isValidSecurityCode(val)
                                ) {
                                  toast.error(
                                    "Código inválido: no uses números consecutivos (ej: 1234, 4321) ni repetidos (ej: 1111)",
                                  );
                                }
                              }}
                              placeholder="Ej: 1357"
                              maxLength={4}
                              className={cn(
                                "h-9 bg-white dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100",
                                !codesPerOrder &&
                                (!globalSecurityCode ||
                                  (globalSecurityCode.length > 0 &&
                                    globalSecurityCode.length < 4) ||
                                  (globalSecurityCode.length === 4 &&
                                    !isValidSecurityCode(globalSecurityCode))) &&
                                  "border-red-500",
                              )}
                            />
                            <span className="text-[9px] text-slate-400 dark:text-slate-500 font-medium italic">
                              4 dígitos sin secuencias ni repetidos
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-8 w-full text-xs"
                              onClick={handleGenerateCodesPerOrder}
                            >
                              Generar código distinto por pedido
                            </Button>
                            {codesPerOrder && ordersMissingCode.length > 0 && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-8 w-full border-amber-400 text-xs text-amber-700"
                                onClick={handleFillMissingCodes}
                              >
                                {ordersMissingCode.length === 1 ? "Falta 1 código: generarlo" : `Faltan ${ordersMissingCode.length} códigos: generarlos`}
                              </Button>
                            )}
                          </div>
                        </div>

                        {/* Declaración jurada global */}
                        <div>
                          <div className="mb-2 flex flex-wrap items-center gap-2">
                            <Label className="text-sm font-bold text-slate-700 dark:text-slate-200">
                              Declaración jurada{" "}
                              <span className="text-blue-500 text-xs font-medium">
                                — aplica a todos los pedidos
                              </span>
                            </Label>
                            {cardDeclaracion !== null && declaracionJurada === cardDeclaracion && (
                              <SourcePill>De la ficha de Shalom</SourcePill>
                            )}
                          </div>
                          <Select
                            value={declaracionJurada}
                            onValueChange={(val) => {
                              touchedRef.current.declaracion = true;
                              setCardDeclaracion(null);
                              setDeclaracionJurada(val);
                            }}
                          >
                            <SelectTrigger className="h-9 bg-white dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="dark:bg-slate-800 dark:border-slate-700">
                              {DECLARACION_JURADA_OPTIONS.map((opt) => (
                                <SelectItem
                                  key={opt.value}
                                  value={opt.value}
                                  className="dark:focus:bg-slate-700"
                                >
                                  {opt.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    </div>
                    {pagador.panel(new Set(orders.map((order) => order.id)), sending)}
                  </div>

                  <div className="space-y-4">
                    <h3 className="text-sm font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                      Destino y Detalles por Orden
                    </h3>

                    {listedOrders.map((order) => {
                      const data = shipmentsData[order.id] || {};
                      const suggestedAgency = data.destinationAgencyId
                        ? null
                        : suggestAgencyFromAddress(
                            data.destinationAgencies || [],
                            order.customer?.address || order.address,
                            order.customer?.province,
                          );
                      const details = data.packageDetails || {};
                      const checked = !guiasV23 || !uncheckedIds.has(order.id);
                      const checkbox = guiasV23 && (
                        <Checkbox
                          checked={checked}
                          disabled={sending}
                          aria-label={`Registrar ahora el pedido ${order.orderNumber}`}
                          onCheckedChange={(value) =>
                            setUncheckedIds((prev) => {
                              const next = new Set(prev);
                              if (value) next.delete(order.id);
                              else next.add(order.id);
                              return next;
                            })
                          }
                        />
                      );
                      if (!checked)
                        return (
                          <Card
                            key={order.id}
                            className="border-slate-200 dark:border-slate-700 dark:bg-slate-800"
                          >
                            <CardContent className="px-6 py-4">
                              <h4 className="flex items-center gap-2 text-lg font-bold text-slate-800 dark:text-slate-100">
                                {checkbox}#{order.orderNumber}
                              </h4>
                              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                No se registra ahora. Sigue pendiente en la guía.
                              </p>
                            </CardContent>
                          </Card>
                        );

                      return (
                        <Card
                          key={order.id}
                          className="overflow-hidden border-slate-200 dark:border-slate-700 dark:bg-slate-800"
                        >
                          <CardContent className="p-6">
                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                              {/* Info Cliente */}
                              <div className="lg:col-span-4 space-y-6 border-r dark:border-slate-700 pr-8">
                                <div>
                                  <h4 className="flex items-center gap-2 font-bold text-lg text-slate-800 dark:text-slate-100">
                                    {checkbox}
                                    <span>#{order.orderNumber}</span>
                                  </h4>
                                  {guiasV23 && order.shalomStatus !== "FALLIDO" && (
                                    <ShalomManualRegisterForm
                                      idPrefix={`shalom-pre-${order.id}`}
                                      initialGuideNumber={guiasV23.vencidos?.has(order.id) ? null : order.externalTrackingNumber || order.external_tracking_number}
                                      disabled={sending}
                                      extended={manualExtended(order.id)}
                                      onSubmit={(guideNumber, code, extra) => handleManualBeforeSend(order, guideNumber, code, extra)}
                                    />
                                  )}
                                  {order.shalomStatus === "FALLIDO" && (
                                    <div className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                                      Este pedido ya falló antes. Si lo registraste a mano en Shalom Pro, guarda
                                      la guía aquí y no lo envíes: se crearía una guía duplicada.
                                      <ShalomManualRegisterForm
                                        idPrefix={`shalom-pre-${order.id}`}
                          initialGuideNumber={order.externalTrackingNumber || order.external_tracking_number}
                                        disabled={sending}
                                        extended={manualExtended(order.id)}
                                      onSubmit={(guideNumber, code, extra) => handleManualBeforeSend(order, guideNumber, code, extra)}
                                      />
                                    </div>
                                  )}
                                  <div className="mt-1.5 space-y-0.5">
                                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                                      {order.customer?.fullName || "—"}
                                    </p>
                                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                                      {order.customer?.address || order.address || "—"}
                                    </p>
                                    {order.delivery?.type === "AGENCY" && order.delivery.agency && (
                                      <p className="text-xs font-medium text-blue-700 dark:text-blue-300">Agencia elegida: {order.delivery.agency}. Selecciona la agencia correspondiente en Shalom.</p>
                                    )}
                                    {(order.customer?.district || order.customer?.city || order.customer?.province) && (
                                      <p className="text-[11px] text-slate-400 dark:text-slate-500">
                                        {[order.customer?.district, order.customer?.city || order.customer?.province]
                                          .filter(Boolean)
                                          .join(" — ")}
                                      </p>
                                    )}
                                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                                      DNI:{" "}
                                      <span className="font-medium text-slate-600 dark:text-slate-300">
                                        {order.customer?.dni || "—"}
                                      </span>
                                    </p>
                                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                                      Tel:{" "}
                                      <span className="font-medium text-slate-600 dark:text-slate-300">
                                        {order.customer?.phoneNumber || order.recipientPhone || "—"}
                                      </span>
                                    </p>
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                  <div className="space-y-1">
                                    <Label className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase">
                                      DNI / RUC (DESTINATARIO)
                                    </Label>
                                    <Input
                                      value={data.recipientDoc}
                                      onChange={(e) =>
                                        updateShipmentField(
                                          order.id,
                                          "recipientDoc",
                                          e.target.value,
                                        )
                                      }
                                      className={cn(
                                        "h-8 text-xs dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100",
                                        !data.recipientDoc &&
                                          "border-red-500 bg-white dark:bg-red-950/20",
                                      )}
                                    />
                                  </div>
                                  <div className="space-y-1">
                                    <Label className="text-[9px] font-bold text-slate-400 dark:text-slate-500 uppercase">
                                      TELÉFONO (DESTINATARIO)
                                    </Label>
                                    <Input
                                      value={data.recipientPhone}
                                      onChange={(e) =>
                                        updateShipmentField(
                                          order.id,
                                          "recipientPhone",
                                          e.target.value,
                                        )
                                      }
                                      className={cn(
                                        "h-8 text-xs dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100",
                                        data.recipientPhone?.length !== 9 &&
                                          "border-red-500 bg-white dark:bg-red-950/20",
                                      )}
                                    />
                                    <span className="text-[8px] text-slate-400 dark:text-slate-500 font-medium ml-1 italic">
                                      (9 dígitos)
                                    </span>
                                  </div>
                                </div>

                                {/* Bloque de dirección de entrega */}
                                {(order.customer?.address || order.customer?.district || order.customer?.city || order.customer?.province) && (
                                  <div className="p-2.5 bg-blue-50/60 dark:bg-blue-950/20 rounded-lg border border-blue-100 dark:border-blue-900 space-y-1">
                                    <p className="text-[9px] font-bold text-blue-500 dark:text-blue-400 uppercase tracking-wide">
                                      Dirección de entrega
                                    </p>
                                    {order.customer?.address && (
                                      <p className="text-[11px] text-slate-700 dark:text-slate-200 font-medium leading-tight">
                                        {order.customer.address}
                                      </p>
                                    )}
                                    {order.delivery?.type === "AGENCY" && order.delivery.agency && (
                                      <p className="text-xs font-medium text-blue-700 dark:text-blue-300">Agencia elegida: {order.delivery.agency}. Confirma la agencia de destino en Shalom.</p>
                                    )}
                                    <div className="flex flex-wrap gap-3">
                                      {order.customer?.district && (
                                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                          Dist: <span className="font-semibold text-slate-700 dark:text-slate-200">{order.customer.district}</span>
                                        </span>
                                      )}
                                      {(order.customer?.city || order.customer?.province) && (
                                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                          Prov: <span className="font-semibold text-slate-700 dark:text-slate-200">{order.customer?.city || order.customer?.province}</span>
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                )}

                                {/* Código de seguridad por orden */}
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between">
                                    <Label className="text-[9px] font-bold text-blue-500 dark:text-blue-400 uppercase tracking-tight">
                                      Cód. Seguridad
                                    </Label>
                                    {!isValidSecurityCode(data.securityCode || "") && (
                                      <span className="text-[9px] font-bold text-red-500">
                                        FALTANTE
                                      </span>
                                    )}
                                  </div>
                                  <Input
                                    value={data.securityCode || ""}
                                    onChange={(e) => {
                                      const val = e.target.value.replace(/\D/g, "").slice(0, 4);
                                      updateShipmentField(order.id, "securityCode", val);
                                      if (val.length === 4 && !isValidSecurityCode(val)) {
                                        toast.error(
                                          "Código inválido: sin secuencias ni repetidos",
                                        );
                                      }
                                    }}
                                    placeholder="Ej: 1357"
                                    maxLength={4}
                                    className={cn(
                                      "h-8 text-xs dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100",
                                      (!data.securityCode ||
                                        (data.securityCode.length > 0 && data.securityCode.length < 4) ||
                                        (data.securityCode.length === 4 && !isValidSecurityCode(data.securityCode))) &&
                                        "border-red-500",
                                    )}
                                  />
                                </div>

                              </div>

                              {/* Selección Agencia */}
                              <div className="lg:col-span-5 space-y-6">
                                <div className="relative">
                                  {!!data.destinationAgencyId &&
                                    data.destinationAgencyId === saleAgencies[order.id] && (
                                      <SourcePill className="absolute right-0 top-0">de la venta</SourcePill>
                                    )}
                                  <AgencySelector
                                    label={`Agencia de Destino (${order.customer?.district || order.customer?.city || "Provincia"})`}
                                    searchPlaceholder="Buscar distrito / provincia"
                                    agencies={data.destinationAgencies || []}
                                    searchValue={data.destinationSearch}
                                    selectedAgency={data.destinationAgencyId}
                                    onSearchChange={(val) =>
                                      updateShipmentField(
                                        order.id,
                                        "destinationSearch",
                                        val,
                                      )
                                    }
                                    onAgencyChange={(id) =>
                                      updateShipmentField(
                                        order.id,
                                        "destinationAgencyId",
                                        id,
                                      )
                                    }
                                    isLoadingAgencies={data.loadingAgencies}
                                    error={!data.destinationAgencyId}
                                  />
                                  {suggestedAgency && (
                                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                                      <span>
                                        Según la dirección: <b>{suggestedAgency.nombre_agencia}</b>
                                      </span>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-7 text-xs"
                                        aria-label={`Usar ${suggestedAgency.nombre_agencia} en ${order.orderNumber}`}
                                        onClick={() =>
                                          updateShipmentField(order.id, "destinationAgencyId", suggestedAgency.api_name)
                                        }
                                      >
                                        Usar esta
                                      </Button>
                                    </div>
                                  )}
                                </div>

                                <div className="space-y-1.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <Label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">
                                      DETALLES DEL PAQUETE
                                    </Label>
                                    {cardPackageOrders[order.id] && (
                                      <SourcePill>De la ficha de Shalom</SourcePill>
                                    )}
                                  </div>
                                  <div className="grid grid-cols-2 gap-4 pt-1">
                                    <div className="space-y-1.5">
                                      <Label className="text-[9px] font-bold text-slate-400 dark:text-slate-500">
                                        TAMAÑO DEL PAQUETE
                                      </Label>
                                      <Select
                                        value={data.content}
                                        onValueChange={(val) =>
                                          updateShipmentField(
                                            order.id,
                                            "content",
                                            val,
                                          )
                                        }
                                      >
                                        <SelectTrigger className="h-9 bg-white dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100">
                                          <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent className="dark:bg-slate-800 dark:border-slate-700">
                                          {PACKAGE_TYPES.map((pkg) => (
                                            <SelectItem
                                              key={pkg.label}
                                              value={pkg.value}
                                              className="dark:focus:bg-slate-700"
                                            >
                                              {pkg.label}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    </div>
                                    <div className="space-y-1.5">
                                      <Label className="text-[9px] font-bold text-slate-400 dark:text-slate-500">
                                        BULTOS (CANT)
                                      </Label>
                                      <Input
                                        type="number"
                                        value={details.quantity}
                                        onChange={(e) =>
                                          updatePackageDetail(
                                            order.id,
                                            "quantity",
                                            Number(e.target.value),
                                          )
                                        }
                                        className="h-9 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100"
                                      />
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* Medidas + Modalidad */}
                              <div className="lg:col-span-3 bg-slate-50/50 dark:bg-slate-700/40 p-4 rounded-lg space-y-4">
                                {/* Modalidad de envío */}
                                <div className="space-y-1.5">
                                  <Label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">
                                    Modalidad de envío
                                  </Label>
                                  <div className="flex rounded-md overflow-hidden border border-slate-200 dark:border-slate-600 h-9 text-xs font-bold">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateShipmentField(order.id, "aereo", false)
                                      }
                                      className={cn(
                                        "flex-1 flex items-center justify-center gap-1 transition-colors",
                                        !data.aereo
                                          ? "bg-slate-700 dark:bg-slate-200 text-white dark:text-slate-900"
                                          : "bg-white dark:bg-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-600",
                                      )}
                                    >
                                      Terrestre
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateShipmentField(order.id, "aereo", true)
                                      }
                                      className={cn(
                                        "flex-1 flex items-center justify-center gap-1 transition-colors border-l border-slate-200 dark:border-slate-600",
                                        data.aereo
                                          ? "bg-sky-600 dark:bg-sky-500 text-white"
                                          : "bg-white dark:bg-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-600",
                                      )}
                                    >
                                      Aéreo
                                    </button>
                                  </div>
                                </div>

                                <div className="space-y-1.5">
                                  <Label className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">
                                    PESO (KG)
                                  </Label>
                                  <Input
                                    type="number"
                                    value={details.weight}
                                    onChange={(e) =>
                                      updatePackageDetail(
                                        order.id,
                                        "weight",
                                        Number(e.target.value),
                                      )
                                    }
                                    className="h-9 bg-white dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100"
                                  />
                                </div>
                                <div className="grid grid-cols-3 gap-2">
                                  <div className="space-y-1 text-center">
                                    <Label className="text-[8px] font-bold text-slate-400 dark:text-slate-500 uppercase">
                                      ALTO (CM)
                                    </Label>
                                    <Input
                                      type="number"
                                      value={details.height}
                                      onChange={(e) =>
                                        updatePackageDetail(
                                          order.id,
                                          "height",
                                          Number(e.target.value),
                                        )
                                      }
                                      className="h-8 text-center text-xs bg-white dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100"
                                    />
                                  </div>
                                  <div className="space-y-1 text-center">
                                    <Label className="text-[8px] font-bold text-slate-400 dark:text-slate-500 uppercase">
                                      ANCHO (CM)
                                    </Label>
                                    <Input
                                      type="number"
                                      value={details.width}
                                      onChange={(e) =>
                                        updatePackageDetail(
                                          order.id,
                                          "width",
                                          Number(e.target.value),
                                        )
                                      }
                                      className="h-8 text-center text-xs bg-white dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100"
                                    />
                                  </div>
                                  <div className="space-y-1 text-center">
                                    <Label className="text-[8px] font-bold text-slate-400 dark:text-slate-500 uppercase">
                                      LARGO (CM)
                                    </Label>
                                    <Input
                                      type="number"
                                      value={details.length}
                                      onChange={(e) =>
                                        updatePackageDetail(
                                          order.id,
                                          "length",
                                          Number(e.target.value),
                                        )
                                      }
                                      className="h-8 text-center text-xs bg-white dark:bg-slate-700 dark:border-slate-600 dark:text-slate-100"
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>

                  <div className="flex flex-col gap-4 mt-8 pt-6 border-t dark:border-slate-700">
                    {totalQuoted !== null && (
                      <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-400 rounded-lg p-4 flex justify-between items-center">
                        <span className="font-bold">
                          Total Cotizado: S/ {Number(totalQuoted).toFixed(2)}
                        </span>
                        <span className="text-xs font-medium uppercase tracking-widest">
                          {orders.length} pedidos
                        </span>
                      </div>
                    )}

                    {sending && (throttleWait || sendProgress) && (
                      <ShalomSendStatus wait={throttleWait} stopping={stopping} onStop={stopSending} />
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Button
                        variant="outline"
                        onClick={() => handleQuote()}
                        disabled={!allDestinationsSet || quoting || sending}
                        className="h-12 text-blue-600 border-blue-200 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400 dark:hover:bg-blue-950/30"
                      >
                        {quoting ? (
                          <>
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />{" "}
                            Cotizando...
                          </>
                        ) : (
                          "Cotizar Envío"
                        )}
                      </Button>
                      <Button
                        onClick={handleSendClick}
                        disabled={!allDestinationsSet || sending || quoting || pagadorBloqueado}
                        className="h-12 bg-blue-500 hover:bg-blue-600 dark:bg-blue-600 dark:hover:bg-blue-700 text-white font-bold"
                      >
                        {sending ? (
                          <>
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />{" "}
                            {sendProgress
                              ? `Enviando ${sendProgress.done} de ${sendProgress.total}...`
                              : "Enviando..."}
                          </>
                        ) : (
                          "Confirmar y enviar a Shalom"
                        )}
                      </Button>
                    </div>
                    {allDestinationsSet && pagadorBloqueado && (
                      <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                        Completa «¿Quién paga el flete?» para continuar.
                      </p>
                    )}
                    {guiasV23 && !allDestinationsSet && (
                      <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                        {orders.length === 0
                          ? "Marca al menos un pedido para continuar."
                          : "Completa los campos marcados FALTANTE para continuar."}
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>{" "}
          {/* fin scroll wrapper */}
        </div>{" "}
        {/* fin relative wrapper */}
      </DialogContent>
    </Dialog>
    {advanceDialog}
    {/* FEAT-40 F5: fuera de DialogContent y de las ramas de la pantalla (sin pedidos, éxito, configuración): un cambio de paso no lo desmonta. */}
    {labels.dialog}
    <ShalomShippingLabelsModal
      open={open && shalomLabelsOpen && companyId === auth?.company?.id && openedPrintOwner.current === printOwnerKey}
      onClose={() => setShalomLabelsOpen(false)}
      orders={shalomLabelOrders}
    />
    </>
  );
}
