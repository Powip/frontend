"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, FileText, Loader2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import { usePdfDownload } from "@/hooks/usePdfDownload";
import { ZONE_LABELS } from "@/constants/operationsDomain";
import {
  changeFailedAttempts,
  confirmAgencyReturned,
  createCharge,
  createPayment,
  getLiquidationDetail,
  getPaymentProofUrl,
  liquidationErrorMessage,
  logWhatsapp,
  markPickedUp,
  reviewBatchPayment,
  reviewPayment,
  setChargeType,
  setLiquidationStatus,
  setFleteCliente,
  undoFleteCliente,
  confirmarFleteShalom,
  fleteCobradoAlNegocio,
  setOrderCourierCost,
  startAgencyReturn,
  validateProof,
  voidCharge,
  type ChargeKind,
  type ChargeType,
  type CodSubtype,
  type CostCollection,
  type LiquidationDetail,
  type LiquidationEvent,
  type LiquidationOrder,
  type OrderBucket,
  type PaymentMethod,
} from "@/services/courierLiquidationsService";
import { courierWho } from "./CourierProCard";
import {
  agencyCarrier,
  agencyReminderMessage,
  agencyTone,
  amountText,
  orderBucketInfo,
  BUSINESS_METHODS,
  CHARGE_KIND_LABEL,
  CHARGE_TYPE_INFO,
  COD_SUBTYPE_LABEL,
  courierOwed,
  dateTimeLabel,
  dayLabel,
  guideChargeMessage,
  isOverpaid,
  isRejectedOrder,
  limaToday,
  METHOD_BADGE,
  methodsFor,
  negSoles,
  netDirection,
  operationLabel,
  orderPlace,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_INFO,
  payableAmount,
  paymentDirection,
  pickupKeyReady,
  signedSoles,
  soles,
  STATUS_INFO,
  toCents,
} from "./liquidationFormat";
import { guideStatementPdfSpec } from "./liquidationExports";
import { FleteClienteDialog, type FleteClienteConfig, type FleteClienteModo } from "./FleteClienteDialog";
import { NotePrompt, type NotePromptConfig } from "./NotePrompt";
import { OrderSummary } from "./OrderSummary";
import { ReassignModal } from "./ReassignModal";
import { useMensajesClave } from "@/components/guides-v23/EnviarClave";
import { payFreights } from "@/components/guides-v23/pickupKeys";
import { hasShippingColumns, ShippingCostsTable } from "./ShippingCostsTable";
import { WhatsAppMessageModal, type WhatsAppRecipient } from "./WhatsAppMessageModal";

// Estructura y estilos del modal «Gestión de Cobro» de liqui.html (700 px, cabecera y pie fijos).
type OrderTab = "todos" | "en_agencia" | "cobrados" | "rechazados" | "retorno" | "en_envio";
const ORDER_TABS: Array<{ key: OrderTab; label: string; buckets: OrderBucket[] | null }> = [
  { key: "todos", label: "Todos", buckets: null },
  { key: "en_agencia", label: "En agencia", buckets: ["en_agencia"] },
  { key: "cobrados", label: "Cobrados", buckets: ["entregado"] },
  { key: "rechazados", label: "Rechazados", buckets: ["fallido", "reasignado"] },
  { key: "retorno", label: "Retorno", buckets: ["retorno"] },
  { key: "en_envio", label: "En envío", buckets: ["en_envio", "pendiente"] },
];
const BAR_COLOR = { green: "bg-[#22c55e]", amber: "bg-[#f59e0b]", red: "bg-[#ef4444]" };
const BAR_TEXT = { green: "text-[#15803d] dark:text-emerald-400", amber: "text-[#d97706] dark:text-amber-400", red: "text-[#dc2626] dark:text-red-400" };
const EVENT_LABEL: Record<string, string> = {
  CHARGE_TYPE_CHANGED: "Cambió el tipo de cobro",
  FLETE_CLIENTE_CORREGIDO: "Flete corregido: lo paga el cliente en la agencia",
  FLETE_CLIENTE_DESHECHO: "Corrección deshecha: el flete vuelve a pagarlo el negocio",
  FLETE_CLIENTE_CONFIRMADO: "Confirmado en Shalom: pago en destino",
  FLETE_CLIENTE_COBRADO_AL_NEGOCIO: "Shalom le cobró el flete al negocio",
  STATUS_INCOBRABLE: "Declarada incobrable",
  STATUS_REABRIR: "Reabierta",
  STATUS_CONFIRMAR_COSTOS: "Costos confirmados",
  STATUS_DESCONFIRMAR_COSTOS: "Confirmación de costos quitada",
  PAYMENT_REGISTERED: "Pago registrado",
  PAYMENT_APROBADO: "Pago aprobado",
  PAYMENT_RECHAZADO: "Pago rechazado",
  PAYMENT_ANULADO: "Pago anulado",
  CHARGE_ADDED: "Cargo agregado",
  CHARGE_VOIDED: "Cargo anulado",
  AGENCY_PICKED_UP: "Recogido en agencia",
  AGENCY_RETURN_STARTED: "Retorno iniciado",
  AGENCY_RETURNED: "Devolución recibida",
  ORDER_REASSIGNED: "Pedido reasignado",
  WHATSAPP_COBRO_COURIER: "WhatsApp de cobro al courier",
  WHATSAPP_RECORDATORIO_AGENCIA: "WhatsApp de recordatorio de agencia",
  WHATSAPP_CLAVE_RECOJO: "Clave de recojo enviada",
  SHALOM_FREIGHT_PAID: "Flete de Shalom pagado",
  SHALOM_FREIGHT_UNPAID: "Flete de Shalom marcado como no pagado",
};
/** Caso Dealer: qué pedidos tocó la corrección del flete y por qué; vacío en los demás eventos. */
function eventDetail(e: LiquidationEvent): string {
  if (!e.eventType.startsWith("FLETE_CLIENTE_")) return "";
  const orders = Array.isArray(e.data?.orders) ? (e.data.orders as Array<{ orderNumber?: unknown }>) : [];
  const numbers = orders.map((o) => (typeof o.orderNumber === "string" ? o.orderNumber : "")).filter(Boolean).join(", ");
  const motivo = typeof e.data?.motivo === "string" ? e.data.motivo : "";
  const por = typeof e.data?.por === "string" ? e.data.por : "";
  return [numbers, motivo && `«${motivo}»`, por && `· por ${por}`].filter(Boolean).join(" ");
}
/** FEAT-43 T3 — el estado de la clave de Shalom lo decide ms-courier; Olva y las respuestas sin `clave` siguen con la regla de siempre. */
const hasKeyState = (o: LiquidationOrder) => !!o.clave && o.clave.estado !== "no_aplica";
const FREIGHT_BUCKETS: ReadonlySet<OrderBucket> = new Set(["pendiente", "en_envio", "en_agencia", "entregado"]);
export type LiquidationFocus = "agency" | "rejected" | "payment" | "flete";
/** Opción «Según la ficha» de «Cómo cobra su tarifa»: manda `costCollection: null`. */
const FROM_PROFILE = "FICHA";
const SECTION = "border-b border-border/60 px-5 py-2.5";
const FIELD_LABEL = "text-[10px] font-semibold uppercase tracking-[.04em] text-muted-foreground";
const FIELD = "h-[34px] rounded-[7px] text-xs";
const MINI_BTN = "inline-flex items-center gap-1 whitespace-nowrap rounded-[5px] border px-[9px] py-[3px] text-[10px] font-semibold disabled:opacity-50";

const ALERT_TONE = {
  warn: { box: "border-[#fde68a] bg-[#fffbeb] dark:border-amber-500/30 dark:bg-amber-500/10", title: "text-[#92400e] dark:text-amber-200", desc: "text-[#b45309] dark:text-amber-300" },
  teal: { box: "border-[#99f6e4] bg-[#f0fdf4] dark:border-teal-500/30 dark:bg-teal-500/10", title: "text-[#0f766e] dark:text-teal-200", desc: "text-[#0d9488] dark:text-teal-300" },
  blue: { box: "border-[#bfdbfe] bg-[#eff6ff] dark:border-blue-500/30 dark:bg-blue-500/10", title: "text-[#1e40af] dark:text-blue-200", desc: "text-[#3b82f6] dark:text-blue-300" },
  green: { box: "border-[#bbf7d0] bg-[#f0fdf4] dark:border-emerald-500/30 dark:bg-emerald-500/10", title: "text-[#15803d] dark:text-emerald-200", desc: "text-[#15803d] dark:text-emerald-300" },
};

function AlertStrip({ tone, icon, title, children, actions }: { tone: keyof typeof ALERT_TONE; icon: string; title: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  const t = ALERT_TONE[tone];
  return (
    <div className={`flex items-start gap-[9px] rounded-lg border px-[13px] py-2.5 ${t.box}`}>
      <span className="shrink-0 text-[17px]" aria-hidden>
        {icon}
      </span>
      <div className="flex-1">
        <p className={`mb-0.5 text-xs font-semibold ${t.title}`}>{title}</p>
        {children && <div className={`text-[11px] leading-snug ${t.desc}`}>{children}</div>}
        {actions && <div className="mt-1.5 flex flex-wrap gap-[5px]">{actions}</div>}
      </div>
    </div>
  );
}
const STRIP_BTN = "rounded-[5px] px-[11px] py-1 text-[11px] font-semibold text-white disabled:opacity-50";

function MiniKpi({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex-1 rounded-[7px] border border-border bg-card px-2 py-[7px] text-center">
      <div className={`text-[13px] font-bold tabular-nums ${tone ?? ""}`}>{value}</div>
      <div className="mt-px text-[9px] uppercase tracking-[.04em] text-muted-foreground/70">{label}</div>
    </div>
  );
}

export interface LiquidationModalProps {
  companyId: string;
  guideId: string | null;
  focus?: LiquidationFocus;
  onClose: () => void;
  onChanged: () => void;
  /** FEAT-39 T5: costo del courier, margen e historial por pedido (Finanzas o VIEW_SHIPPING_COSTS). */
  canSeeCosts?: boolean;
  /** FEAT-39 T5: editar el costo y los intentos fallidos (permiso de liquidaciones). */
  canEditCosts?: boolean;
}

/** FEAT-36 v3 — Gestión de cobro de una guía (spec §11.1, 13 bloques; diseño de liqui.html). */
export function LiquidationModal({ companyId, guideId, focus, onClose, onChanged, canSeeCosts = false, canEditCosts = false }: LiquidationModalProps) {
  const { auth } = useAuth();
  const { preparar, preparando } = useMensajesClave();
  const business = auth?.company?.name ?? "Tu negocio";
  const queryClient = useQueryClient();
  const downloadPdf = usePdfDownload();
  const key = ["courier-liquidations", companyId, "detail", guideId];
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getLiquidationDetail(companyId, guideId!, signal),
    enabled: !!guideId,
  });
  const detail = query.data;
  const g = detail?.liquidation;
  const canApprove = !!detail?.capabilities.canApprove;

  const [tab, setTab] = useState<OrderTab>("todos");
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [showEvents, setShowEvents] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<NotePromptConfig | null>(null);
  const [fleteCliente, setFleteClienteDialog] = useState<FleteClienteConfig | null>(null);
  const [reassigning, setReassigning] = useState<LiquidationOrder | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [wa, setWa] = useState<{ title: string; kind: "cobro_courier" | "recordatorio_agencia" | "clave_recojo"; recipients: WhatsAppRecipient[] } | null>(null);
  // Formulario de pago.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState("");
  const [syncedAmount, setSyncedAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const [reference, setReference] = useState("");
  const [paymentDate, setPaymentDate] = useState(limaToday());
  const [observations, setObservations] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLDivElement | null>(null);
  // «Registrar pago» abre la guía ya en el formulario. Al montarse, no en un efecto: el portal del diálogo monta después.
  const attachForm = useCallback(
    (el: HTMLDivElement | null) => {
      formRef.current = el;
      if (el && focus === "payment") el.scrollIntoView({ block: "start" });
    },
    [focus],
  );
  const ordersRef = useRef<HTMLDivElement>(null);
  // Cargo manual.
  const [chargeKind, setChargeKind] = useState<ChargeKind>("almacenaje");
  const [chargeAmount, setChargeAmount] = useState("");
  const [chargeConcept, setChargeConcept] = useState("");

  const methods = useMemo(() => (g ? methodsFor(g) : []), [g]);
  const payable = g ? payableAmount(g) : 0;
  const direction = g ? paymentDirection(g) : null;
  const autoAmount = payable ? amountText(payable) : "";

  // Al abrir otra guía: pestaña, formulario y foco.
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  if (g && loadedFor !== g.guideId) {
    setLoadedFor(g.guideId);
    setViewing(null);
    setTab(focus === "agency" ? "en_agencia" : focus === "rejected" ? "rechazados" : "todos");
    if (focus === "flete") requestAnimationFrame(() => ordersRef.current?.scrollIntoView({ block: "start" }));
    setAmount(autoAmount);
    setSyncedAmount(autoAmount);
    setMethod(methods[0] ?? "");
    setReference("");
    setObservations("");
    setFile(null);
    setPaymentDate(limaToday());
    setRequestId(crypto.randomUUID());
  }
  // El monto acompaña al saldo (cargo nuevo, otro tipo de cobro, otro pago) salvo que lo hayan editado a mano.
  if (g && loadedFor === g.guideId && syncedAmount !== autoAmount) {
    setSyncedAmount(autoAmount);
    if (amount === syncedAmount) setAmount(autoAmount);
  }
  // Si cambia la dirección del pago (otro tipo de cobro), el método elegido deja de valer.
  useEffect(() => {
    if (method && !methods.includes(method)) setMethod(methods[0] ?? "");
  }, [methods, method]);

  const apply = (next: LiquidationDetail) => {
    queryClient.setQueryData(key, next);
    onChanged();
  };
  const run = async (label: string, action: () => Promise<LiquidationDetail | void>, success?: string) => {
    setBusy(label);
    try {
      const next = await action();
      if (next) apply(next);
      if (success) toast.success(success);
    } catch (error) {
      toast.error(liquidationErrorMessage(error, "No se pudo completar la acción."));
      throw error;
    } finally {
      setBusy(null);
    }
  };
  const quiet = (label: string, action: () => Promise<LiquidationDetail | void>, success?: string) => run(label, action, success).catch(() => undefined);
  /** Pago conjunto neto: se revisa completo (todas sus guías o ninguna) y se vuelve a leer esta guía y las demás abiertas. */
  const reviewLot = (batchId: string, body: { action: "approve" | "reject" | "void"; notes?: string }) => async () => {
    await reviewBatchPayment(companyId, batchId, body);
    await queryClient.invalidateQueries({ queryKey: ["courier-liquidations", companyId, "detail"] });
    return getLiquidationDetail(companyId, guideId!);
  };

  const orders = useMemo(() => detail?.orders ?? [], [detail]);
  const tabOrders = useMemo(() => {
    const buckets = ORDER_TABS.find((t) => t.key === tab)?.buckets;
    return buckets ? orders.filter((o) => buckets.includes(o.bucket)) : orders;
  }, [orders, tab]);
  const agencyOrders = orders.filter((o) => o.bucket === "en_agencia");
  const v23 = g?.fletesListos !== undefined;
  const stateKeys = orders.filter((o) => hasKeyState(o) && o.clave!.estado !== "falta_registrar");
  const legacyKeys = orders.filter((o) => !hasKeyState(o) && o.shippingKey && (o.bucket === "en_agencia" || o.bucket === "en_envio"));
  const withKey = [...stateKeys, ...legacyKeys];
  const readyKeys = stateKeys.filter((o) => o.clave!.estado === "lista");
  // La clave solo viaja al dueño de la cuenta: los demás envían el link donde el cliente la ve.
  const keyOrders = [...readyKeys, ...(g ? legacyKeys.filter((o) => pickupKeyReady(o, g)) : [])];
  const readyCount = keyOrders.length;
  const keyBlocked = stateKeys.filter((o) => !o.clave!.enviar);
  const keyUnpaid = legacyKeys.filter((o) => g && !pickupKeyReady(o, g)).length;
  // Fletes de Shalom que se pagan al validar el saldo y siguen sin pagar.
  const pendingFreights = orders.filter((o) => o.flete?.momento === "saldo" && !o.flete.pagado && FREIGHT_BUCKETS.has(o.bucket));
  const readyFreights = g?.fletesListos?.orderIds ?? [];
  // Caso Dealer: registrados en Shalom con «paga el negocio» cuyo cliente pagó el flete en la agencia (ms-courier decide cuáles).
  const fleteCorregibles = orders.filter((o) => o.fleteClienteCorregible);
  // Caso Dealer: «paga el cliente» que falta confirmar en la página de Shalom; su flete sigue descontándose.
  const fleteSinConfirmar = orders.filter((o) => o.fleteSinConfirmar);
  const fleteConfirmables = fleteSinConfirmar.filter((o) => o.fleteConfirmable);

  if (!guideId) return null;
  const close = () => {
    setLoadedFor(null);
    onClose();
  };
  const toForm = () => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  const showAgency = () => {
    setTab("en_agencia");
    ordersRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const changeType = (chargeType: ChargeType, codSubtype?: CodSubtype, collectDifference?: boolean | null) =>
    quiet(
      "type",
      () =>
        setChargeType(companyId, guideId, {
          chargeType,
          // En B y C ms-courier devuelve «nada»: al volver a A no se hereda, o el COD desaparecería.
          ...(chargeType === "A" ? { codSubtype: codSubtype ?? (g?.chargeType === "A" ? g.codSubtype : "todo") } : {}),
          ...(chargeType === "A" && collectDifference !== undefined ? { collectDifference } : {}),
        }),
      "Tipo de cobro actualizado",
    );

  // FEAT-39 T5 R2: cómo cobra su tarifa (solo tipo A; null = la de la ficha). No cambia el saldo; va con el tipo y el subtipo actuales.
  const changeCostCollection = (costCollection: CostCollection | null) =>
    quiet(
      "type",
      () => setChargeType(companyId, guideId, { chargeType: "A", codSubtype: g?.codSubtype ?? "todo", costCollection }),
      "Cobro de la tarifa actualizado",
    );
  // FEAT-39 T5 R5: costo de la entrega (o la ida) de un pedido; null borra lo escrito a mano. El aviso dice lo que devolvió
  // ms-courier: vaciar un costo que no era manual no cambia nada.
  const saveCourierCost = async (o: LiquidationOrder, cost: number | null) => {
    await run(`cost:${o.orderId}`, async () => {
      const next = await setOrderCourierCost(companyId, guideId, o.orderId, cost);
      const after = next.orders?.find((x) => x.orderId === o.orderId);
      const before = o.deliveryCost ?? null;
      const value = after ? (after.deliveryCost ?? null) : before;
      const same = value === null ? before === null : before !== null && toCents(value) === toCents(before);
      toast.success(
        same && after?.courierCost === o.courierCost
          ? `${o.orderNumber}: sin cambios`
          : `${o.orderNumber}: ${isRejectedOrder(o) ? "ida" : "entrega"} ${value === null ? "sin tarifa" : soles(value)}${after?.courierCost != null ? ` · total ${soles(after.courierCost)}` : ""}`,
      );
      return next;
    });
  };
  // FEAT-39 T5 R4: «+1 intento» / «−1».
  const changeAttempts = (o: LiquidationOrder, delta: 1 | -1) =>
    void quiet(
      `attempt:${o.orderId}`,
      () => changeFailedAttempts(companyId, guideId, o.orderId, delta),
      delta === 1 ? `${o.orderNumber}: intento fallido sumado` : `${o.orderNumber}: intento fallido quitado`,
    );

  // Caso Dealer: «El cliente pagó el flete», uno o varios, y deshacerlo. Los que ms-courier omite se avisan con su motivo.
  const askFleteCliente = (list: LiquidationOrder[], modo: FleteClienteModo = "corregir") =>
    setFleteClienteDialog({
      orders: list,
      modo,
      onConfirm: (orderIds, motivo, confirmado) =>
        run("flete-cliente", async () => {
          let next =
            modo === "confirmar"
              ? await confirmarFleteShalom(companyId, guideId, orderIds)
              : modo === "cobrado"
                ? await fleteCobradoAlNegocio(companyId, guideId, orderIds, motivo || undefined)
                : await (modo === "deshacer" ? undoFleteCliente : setFleteCliente)(companyId, guideId, orderIds, motivo);
          const omitidos = [...(next.fleteCliente?.omitidos ?? [])];
          // Corrigiendo con «Ya lo dejé como pago en destino»: se confirma en el mismo momento lo que sí cambió.
          let confirmados = 0;
          if (modo === "corregir" && confirmado) {
            const cambiados = orderIds.filter((id) => !omitidos.some((om) => om.id === id));
            if (cambiados.length) {
              next = await confirmarFleteShalom(companyId, guideId, cambiados);
              const noConfirmados = next.fleteCliente?.omitidos ?? [];
              confirmados = cambiados.length - noConfirmados.length;
              omitidos.push(...noConfirmados);
            }
          }
          const n = modo === "corregir" && confirmado ? confirmados : orderIds.length - omitidos.length;
          const one = n === 1 && orderIds.length === 1;
          const plural = (x: number, uno: string, varios: string) => `${x} ${x === 1 ? uno : varios}`;
          if (n > 0)
            toast.success(
              modo === "deshacer"
                ? one
                  ? "Listo: el flete vuelve a descontarse"
                  : plural(n, "corrección deshecha", "correcciones deshechas")
                : modo === "confirmar" || (modo === "corregir" && confirmado)
                  ? one
                    ? "Listo: confirmado en Shalom, el flete ya no se descuenta"
                    : plural(n, "pedido confirmado en Shalom", "pedidos confirmados en Shalom")
                  : modo === "cobrado"
                    ? one
                      ? "Listo: el flete vuelve a pagarlo el negocio"
                      : plural(n, "pedido vuelve a paga el negocio", "pedidos vuelven a paga el negocio")
                    : one
                      ? "Listo: falta confirmar en Shalom"
                      : `${plural(n, "pedido corregido", "pedidos corregidos")}: falta confirmar en Shalom`,
            );
          for (const om of omitidos) toast.warning(`${om.orderNumber ?? "Pedido"}: ${om.motivo}`);
          return next;
        }),
    });

  // FEAT-43 T3: «Ya pagué» de los fletes de Shalom con el saldo validado.
  const payFreight = async (orderIds: string[]) => {
    setBusy("freight");
    if (await payFreights(companyId, orderIds)) {
      await queryClient.invalidateQueries({ queryKey: key });
      onChanged();
    }
    setBusy(null);
  };

  const submitPayment = async (aunSinConfirmar = false) => {
    if (!g || !method) return;
    const value = amount.trim();
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(value) || Number(value) <= 0) {
      toast.error("Ingresa un monto válido (hasta 2 decimales).");
      return;
    }
    if (Number(value) > payable + 0.001) {
      toast.error(`El monto supera el saldo pendiente (${soles(payable)}).`);
      return;
    }
    if (file) {
      try {
        validateProof(file);
      } catch (error) {
        toast.error((error as Error).message);
        return;
      }
    }
    // Caso Dealer: antes de liquidar, avisar que hay fletes «paga el cliente» sin confirmar en Shalom (se cobran al negocio).
    const sinConfirmar = g.fleteSinConfirmar ?? 0;
    if (sinConfirmar > 0 && !aunSinConfirmar) {
      setPrompt({
        title: "Falta confirmar en Shalom",
        description: `${sinConfirmar === 1 ? "1 pedido figura" : `${sinConfirmar} pedidos figuran`} «paga el cliente», pero falta confirmar que en la página de Shalom quedó así. Por eso su flete se cuenta como costo del negocio. ¿Registrar el pago igual?`,
        confirmLabel: "Registrar igual",
        minLength: 0,
        sinNota: true,
        onConfirm: () => submitPayment(true),
      });
      return;
    }
    await quiet(
      "payment",
      async () => {
        const next = await createPayment(
          companyId,
          guideId,
          { requestId, amount: value, method, reference: reference.trim() || undefined, paymentDate, observations: observations.trim() || undefined },
          file,
        );
        const nextG = next.liquidation;
        setRequestId(crypto.randomUUID());
        setReference("");
        setObservations("");
        setFile(null);
        if (fileRef.current) fileRef.current.value = "";
        const left = payableAmount(nextG);
        setAmount(left ? amountText(left) : "");
        setSyncedAmount(left ? amountText(left) : "");
        return next;
      },
      canApprove ? "Pago registrado y aprobado" : "Pago registrado: queda por aprobar por Finanzas",
    );
  };

  const openProof = async (paymentId: string) => {
    try {
      const { url } = await getPaymentProofUrl(companyId, paymentId);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (error) {
      toast.error(liquidationErrorMessage(error, "No se pudo abrir el comprobante."));
    }
  };

  const addCharge = () => {
    const value = chargeAmount.trim();
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(value) || Number(value) <= 0) {
      toast.error("Ingresa un monto válido para el cargo.");
      return;
    }
    if (chargeConcept.trim().length < 3) {
      toast.error("Describe el cargo (mínimo 3 caracteres).");
      return;
    }
    void quiet(
      "charge",
      async () => {
        const next = await createCharge(companyId, guideId, { kind: chargeKind, amount: value, concept: chargeConcept.trim() });
        setChargeAmount("");
        setChargeConcept("");
        return next;
      },
      chargeKind === "descuento" ? "Descuento agregado" : "Cargo agregado",
    );
  };

  const sendWa = (kind: "cobro_courier" | "recordatorio_agencia" | "clave_recojo", title: string, recipients: WhatsAppRecipient[]) =>
    setWa({ kind, title, recipients });
  const logWa = (keys: string[]) => {
    if (!wa) return;
    const orderIds = wa.kind === "cobro_courier" ? [] : keys;
    logWhatsapp(companyId, { kind: wa.kind, guideId, orderIds, courierKey: g?.courierKey })
      .then(() => queryClient.invalidateQueries({ queryKey: key }))
      .catch((error) => {
        // Con la versión 2.3 ms-courier rechaza una clave que dejó de estar lista: hay que decirlo.
        if (v23) toast.error(liquidationErrorMessage(error, "No se pudo registrar el envío."));
      });
  };
  const reminderRecipients = (list: LiquidationOrder[]): WhatsAppRecipient[] =>
    list.map((o) => ({ key: o.orderId, label: `${o.orderNumber} · ${o.customerName ?? "Cliente"}`, phone: o.customerPhone, message: agencyReminderMessage(o, business) }));
  const sendKeys = async (list: LiquidationOrder[]) => {
    const recipients = await preparar(list);
    if (recipients.length) sendWa("clave_recojo", "Clave de recojo", recipients);
  };
  const exportPdf = () =>
    detail && downloadPdf(guideStatementPdfSpec(detail)).catch(() => toast.error("No se pudo generar el PDF"));

  const zones = g?.zones.map((z) => ZONE_LABELS[z] ?? (z === "SIN_ZONA" ? "Sin zona" : z)).join(", ");
  const closedStatus = g && (g.status === "liquidado" || g.status === "incobrable");
  const isA = g?.chargeType === "A";
  const overpaid = !!g && isOverpaid(g) && g.status !== "incobrable";
  const net = g ? netDirection(g) : null;
  // Con pagos vivos el tipo no se cambia: quedarían registrados en una dirección que la guía ya no usa (ms-courier da 409).
  const livePayments = !!detail?.payments.some((p) => p.status === "APROBADO" || p.status === "PENDIENTE");
  const owesFreight = !!g && net === "negocio" && direction === "negocio" && g.status !== "liquidado" && g.status !== "incobrable" && g.saldo < 0;
  const agencyWho = agencyOrders.length ? agencyCarrier(agencyOrders[0]) : "";
  const keyWho = withKey.length ? agencyCarrier(withKey[0]) : "";
  const delivered = g ? g.counts.entregado : 0;
  const businessMethods = methods.filter((m) => BUSINESS_METHODS.includes(m) && m !== "efectivo_oficina");
  const cashMethods = methods.filter((m) => m === "efectivo_oficina");
  const courierMethods = methods.filter((m) => !BUSINESS_METHODS.includes(m));

  return (
    <>
      <Dialog open={!!guideId} onOpenChange={(value) => !value && close()}>
        <DialogContent showCloseButton={false} className="flex max-h-[94vh] flex-col gap-0 overflow-hidden rounded-[14px] p-0 text-[13px] sm:max-w-[700px]">
          {/* 1. Header */}
          <div className="flex items-start justify-between gap-3 border-b border-border/60 bg-background px-5 pb-2.5 pt-[13px]">
            <div className="flex min-w-0 items-start gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#fff7ed] text-base dark:bg-orange-500/15" aria-hidden>
                💰
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-sm font-bold">Gestión de Cobro — {g?.guideNumber ?? "…"}</DialogTitle>
                <DialogDescription className="mt-px text-[11px] text-muted-foreground">
                  {g
                    ? `${g.courierName} · ${zones || "Sin zona"} · ${g.counts.total} pedido${g.counts.total === 1 ? "" : "s"} · ${dayLabel(g.dispatchDate)}`
                    : "Cargando liquidación…"}
                </DialogDescription>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-[7px]">
              {g && (
                <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_INFO[g.status].pill}`}>
                  {STATUS_INFO[g.status].label}
                  {g.sending && " ⚡"}
                </span>
              )}
              <button
                type="button"
                disabled={!detail}
                onClick={exportPdf}
                className="hidden items-center gap-1 rounded-[7px] border border-border bg-muted/50 px-2.5 py-[5px] text-[11px] text-foreground/80 hover:text-foreground disabled:opacity-50 sm:inline-flex"
              >
                <FileText className="h-3 w-3" /> PDF
              </button>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={close}
                className="flex h-[26px] w-[26px] items-center justify-center rounded-full border border-border bg-card text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* relative: si no, el input oculto del comprobante se posiciona contra el diálogo y lo deja desplazado. */}
          <div className="relative min-h-0 flex-1 overflow-y-auto">
            {query.isLoading && (
              <p className="flex items-center gap-2 px-5 py-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Cargando liquidación…
              </p>
            )}
            {query.isError && (
              <div className="m-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                {liquidationErrorMessage(query.error, "No se pudo cargar la liquidación.")}{" "}
                <Button size="sm" variant="outline" onClick={() => query.refetch()}>
                  Reintentar
                </Button>
              </div>
            )}
            {g && detail && (
              <>
                {/* 2–5. Avisos */}
                <div className="space-y-1.5 px-5 pt-2.5">
                  {(!detail.liquidation.courierRegistered || !detail.liquidation.hasRates) && (
                    <p className="rounded-lg border border-dashed px-3 py-2 text-[11px] text-muted-foreground">
                      {!detail.liquidation.courierRegistered ? (
                        <>
                          El courier de esta guía no está registrado en Couriers & Tarifas: no hay tarifas para calcular costos.{" "}
                          <a className="font-medium text-primary underline-offset-2 hover:underline" href="/operaciones/guias?tab=config">
                            Ir a Couriers & Tarifas
                          </a>
                        </>
                      ) : (
                        <>
                          Este courier no tiene tarifa: los costos de entrega solo salen del costo de envío de cada pedido.{" "}
                          <a
                            className="font-medium text-primary underline-offset-2 hover:underline"
                            href={`/operaciones/guias?tab=config${g.courierId ? `&courier=${encodeURIComponent(g.courierId)}` : ""}`}
                          >
                            Cargar la tarifa de {courierWho(g.courierName)}
                          </a>
                        </>
                      )}
                    </p>
                  )}
                  {g.status === "incobrable" && (
                    <p className="rounded-lg border border-zinc-300 bg-zinc-100 px-[13px] py-2.5 text-xs dark:bg-zinc-500/10">
                      Guía declarada <strong>incobrable</strong>
                      {g.manualStatusNotes ? `: ${g.manualStatusNotes}` : ""}.
                    </p>
                  )}
                  {g.counts.en_envio > 0 && (
                    <AlertStrip tone="warn" icon="⚡" title={`${g.counts.en_envio} pedido${g.counts.en_envio === 1 ? "" : "s"} aún en estado EN ENVÍO`}>
                      Actualiza el estado desde <strong>Operaciones → Pedidos</strong> antes de liquidar. Puedes registrar un pago parcial por los ya entregados.
                    </AlertStrip>
                  )}
                  {(owesFreight || readyFreights.length > 0) && (
                    <AlertStrip
                      tone="teal"
                      icon="💸"
                      title="El negocio le debe pagar el flete al courier"
                      actions={
                        pendingFreights.length > 0 ? (
                          <button
                            type="button"
                            className={`${STRIP_BTN} bg-[#0f766e] disabled:opacity-50`}
                            disabled={!readyFreights.length || busy === "freight"}
                            onClick={() => void payFreight(readyFreights)}
                          >
                            Ya pagué ({readyFreights.length})
                          </button>
                        ) : (
                          <button type="button" className={`${STRIP_BTN} bg-[#0f766e]`} onClick={toForm}>
                            Registrar pago de flete
                          </button>
                        )
                      }
                    >
                      <p className="my-[3px] text-base font-extrabold text-[#0369a1] dark:text-sky-300">{soles(owesFreight ? Math.abs(g.saldo) : (g.fletesListos?.monto ?? 0))}</p>
                      {pendingFreights.length > 0 ? (
                        <>
                          {pendingFreights.length} envío{pendingFreights.length === 1 ? "" : "s"} · {g.courierName} · {readyFreights.length} con saldo validado, listo
                          {readyFreights.length === 1 ? "" : "s"} para pagar
                        </>
                      ) : (
                        <>
                          {delivered} entrega{delivered === 1 ? "" : "s"} exitosa{delivered === 1 ? "" : "s"} · {g.courierName}
                          {zones ? ` · ${zones}` : ""}
                        </>
                      )}
                    </AlertStrip>
                  )}
                  {overpaid && (
                    <AlertStrip
                      tone="warn"
                      icon="⚖️"
                      title={net === "courier" ? `El courier rindió ${soles(Math.abs(g.saldo))} de más` : `Se le pagó al courier ${soles(Math.abs(g.saldo))} de más`}
                    >
                      Pasa cuando el neto cambia después de un pago (cargo, tarifa o adelanto). Registra la devolución abajo o anula el pago y cárgalo por el monto correcto.
                    </AlertStrip>
                  )}
                  {agencyOrders.length > 0 && isA && (
                    <AlertStrip
                      tone="blue"
                      icon="🏪"
                      title={
                        <>
                          {agencyOrders.length} pedido{agencyOrders.length === 1 ? "" : "s"} en agencia {agencyWho} esperando recojo
                          {g.agencyExpiringSoon > 0 && <span className="text-[#dc2626]"> · {g.agencyExpiringSoon} por vencer</span>}
                        </>
                      }
                      actions={
                        <>
                          <button type="button" className={`${STRIP_BTN} bg-[#1d4ed8]`} onClick={showAgency}>
                            Ver en agencia
                          </button>
                          <button
                            type="button"
                            className="rounded-[5px] border border-current bg-card px-[11px] py-1 text-[11px] font-semibold text-[#1d4ed8] dark:text-blue-300"
                            onClick={() => sendWa("recordatorio_agencia", "Recordatorio de agencia", reminderRecipients(agencyOrders))}
                          >
                            Enviar WA recordatorio
                          </button>
                        </>
                      }
                    >
                      Hasta 30 días para recoger. Si no recogen: {agencyWho} cobra retorno (tarifa variable por ciudad).
                    </AlertStrip>
                  )}
                  {withKey.length > 0 && (
                    <AlertStrip
                      tone="green"
                      icon="🔑"
                      title={`Clave de recojo ${keyWho}`}
                      actions={
                        keyOrders.length > 0 && (
                          <button type="button" className={`${STRIP_BTN} bg-[#15803d]`} disabled={preparando} onClick={() => void sendKeys(keyOrders)}>
                            {keyOrders.length === 1 ? "Enviar clave al cliente" : `Enviar clave a los ${keyOrders.length} clientes`}
                          </button>
                        )
                      }
                    >
                      {readyCount > 0 &&
                        `${readyCount === 1 ? "El cliente pagó al negocio. Envíale" : `${readyCount} clientes pagaron al negocio. Envíales`} la clave de recojo. Sin esta clave, ${keyWho} no entrega el paquete. `}
                      {keyUnpaid > 0 &&
                        `${keyUnpaid === 1 ? "1 pedido con clave todavía tiene" : `${keyUnpaid} pedidos con clave todavía tienen`} saldo por pagar: su clave se envía cuando el cliente pague.`}
                      {keyBlocked.length > 0 &&
                        `${keyBlocked.length} todavía no: ${[...new Set(keyBlocked.map((o) => o.clave!.label.toLowerCase()))].join(", ")}. `}
                      {readyKeys.some((o) => !o.shippingKey) && "El cliente la ve en su link de rastreo. "}
                      {!readyCount && !keyBlocked.length && !keyUnpaid && "Las claves de esta guía ya se enviaron."}
                    </AlertStrip>
                  )}
                </div>

                {/* 6. Tipo de cobro */}
                <div className="mt-2 border-y border-border/60 bg-muted/30 px-5 py-[11px]">
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[.05em] text-muted-foreground">
                    Tipo de cobro de esta guía{" "}
                    {g.chargeTypeSource === "default" && (
                      <span className="font-normal normal-case">{g.chargeTypeFromProfile ? "(por defecto, de la ficha del courier)" : "(por defecto de la guía)"}</span>
                    )}
                  </p>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    {(["A", "B", "C"] as ChargeType[]).map((t) => {
                      const info = CHARGE_TYPE_INFO[t];
                      const active = g.chargeType === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          aria-pressed={active}
                          disabled={busy === "type" || g.status === "incobrable" || (livePayments && !active)}
                          onClick={() => !active && changeType(t)}
                          className={`rounded-lg border-[1.5px] px-2.5 py-[9px] text-left transition-colors disabled:opacity-60 ${
                            active ? info.selected : "border-border bg-card hover:border-muted-foreground/40"
                          }`}
                        >
                          <div className="mb-0.5 text-sm" aria-hidden>
                            {info.icon}
                          </div>
                          <div className="text-[11px] font-semibold">{info.label}</div>
                          <div className="mt-px text-[10px] leading-snug text-muted-foreground">{info.description}</div>
                        </button>
                      );
                    })}
                  </div>
                  {livePayments && <p className="mt-1.5 text-[10px] text-muted-foreground">Para cambiar el tipo, primero anula o rechaza los pagos registrados.</p>}
                </div>
                {/* 7. Subtipo (A) */}
                {isA && (
                  <div className="border-b border-border/60 bg-[#fffbeb] px-5 py-[9px] dark:bg-amber-500/10">
                    <p className="mb-[5px] text-[10px] font-semibold uppercase tracking-[.05em] text-[#92400e] dark:text-amber-300">¿Qué cobra {courierWho(g.courierName)} al cliente?</p>
                    <div className="flex flex-wrap items-center gap-[5px]">
                      {(["todo", "envio", "nada"] as CodSubtype[]).map((s) => (
                        <button
                          key={s}
                          type="button"
                          aria-pressed={g.codSubtype === s}
                          disabled={busy === "type"}
                          onClick={() => g.codSubtype !== s && changeType("A", s)}
                          className={`rounded-full border-[1.5px] px-[11px] py-1 text-[11px] font-medium disabled:opacity-60 ${
                            g.codSubtype === s
                              ? "border-[#f59e0b] bg-[#f59e0b] text-white"
                              : "border-[#fde68a] bg-card text-[#92400e] dark:border-amber-500/30 dark:text-amber-300"
                          }`}
                        >
                          {COD_SUBTYPE_LABEL[s]}
                        </button>
                      ))}
                      <label className="ml-auto flex items-center gap-2 text-[11px] text-[#92400e] dark:text-amber-300">
                        <Switch
                          checked={g.collectDifference}
                          disabled={busy === "type"}
                          onCheckedChange={(checked) => changeType("A", g.codSubtype, checked)}
                          aria-label="Cobra solo la diferencia"
                        />
                        Cobra solo la diferencia (descontando adelantos)
                      </label>
                    </div>
                    {g.costCollection !== undefined && (
                      <div className="mt-[7px] flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-[.05em] text-[#92400e] dark:text-amber-300">Cómo cobra su tarifa</span>
                        <Select
                          value={g.costCollectionFromProfile ? FROM_PROFILE : (g.costCollection ?? undefined)}
                          disabled={busy === "type" || g.status === "incobrable"}
                          onValueChange={(v) => {
                            const current = g.costCollectionFromProfile ? FROM_PROFILE : g.costCollection;
                            if (v !== current) changeCostCollection(v === FROM_PROFILE ? null : (v as CostCollection));
                          }}
                        >
                          <SelectTrigger className="h-7 w-[210px] rounded-[7px] bg-card text-[11px]" aria-label="Cómo cobra su tarifa">
                            <SelectValue placeholder="Según la ficha" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={FROM_PROFILE}>Según la ficha</SelectItem>
                            <SelectItem value="DESCUENTA">Descuenta de la cobranza</SelectItem>
                            <SelectItem value="APARTE">La cobra aparte</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>
                )}

                {/* 8. KPIs */}
                <div className="border-b border-border/60 bg-muted/30 px-5 py-[11px]">
                  <div className="flex flex-wrap gap-[7px]">
                    <MiniKpi label="COD bruto" value={isA ? soles(g.codBruto) : "—"} />
                    <MiniKpi label="Adelantos" value={isA && g.adelantos ? soles(g.adelantos) : "—"} tone="text-[#15803d] dark:text-emerald-400" />
                    <MiniKpi label="COD neto courier" value={isA ? soles(g.codNeto) : "—"} tone="text-[#d97706] dark:text-amber-400" />
                    <MiniKpi label="Costos courier" value={soles(g.costs.total)} tone="text-[#dc2626] dark:text-red-400" />
                    <MiniKpi
                      label={overpaid ? (net === "courier" ? "A favor del courier" : "A favor del negocio") : net === "negocio" ? "Flete a pagar" : "Neto a cobrar"}
                      value={g.chargeType === "C" ? "—" : soles(Math.abs(g.saldo))}
                      tone={net === "negocio" && g.status !== "liquidado" ? "text-[#0369a1] dark:text-sky-300" : "text-[#15803d] dark:text-emerald-400"}
                    />
                  </div>
                  {g.chargeType === "B" && v23 && (
                    <p className="mt-1.5 rounded-[7px] border border-[#bbf7d0] bg-[#f0fdf4] px-2.5 py-1.5 text-[11px] text-[#15803d] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                      El cliente paga al negocio. Al courier solo se le paga el flete: <strong>{soles(Math.max(0, -g.saldo))}</strong>
                    </p>
                  )}
                  {(g.envioCobradoClientes !== undefined || g.clientesDeben != null || (canSeeCosts && g.margenEnvio !== undefined)) && (
                    <div className="mt-[7px] flex flex-wrap gap-[7px]">
                      {g.envioCobradoClientes !== undefined && (
                        <MiniKpi label="Envío cobrado a clientes" value={soles(g.envioCobradoClientes)} tone="text-[#0369a1] dark:text-sky-300" />
                      )}
                      {g.clientesDeben != null && <MiniKpi label="Clientes te deben" value={soles(g.clientesDeben)} tone="text-[#a8480c] dark:text-amber-400" />}
                      {canSeeCosts && g.margenEnvio !== undefined && (
                        <MiniKpi
                          label="Margen envío"
                          value={g.margenEnvio === null ? "—" : signedSoles(g.margenEnvio)}
                          tone={
                            g.margenEnvio === null
                              ? "text-muted-foreground"
                              : g.margenEnvio < 0
                                ? "text-[#dc2626] dark:text-red-400"
                                : "text-[#15803d] dark:text-emerald-400"
                          }
                        />
                      )}
                    </div>
                  )}
                  {isA && g.costCollection === "APARTE" && (g.codARendir != null || g.fletePorPagar != null) && (
                    <p className="mt-1.5 rounded-[7px] border border-[#bae6fd] bg-[#f0f9ff] px-2.5 py-1.5 text-[11px] text-[#0369a1] dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
                      {courierWho(g.courierName, "El courier")} cobra su tarifa aparte:{" "}
                      {g.codARendir != null && <strong>Rinde todo el COD: {soles(g.codARendir)}</strong>}
                      {g.codARendir != null && g.fletePorPagar != null && " · "}
                      {g.fletePorPagar != null && <strong>Flete por pagar: {soles(g.fletePorPagar)}</strong>}
                      <span className="text-[10px] opacity-80"> (el saldo neto es el mismo)</span>
                    </p>
                  )}
                  {/* T5 I1: en C el negocio pagó el envío al registrar; no es una deuda. */}
                  {g.chargeType === "C" && (
                    <p className="mt-1.5 rounded-[7px] border border-[#ddd6fe] bg-[#f5f3ff] px-2.5 py-1.5 text-[11px] text-[#6d28d9] dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200">
                      <strong>Flete (pagado al registrar): {soles(g.fletePorPagar ?? g.costs.total)}</strong>
                      <span className="text-[10px] opacity-80"> (no queda deuda con el courier)</span>
                    </p>
                  )}
                  {isA && g.costCollection === "DESCUENTA" && g.codARendir != null && (
                    <p className="mt-1.5 rounded-[7px] border border-[#bbf7d0] bg-[#f0fdf4] px-2.5 py-1.5 text-[11px] text-[#15803d] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                      {courierWho(g.courierName, "El courier")} descuenta su tarifa de la cobranza: <strong>Neto a cobrar: {signedSoles(g.codARendir)}</strong>
                      <span className="text-[10px] opacity-80"> (COD − costos)</span>
                    </p>
                  )}
                  <p className="mt-1.5 text-[10px] text-muted-foreground">
                    Neto {signedSoles(g.neto)} · Cobrado {signedSoles(g.cobrado)}
                    {g.pendingPayments !== 0 && ` · Por aprobar ${signedSoles(g.pendingPayments)}`}
                    {g.dueDate && ` · Vence ${dayLabel(g.dueDate)} (plazo ${detail.liquidation.paymentTermDays} d)`}
                    {g.overdueDays > 0 && <span className="font-semibold text-[#dc2626]"> · {g.overdueDays} d vencida</span>}
                  </p>
                </div>

                {/* 9. Pedidos */}
                <div ref={ordersRef} className={`${SECTION} scroll-mt-2`}>
                  <div className="mb-[7px] flex flex-wrap items-center justify-between gap-[5px]">
                    <span className="text-[11px] font-semibold">Pedidos de la guía</span>
                    <div className="flex flex-wrap gap-[3px]">
                      {ORDER_TABS.map((t) => {
                        const count = t.buckets ? orders.filter((o) => t.buckets!.includes(o.bucket)).length : orders.length;
                        return (
                          <button
                            key={t.key}
                            type="button"
                            className={`rounded-full border px-[9px] py-[3px] text-[10px] ${
                              tab === t.key ? "border-[#027778] bg-[#027778] text-white" : "border-border bg-card text-muted-foreground hover:text-foreground"
                            }`}
                            onClick={() => setTab(t.key)}
                          >
                            {t.label} <span className="opacity-70">{count}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {fleteSinConfirmar.length > 0 && (
                    <div
                      role="status"
                      className="mb-[7px] flex flex-wrap items-center justify-between gap-1.5 rounded-[7px] border border-[#fde68a] bg-[#fffbeb] px-2.5 py-1.5 text-[11px] text-[#92400e] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
                    >
                      <span>
                        <strong>Falta confirmar en Shalom:</strong>{" "}
                        {fleteSinConfirmar.length === 1 ? "1 pedido figura" : `${fleteSinConfirmar.length} pedidos figuran`} «paga el cliente».
                        Mientras no lo confirmes, su flete se sigue descontando.
                      </span>
                      {fleteConfirmables.length > 0 && (
                        <button
                          type="button"
                          className={`${MINI_BTN} border-[#027778] bg-[#027778] text-white`}
                          disabled={busy === "flete-cliente"}
                          onClick={() => askFleteCliente(fleteConfirmables, "confirmar")}
                        >
                          Confirmar en Shalom
                        </button>
                      )}
                    </div>
                  )}
                  {fleteCorregibles.length > 1 && (
                    <div className="mb-[7px] flex flex-wrap items-center justify-between gap-1.5 rounded-[7px] border border-[#99d6d6] bg-[#e6f4f4] px-2.5 py-1.5 text-[11px] text-[#025e5f] dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-200">
                      <span>{fleteCorregibles.length} pedidos de Shalom descuentan el flete. ¿El cliente lo pagó en la agencia?</span>
                      <button
                        type="button"
                        className={`${MINI_BTN} border-[#027778] bg-[#027778] text-white`}
                        disabled={busy === "flete-cliente"}
                        onClick={() => askFleteCliente(fleteCorregibles)}
                      >
                        Corregir varios
                      </button>
                    </div>
                  )}
                  <div className="flex flex-col gap-1">
                    {tabOrders.map((o) => (
                      <OrderRowView
                        key={o.orderId}
                        o={o}
                        chargeType={g.chargeType}
                        keyReady={pickupKeyReady(o, g)}
                        busy={busy}
                        viewing={viewing === o.orderId}
                        onView={() => setViewing(viewing === o.orderId ? null : o.orderId)}
                        onReassign={() => setReassigning(o)}
                        onPickedUp={() =>
                          setPrompt({
                            title: `¿${o.orderNumber} fue recogido?`,
                            description: "El pedido pasa a ENTREGADO en Ventas y su cobro suma a la liquidación.",
                            confirmLabel: "Sí, recogido",
                            minLength: 0,
                            onConfirm: (note) => run("order", () => markPickedUp(companyId, guideId, o.orderId, note || undefined), "Pedido marcado como recogido"),
                          })
                        }
                        onReturn={() =>
                          setPrompt({
                            title: `Iniciar retorno de ${o.orderNumber}`,
                            description: "Registra el costo del retorno (por defecto, la tarifa de retorno del courier). El paquete vuelve al almacén.",
                            confirmLabel: "Iniciar retorno",
                            minLength: 0,
                            amount: { label: "Costo del retorno (S/) · vacío = la tarifa del courier", initial: "", optional: true },
                            onConfirm: (note, cost) =>
                              run("order", () => startAgencyReturn(companyId, guideId, o.orderId, { cost: cost || undefined, notes: note || undefined }), "Retorno iniciado"),
                          })
                        }
                        onReturned={() =>
                          setPrompt({
                            title: `¿Llegó ${o.orderNumber} al almacén?`,
                            description:
                              "Se registra la devolución en Ventas (pedido ANULADO) y queda «por recibir» en Inventario → Recepciones, donde confirmas reingreso o merma.",
                            confirmLabel: "Confirmar devolución",
                            minLength: 0,
                            onConfirm: (note) => run("order", () => confirmAgencyReturned(companyId, guideId, o.orderId, note || undefined), "Devolución registrada"),
                          })
                        }
                        onRemind={() => sendWa("recordatorio_agencia", "Recordatorio de agencia", reminderRecipients([o]))}
                        onKey={() => void sendKeys([o])}
                        onFleteCliente={() => askFleteCliente([o])}
                        onUndoFleteCliente={() => askFleteCliente([o], "deshacer")}
                        onConfirmarFlete={() => askFleteCliente([o], "confirmar")}
                        onCobradoFlete={() => askFleteCliente([o], "cobrado")}
                      />
                    ))}
                    {!tabOrders.length && <p className="py-5 text-center text-xs text-muted-foreground">Sin pedidos en esta pestaña.</p>}
                  </div>
                </div>

                {/* FEAT-39 T5: envío por pedido (cobrado, costo del courier, margen e intentos). */}
                {hasShippingColumns(orders) && (
                  <ShippingCostsTable
                    companyId={companyId}
                    orders={orders}
                    chargeType={g.chargeType}
                    courierName={g.courierName}
                    courierId={g.courierId}
                    canSeeCosts={canSeeCosts}
                    canEdit={canEditCosts && !closedStatus}
                    attemptsEditable={canEditCosts && !closedStatus && g.newRejectionRules === true}
                    zeroCostAllowed={g.newRejectionRules === true}
                    busy={busy}
                    onSaveCost={saveCourierCost}
                    onPayFreight={(o) => void payFreight([o.orderId])}
                    onAttempt={changeAttempts}
                  />
                )}

                {/* Flete a pagar (tipo B) */}
                {g.chargeType === "B" && owesFreight && !pendingFreights.length && (
                  <div className="mx-5 mt-2.5 overflow-hidden rounded-[9px] border border-[#bae6fd] bg-[#f0f9ff] dark:border-sky-500/30 dark:bg-sky-500/10">
                    <div className="flex items-center gap-1.5 border-b border-[#bae6fd] bg-[#e0f2fe] px-[13px] py-2 text-[11px] font-semibold text-[#0369a1] dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300">
                      💸 Flete a pagar por el negocio al courier
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 px-[13px] py-2.5">
                      <div>
                        <p className="text-[11px] text-[#0369a1] dark:text-sky-300">
                          {delivered} entrega{delivered === 1 ? "" : "s"} exitosa{delivered === 1 ? "" : "s"} × tarifa{zones ? ` ${zones}` : ""}
                        </p>
                        <p className="text-xl font-extrabold tabular-nums text-[#0369a1] dark:text-sky-300">{soles(Math.abs(g.saldo))}</p>
                      </div>
                      <button type="button" className="rounded-md bg-[#0369a1] px-3.5 py-1.5 text-[11px] font-semibold text-white" onClick={toForm}>
                        Registrar pago de flete
                      </button>
                    </div>
                  </div>
                )}

                {/* 10. Desglose */}
                <div className="mx-5 my-2.5 overflow-hidden rounded-[9px] border border-border">
                  <button
                    type="button"
                    aria-expanded={showBreakdown}
                    className="flex w-full items-center justify-between border-b border-border bg-muted/30 px-3 py-2 text-[11px] font-semibold"
                    onClick={() => setShowBreakdown((v) => !v)}
                  >
                    📊 Desglose de costos del courier
                    <span className="text-[11px] text-muted-foreground/70">{showBreakdown ? "▴" : "▾"}</span>
                  </button>
                  {showBreakdown && (
                    <div className="px-3 py-2">
                      {isA && (
                        <>
                          <Line label={`COD bruto (${delivered} entregado${delivered === 1 ? "" : "s"} / recogido${delivered === 1 ? "" : "s"})`} value={`+ ${soles(g.codBruto)}`} tone="text-[#15803d]" />
                          {g.adelantos > 0 && <Line label="Adelantos descontados" value={`− ${soles(g.adelantos)}`} tone="text-[#15803d]" />}
                          <Line label="COD neto que cobró el courier al cliente" value={`= ${soles(g.codNeto)}`} strong divider />
                        </>
                      )}
                      {detail.liquidation.costLines.map((l, i) => (
                        <Line
                          key={`${l.kind}-${l.orderId}-${i}`}
                          label={l.label}
                          value={l.amount < 0 ? `+ ${soles(-l.amount)}` : `− ${soles(l.amount)}`}
                          tone={l.kind === "entregaReasignada" ? "text-[#7c3aed]" : l.amount < 0 ? "text-[#15803d]" : l.amount === 0 ? "text-muted-foreground/70" : "text-[#dc2626]"}
                          reassigned={l.kind === "entregaReasignada"}
                          hint={l.source === "sin_tarifa" ? "sin tarifa" : l.source === "pedido" ? "costo del pedido" : undefined}
                        />
                      ))}
                      {!detail.liquidation.costLines.length && <Line label="Sin costos" value={soles(0)} tone="text-muted-foreground/70" />}
                    </div>
                  )}
                  <div className="flex justify-between border-t-[1.5px] border-[#bbf7d0] bg-[#f0fdf4] px-3 py-[7px] dark:border-emerald-500/30 dark:bg-emerald-500/10">
                    <span className="text-xs font-bold text-[#15803d] dark:text-emerald-300">
                      {g.chargeType === "C" ? "FLETE (PAGADO AL REGISTRAR)" : net === "negocio" ? "NETO A PAGAR AL COURIER" : "NETO A COBRAR AL COURIER"}
                    </span>
                    <span className="text-[13px] font-extrabold tabular-nums text-[#15803d] dark:text-emerald-300">
                      {g.chargeType === "C" ? soles(g.costs.total) : soles(Math.abs(g.neto))}
                    </span>
                  </div>
                  {g.chargeType !== "C" && (
                    <div className="flex justify-between border-t border-[#fde68a] bg-[#fffbeb] px-3 py-[5px] dark:border-amber-500/30 dark:bg-amber-500/10">
                      <span className="text-[11px] font-semibold text-[#d97706] dark:text-amber-300">
                        {overpaid ? (net === "courier" ? "Saldo a favor del courier" : "Saldo a favor del negocio") : "Saldo pendiente"}
                        {g.cobrado !== 0 ? ` (ya ${net === "negocio" ? "se pagó" : "pagó"} ${soles(Math.abs(g.cobrado))})` : ""}
                      </span>
                      <span className="text-xs font-extrabold tabular-nums text-[#d97706] dark:text-amber-300">{soles(Math.abs(g.saldo))}</span>
                    </div>
                  )}
                </div>

                {/* Cargos manuales */}
                <div className={SECTION}>
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[.04em] text-muted-foreground">Cargos y descuentos</p>
                  <div className="space-y-1">
                    {detail.charges.map((c) => (
                      <div key={c.id} className={`flex flex-wrap items-center justify-between gap-2 text-xs ${c.voidedAt ? "opacity-50" : ""}`}>
                        <span>
                          <span className="mr-2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold">{CHARGE_KIND_LABEL[c.kind]}</span>
                          {c.concept}
                          {c.voidedAt && <span className="ml-2 text-[11px]">· anulado: {c.voidNotes}</span>}
                        </span>
                        <span className="flex items-center gap-2">
                          <span className={`font-semibold tabular-nums ${c.amount < 0 ? "text-[#15803d]" : "text-[#dc2626]"}`}>{c.amount < 0 ? `+${soles(-c.amount)}` : negSoles(c.amount)}</span>
                          {!c.voidedAt && (
                            <button
                              type="button"
                              className="text-[11px] text-[#dc2626] hover:underline"
                              onClick={() =>
                                setPrompt({
                                  title: "Anular cargo",
                                  confirmLabel: "Anular",
                                  minLength: 5,
                                  destructive: true,
                                  onConfirm: (note) => run("charge", () => voidCharge(companyId, guideId, c.id, note), "Cargo anulado"),
                                })
                              }
                            >
                              Anular
                            </button>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                  {!closedStatus && (
                    <div className="mt-1.5 grid gap-1.5 sm:grid-cols-[140px_100px_1fr_auto]">
                      <Select value={chargeKind} onValueChange={(v) => setChargeKind(v as ChargeKind)}>
                        <SelectTrigger className="h-8 text-xs" aria-label="Tipo de cargo">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {(Object.keys(CHARGE_KIND_LABEL) as ChargeKind[]).map((k) => (
                            <SelectItem key={k} value={k}>
                              {CHARGE_KIND_LABEL[k]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input className="h-8 text-xs" inputMode="decimal" placeholder="Monto S/" aria-label="Monto del cargo" value={chargeAmount} onChange={(e) => setChargeAmount(e.target.value)} />
                      <Input className="h-8 text-xs" maxLength={200} placeholder="Concepto (p. ej. almacenaje semana 47)" aria-label="Concepto del cargo" value={chargeConcept} onChange={(e) => setChargeConcept(e.target.value)} />
                      <Button size="sm" variant="outline" className="h-8 text-xs" disabled={busy === "charge"} onClick={addCharge}>
                        Agregar
                      </Button>
                    </div>
                  )}
                </div>

                {/* 11. Pagos registrados */}
                <div className={SECTION}>
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[.04em] text-muted-foreground">
                    Pagos registrados{" "}
                    <span className="text-[11px] font-normal normal-case text-muted-foreground/70">
                      {detail.payments.length} pago{detail.payments.length === 1 ? "" : "s"}
                    </span>
                  </p>
                  {detail.payments.map((p) => {
                    const st = PAYMENT_STATUS_INFO[p.status];
                    return (
                      <div key={p.id} className={`mb-1 rounded-[7px] border px-[11px] py-2 ${st.card}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className={`text-[13px] font-bold tabular-nums ${st.amount}`}>{soles(p.amount)}</div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-[5px] text-[11px] text-muted-foreground">
                              <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${METHOD_BADGE[p.method]}`}>{PAYMENT_METHOD_LABEL[p.method]}</span>
                              {dayLabel(p.paymentDate)}
                              {p.reference && <span>{operationLabel(p.reference)}</span>}
                              {p.hasProof && (
                                <button type="button" className="text-[10px] text-[#027778] hover:underline" onClick={() => openProof(p.id)}>
                                  🔗 comp.
                                </button>
                              )}
                              {p.batchId && <span className="rounded bg-muted px-1.5 py-0.5 text-[10px]">{p.batch?.isNet ? "Pago conjunto neto" : "Pago conjunto"}</span>}
                              {p.batch?.isNet && p.batch.compensation && <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] text-sky-700">Se compensa</span>}
                            </div>
                            {p.batch?.isNet && (
                              <div className="mt-0.5 text-[10px] text-muted-foreground">
                                Neto {soles(p.batch.net)} = cobros {soles(p.batch.collections)} − fletes {soles(p.batch.freight)} · {p.batch.guides} guías. Se revisa completo.
                              </div>
                            )}
                          </div>
                          <span className={`rounded px-[7px] py-0.5 text-[10px] font-semibold ${st.badge}`}>{st.label}</span>
                        </div>
                        {p.observations && (
                          <p className="mt-[5px] border-t border-dashed border-border pt-[5px] text-[10px] italic leading-snug text-muted-foreground">📝 “{p.observations}”</p>
                        )}
                        {p.reviewNotes && <p className="mt-1 text-[10px] text-muted-foreground">Revisión: {p.reviewNotes}</p>}
                        {canApprove && (p.status === "PENDIENTE" || p.status === "APROBADO") && (
                          <div className="mt-1.5 flex justify-end gap-1.5">
                            {p.status === "PENDIENTE" ? (
                              <>
                                <button
                                  type="button"
                                  className={`${MINI_BTN} border-[#fca5a5] bg-card text-[#dc2626]`}
                                  onClick={() =>
                                    setPrompt({
                                      title: "Rechazar pago",
                                      confirmLabel: "Rechazar",
                                      minLength: 5,
                                      destructive: true,
                                      onConfirm: (note) => run("review", () => (p.batch?.isNet ? reviewLot(p.batchId!, { action: "reject", notes: note })() : reviewPayment(companyId, guideId, p.id, { action: "reject", notes: note })), p.batch?.isNet ? "Pago rechazado (todas las guías del pago conjunto)" : "Pago rechazado"),
                                    })
                                  }
                                >
                                  Rechazar
                                </button>
                                <button
                                  type="button"
                                  className={`${MINI_BTN} border-[#15803d] bg-[#15803d] text-white`}
                                  disabled={busy === "review"}
                                  onClick={() => quiet("review", () => (p.batch?.isNet ? reviewLot(p.batchId!, { action: "approve" })() : reviewPayment(companyId, guideId, p.id, { action: "approve" })), p.batch?.isNet ? "Pago aprobado (todas las guías del pago conjunto)" : "Pago aprobado")}
                                >
                                  Aprobar
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className={`${MINI_BTN} border-transparent bg-transparent text-[#dc2626] hover:underline`}
                                onClick={() =>
                                  setPrompt({
                                    title: "Anular pago aprobado",
                                    description: "Úsalo para corregir un error. El pago queda en el historial como anulado.",
                                    confirmLabel: "Anular pago",
                                    minLength: 5,
                                    destructive: true,
                                    onConfirm: (note) => run("review", () => (p.batch?.isNet ? reviewLot(p.batchId!, { action: "void", notes: note })() : reviewPayment(companyId, guideId, p.id, { action: "void", notes: note })), p.batch?.isNet ? "Pago anulado (todas las guías del pago conjunto)" : "Pago anulado"),
                                  })
                                }
                              >
                                Anular
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {!detail.payments.length && <p className="text-[11px] text-muted-foreground">Todavía no hay pagos registrados.</p>}
                </div>

                {/* 12. Nuevo pago */}
                <div ref={attachForm} className="scroll-mt-2 px-5 py-[13px]">
                  {(g.fleteSinConfirmar ?? 0) > 0 && (
                    <p
                      role="alert"
                      className="mb-[9px] rounded-[7px] border border-[#fde68a] bg-[#fffbeb] px-2.5 py-2 text-[11px] leading-snug text-[#92400e] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
                    >
                      <strong>Falta confirmar en Shalom ({g.fleteSinConfirmar}).</strong> Su flete se cuenta como costo del negocio. Confírmalo antes de
                      liquidar.
                    </p>
                  )}
                  <p className="mb-[9px] text-xs font-semibold">
                    {g.chargeType === "C" ? "Confirmar costos de la guía" : direction === "negocio" ? (overpaid ? "Registrar devolución al courier" : "Registrar pago de flete al courier") : overpaid ? "Registrar devolución del courier" : "Registrar nuevo pago del courier"}
                  </p>
                  {g.chargeType === "C" ? (
                    <div className="rounded-[7px] border border-[#ddd6fe] bg-[#f5f3ff] px-2.5 py-2 text-[11px] leading-snug text-[#6d28d9] dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200">
                      <strong>{g.courierName} prepagado.</strong> El envío ya fue pagado al registrar. Solo confirma los costos operativos.
                      {g.costsConfirmedAt && <strong className="ml-1">Costos confirmados el {dateTimeLabel(g.costsConfirmedAt)}.</strong>}
                    </div>
                  ) : (
                    <>
                      <div
                        className={`mb-[9px] rounded-[7px] border px-2.5 py-2 text-[11px] leading-snug ${
                          direction === "courier"
                            ? "border-[#bae6fd] bg-[#e0f2fe] text-[#0369a1] dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200"
                            : "border-[#c7d2fe] bg-[#eff6ff] text-[#4338ca] dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200"
                        }`}
                      >
                        {overpaid ? (
                          <>
                            <strong>Devolución de la diferencia.</strong> Saldo por registrar: {soles(payable)}.
                          </>
                        ) : direction === "courier" ? (
                          <>
                            <strong>Courier cobra al cliente y rinde al negocio.</strong> Métodos: cómo el courier transfiere al negocio. Saldo por registrar: {soles(payable)}.
                          </>
                        ) : (
                          <>
                            <strong>Negocio paga el flete al courier.</strong>{" "}
                            {g.chargeType === "B" ? "El cliente pagó al negocio. Registra cuánto le debes al courier por las entregas." : "Los costos superan lo cobrado."} Saldo por
                            registrar: {soles(payable)}.
                          </>
                        )}
                        {!canApprove && " Tu pago queda por aprobar por Finanzas."}
                      </div>
                      {pendingFreights.length > 0 && direction === "negocio" && (
                        <div className="mb-[9px] flex flex-wrap items-center justify-between gap-2 rounded-[7px] border border-[#fde68a] bg-[#fffbeb] px-2.5 py-2 text-[11px] text-[#92400e] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                          <span className="flex-[1_1_240px]">
                            {readyFreights.length > 0
                              ? `Paga en Shalom Pro solo los ${readyFreights.length} con saldo validado: ${soles(g.fletesListos?.monto ?? 0)}.`
                              : "Los fletes de Shalom se pagan cuando Finanzas valida el saldo del cliente."}{" "}
                            Márcalos con «Ya pagué»: no los registres también aquí abajo.
                          </span>
                          <button
                            type="button"
                            className={`${STRIP_BTN} bg-[#0f766e] disabled:opacity-50`}
                            disabled={!readyFreights.length || busy === "freight"}
                            onClick={() => void payFreight(readyFreights)}
                          >
                            Ya pagué ({readyFreights.length})
                          </button>
                        </div>
                      )}
                      {g.status === "incobrable" ? (
                        <p className="text-[11px] text-muted-foreground">Reabre la guía para registrar pagos.</p>
                      ) : payable <= 0 ? (
                        <p className="text-[11px] text-muted-foreground">No hay saldo pendiente para registrar.</p>
                      ) : (
                        <div className="space-y-2">
                          <div className="grid gap-2 sm:grid-cols-2">
                            <div className="flex flex-col gap-[3px]">
                              <label htmlFor="liq-amount" className={FIELD_LABEL}>
                                Monto (S/) <span className="text-[#dc2626]">*</span>
                              </label>
                              <Input id="liq-amount" className={FIELD} inputMode="decimal" placeholder={`Saldo: ${amountText(payable)}`} value={amount} onChange={(e) => setAmount(e.target.value)} />
                            </div>
                            <div className="flex flex-col gap-[3px]">
                              <span className={FIELD_LABEL}>
                                Método <span className="text-[#dc2626]">*</span>
                              </span>
                              <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
                                <SelectTrigger className={`${FIELD} w-full`} aria-label="Método de pago">
                                  <SelectValue placeholder="Seleccionar..." />
                                </SelectTrigger>
                                <SelectContent>
                                  {businessMethods.length > 0 && (
                                    <SelectGroup>
                                      <SelectLabel className="text-[10px]">Pago al negocio (Courier → Negocio)</SelectLabel>
                                      {businessMethods.map((m) => (
                                        <SelectItem key={m} value={m}>
                                          {PAYMENT_METHOD_LABEL[m]}
                                        </SelectItem>
                                      ))}
                                    </SelectGroup>
                                  )}
                                  {cashMethods.length > 0 && (
                                    <SelectGroup>
                                      <SelectLabel className="text-[10px]">Efectivo</SelectLabel>
                                      {cashMethods.map((m) => (
                                        <SelectItem key={m} value={m}>
                                          {PAYMENT_METHOD_LABEL[m]}
                                        </SelectItem>
                                      ))}
                                    </SelectGroup>
                                  )}
                                  {courierMethods.length > 0 && (
                                    <SelectGroup>
                                      <SelectLabel className="text-[10px]">Pago del negocio al courier</SelectLabel>
                                      {courierMethods.map((m) => (
                                        <SelectItem key={m} value={m}>
                                          {PAYMENT_METHOD_LABEL[m]}
                                        </SelectItem>
                                      ))}
                                    </SelectGroup>
                                  )}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2">
                            <div className="flex flex-col gap-[3px]">
                              <label htmlFor="liq-reference" className={FIELD_LABEL}>
                                Nº de operación
                              </label>
                              <Input id="liq-reference" className={FIELD} maxLength={100} placeholder="Ej: Op. 98765432" value={reference} onChange={(e) => setReference(e.target.value)} />
                            </div>
                            <div className="flex flex-col gap-[3px]">
                              <label htmlFor="liq-date" className={FIELD_LABEL}>
                                Fecha
                              </label>
                              <Input id="liq-date" className={FIELD} type="date" max={limaToday()} value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
                            </div>
                          </div>
                          <div className="flex flex-col gap-[3px]">
                            <label htmlFor="liq-proof" className={FIELD_LABEL}>
                              Comprobante <span className="font-normal normal-case text-muted-foreground/70">(JPG, PNG, WebP o PDF · máx. 10 MB)</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => fileRef.current?.click()}
                              className="flex items-center gap-[5px] rounded-[7px] border border-dashed border-muted-foreground/40 bg-muted/30 px-2.5 py-2 text-left text-[11px] text-muted-foreground hover:border-[#027778] hover:text-[#027778]"
                            >
                              <Upload className="h-[13px] w-[13px] shrink-0" />
                              {file ? `📎 ${file.name}` : "Seleccionar archivo · Sin archivos seleccionados"}
                            </button>
                            <input
                              id="liq-proof"
                              ref={fileRef}
                              type="file"
                              className="sr-only"
                              accept="image/jpeg,image/png,image/webp,application/pdf"
                              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                            />
                          </div>
                          <div className="flex flex-col gap-[3px]">
                            <label htmlFor="liq-observations" className={FIELD_LABEL}>
                              Observaciones <span className="font-normal normal-case text-muted-foreground/70">(opcional)</span>
                            </label>
                            <textarea
                              id="liq-observations"
                              maxLength={400}
                              rows={3}
                              placeholder="Ej: rindió en 2 partes · Falta confirmar pedidos de provincia · Descuento por almacenaje aplicado..."
                              value={observations}
                              onChange={(e) => setObservations(e.target.value)}
                              className="min-h-16 w-full resize-y rounded-[7px] border border-border bg-card px-2.5 py-2 text-xs leading-normal outline-none focus:border-[#027778]"
                            />
                            <p className="text-right text-[10px] text-muted-foreground/70">{observations.length}/400 caracteres</p>
                          </div>
                          <div className="rounded-[7px] border border-[#bbf7d0] bg-[#f0fdf4] px-2.5 py-2 text-[11px] leading-normal text-[#15803d] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                            <strong>Al registrar:</strong> Saldo de la guía se actualiza · Si llega a S/ 0.00 queda liquidada · Observación guardada en el historial del pago
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Más acciones e historial */}
                <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 px-5 py-2.5">
                  {canApprove && g.chargeType !== "C" && g.saldo > 0 && g.status !== "incobrable" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs text-zinc-700 dark:text-zinc-300"
                      onClick={() =>
                        setPrompt({
                          title: "Declarar incobrable",
                          description: "La guía sale de los saldos pendientes. Se puede reabrir.",
                          confirmLabel: "Declarar incobrable",
                          minLength: 5,
                          destructive: true,
                          onConfirm: (note) => run("status", () => setLiquidationStatus(companyId, guideId, { action: "incobrable", notes: note }), "Guía declarada incobrable"),
                        })
                      }
                    >
                      Declarar incobrable
                    </Button>
                  )}
                  {canApprove && g.status === "incobrable" && (
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => quiet("status", () => setLiquidationStatus(companyId, guideId, { action: "reabrir" }), "Guía reabierta")}>
                      Reabrir guía
                    </Button>
                  )}
                  {g.chargeType === "C" && g.costsConfirmedAt && canApprove && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => quiet("status", () => setLiquidationStatus(companyId, guideId, { action: "desconfirmar_costos" }), "Confirmación quitada")}
                    >
                      Quitar confirmación de costos
                    </Button>
                  )}
                  {!overpaid && courierOwed(g) > 0 && (
                    <button
                      type="button"
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-[#a5d6a7] bg-[#e8f5e9] px-2.5 text-xs font-semibold text-[#1e7e45] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                      onClick={() =>
                        sendWa("cobro_courier", `Cobro al courier — ${g.courierName}`, [
                          { key: g.courierKey, label: g.courierName, phone: g.courierPhone, message: guideChargeMessage(g, business) },
                        ])
                      }
                    >
                      📲 WhatsApp de cobro
                    </button>
                  )}
                  <Button size="sm" variant="ghost" className="ml-auto h-7 text-xs" onClick={() => setShowEvents((v) => !v)}>
                    {showEvents ? "Ocultar historial" : `Historial de cambios (${detail.events.length})`}
                  </Button>
                </div>
                {showEvents && (
                  <ul className="mx-5 mb-3 space-y-1 rounded-lg border p-3 text-[11px]">
                    {detail.events.map((e) => (
                      <li key={e.id} className="flex justify-between gap-2">
                        <span>
                          {EVENT_LABEL[e.eventType] ?? e.eventType}
                          {eventDetail(e) && <span className="text-muted-foreground"> · {eventDetail(e)}</span>}
                        </span>
                        <span className="text-muted-foreground">{dateTimeLabel(e.createdAt)}</span>
                      </li>
                    ))}
                    {!detail.events.length && <li className="text-muted-foreground">Sin cambios registrados.</li>}
                  </ul>
                )}
              </>
            )}
          </div>

          {/* 13. Footer */}
          <div className="flex flex-wrap items-center justify-between gap-[7px] border-t border-border/60 bg-background px-5 py-2.5">
            <button
              type="button"
              disabled={!detail}
              onClick={exportPdf}
              className="inline-flex items-center gap-1 rounded-[7px] border border-border bg-card px-[13px] py-[7px] text-xs text-foreground/80 hover:text-foreground disabled:opacity-50"
            >
              <FileText className="h-3 w-3" /> Exportar PDF
            </button>
            <div className="flex gap-[7px]">
              <button type="button" onClick={close} className="rounded-[7px] border border-border bg-card px-[15px] py-[7px] text-xs text-muted-foreground hover:text-foreground">
                Cancelar
              </button>
              {g?.chargeType === "C" ? (
                !g.costsConfirmedAt && (
                  <button
                    type="button"
                    className="inline-flex items-center gap-[5px] rounded-[7px] bg-[#7c3aed] px-4 py-[7px] text-xs font-semibold text-white hover:bg-[#6d28d9] disabled:opacity-50"
                    disabled={busy === "status"}
                    onClick={() => quiet("status", () => setLiquidationStatus(companyId, guideId, { action: "confirmar_costos" }), "Costos confirmados")}
                  >
                    <Check className="h-3 w-3" /> Confirmar costos
                  </button>
                )
              ) : (
                <button
                  type="button"
                  className="inline-flex items-center gap-[5px] rounded-[7px] bg-[#027778] px-4 py-[7px] text-xs font-semibold text-white hover:bg-[#026263] disabled:opacity-50"
                  disabled={!g || !method || payable <= 0 || g.status === "incobrable" || busy === "payment"}
                  onClick={() => void submitPayment()}
                >
                  {busy === "payment" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                  {overpaid ? "Registrar devolución" : direction === "negocio" ? "Registrar pago de flete" : "Registrar Pago"}
                </button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <NotePrompt config={prompt} onClose={() => setPrompt(null)} />
      <FleteClienteDialog config={fleteCliente} onClose={() => setFleteClienteDialog(null)} />
      {g && (
        <ReassignModal
          companyId={companyId}
          guideId={guideId}
          guideNumber={g.guideNumber}
          order={reassigning}
          onClose={() => setReassigning(null)}
          onDone={apply}
        />
      )}
      <WhatsAppMessageModal
        open={!!wa}
        title={wa?.title ?? ""}
        note={
          wa?.kind === "cobro_courier"
            ? "Revisa el monto antes de enviarlo. Queda registrado en el historial de la guía."
            : wa && wa.recipients.length > 1
              ? `Se abre un chat por cliente (${wa.recipients.length}). Cada mensaje lleva el detalle de su pedido. Queda registrado en el historial de la guía.`
              : "Queda registrado en el historial de la guía."
        }
        recipients={wa?.recipients ?? []}
        onClose={() => setWa(null)}
        onSent={logWa}
      />
    </>
  );
}

function Line({
  label,
  value,
  tone,
  strong,
  hint,
  divider,
  reassigned,
}: {
  label: string;
  value: string;
  tone?: string;
  strong?: boolean;
  hint?: string;
  divider?: boolean;
  reassigned?: boolean;
}) {
  return (
    <div
      className={`flex justify-between gap-2 py-1 text-[11px] ${
        divider ? "mb-0.5 border-b-[1.5px] border-border pb-[5px]" : "border-b border-border/30 last:border-b-0"
      } ${reassigned ? "-mx-[7px] my-0.5 rounded border-l-[3px] border-l-[#8b5cf6] bg-[#faf5ff] px-[7px] dark:bg-violet-500/10" : ""}`}
    >
      <span className={strong ? "font-semibold" : reassigned ? "font-medium text-[#7c3aed]" : "text-foreground/75"}>
        {label}
        {hint && <span className="ml-1 text-[10px] text-muted-foreground">({hint})</span>}
      </span>
      <span className={`whitespace-nowrap font-semibold tabular-nums ${strong ? "font-bold" : ""} ${tone ?? ""}`}>{value}</span>
    </div>
  );
}

function OrderRowView({
  o,
  chargeType,
  keyReady,
  busy,
  viewing,
  onView,
  onReassign,
  onPickedUp,
  onReturn,
  onReturned,
  onRemind,
  onKey,
  onFleteCliente,
  onUndoFleteCliente,
  onConfirmarFlete,
  onCobradoFlete,
}: {
  o: LiquidationOrder;
  chargeType: ChargeType;
  keyReady: boolean;
  busy: string | null;
  viewing: boolean;
  onView: () => void;
  onReassign: () => void;
  onPickedUp: () => void;
  onReturn: () => void;
  onReturned: () => void;
  onRemind: () => void;
  onKey: () => void;
  onFleteCliente: () => void;
  onUndoFleteCliente: () => void;
  onConfirmarFlete: () => void;
  onCobradoFlete: () => void;
}) {
  const bucket = orderBucketInfo(o);
  const agencyDays = o.agency?.days ?? null;
  const tone = agencyTone(agencyDays);
  const disabled = busy === "order";
  const city = o.province || o.district || orderPlace(o);
  const costs = (o.deliveryCost ?? 0) + o.failedCost + o.returnCost + o.commission;
  const onTheWay = o.bucket === "en_agencia" || o.bucket === "en_envio" || o.bucket === "pendiente";
  // «Pagado ✓» solo si se entregó o si el cliente ya le pagó todo al negocio; un rechazado o anulado no cobra nada.
  const paid = o.bucket === "entregado" || (onTheWay && o.porCobrar <= 0 && o.paidToBusiness >= o.total);
  return (
    <div role="group" aria-label={o.orderNumber} className={`flex flex-wrap items-center gap-1.5 rounded-lg border px-2.5 py-[7px] ${bucket.row}`}>
      <span
        className={`flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-[4px] border-[1.5px] text-[10px] font-bold ${
          o.bucket === "entregado" ? "border-[#22c55e] bg-[#22c55e] text-white" : "border-muted-foreground/30"
        }`}
        aria-hidden
      >
        {o.bucket === "entregado" ? "✓" : o.bucket === "reasignado" ? "🔄" : ""}
      </span>
      <span className="w-[78px] shrink-0 text-[11px] font-bold">{o.orderNumber}</span>
      <div className="min-w-[140px] flex-1 text-[11px] text-foreground/70">
        <p>
          {o.customerName ?? "—"} · {city}
          {o.agencyName && <span className="text-muted-foreground"> · Agencia {o.agencyName}</span>}
          {o.pickupKeySentAt && <span className="text-[#15803d] dark:text-emerald-400"> · 🔑 Clave enviada</span>}
        </p>
        {o.agency && (
          <div className="mt-0.5 flex items-center gap-[3px]">
            <div className="h-1 w-[65px] shrink-0 overflow-hidden rounded-sm bg-foreground/10">
              <div className={`h-full rounded-sm ${BAR_COLOR[tone]}`} style={{ width: `${Math.min(100, ((agencyDays ?? 0) / 30) * 100)}%` }} />
            </div>
            <span className={`text-[10px] font-semibold ${BAR_TEXT[tone]}`}>
              {agencyDays ?? 0}/30d{o.agency.expired ? " · vencido en agencia" : o.agency.deadline ? ` · vence ${dayLabel(o.agency.deadline)}` : ""}
            </span>
          </div>
        )}
        {o.bucket === "retorno" && (
          <p className="mt-0.5 text-[10px] font-medium text-[#dc2626]">
            ⚠ {o.returnCost > 0 ? `Retorno ${soles(o.returnCost)}${o.returnCostEstimated ? " (estimado)" : ""}` : "El courier cobra retorno (tarifa variable por ciudad)"}
            {o.returnStatus === "EN_RETORNO" && " · en camino al almacén"}
            {o.returnStatus === "DEVUELTO" && " · recibido"}
            {o.returnStatus === "TRACKING_DEVUELTO" && " · el courier lo marca devuelto: registra el retorno"}
          </p>
        )}
        {o.reassignedFrom && <p className="mt-0.5 text-[10px] font-medium text-[#7c3aed]">🔄 desde {o.reassignedFrom.orderNumber}</p>}
        {o.otherGuide && <p className="mt-0.5 text-[10px] font-medium text-muted-foreground">↪ Se liquida en la guía {o.otherGuide}</p>}
        {o.fleteSinConfirmar && (
          <p className="mt-0.5 text-[10px] font-semibold text-[#b45309] dark:text-amber-300">
            ⚠ Falta confirmar en Shalom · su flete se descuenta
          </p>
        )}
        {o.reassignedTo && <p className="mt-0.5 text-[10px] font-medium text-[#7c3aed]">🔄 reasignado a {o.reassignedTo.orderNumber}</p>}
        {hasKeyState(o) && o.clave!.estado !== "enviada" ? (
          <p className="mt-0.5 text-[10px] font-medium text-[#c2410c]">⚡ {o.clave!.label}</p>
        ) : (
          (o.bucket === "en_envio" || o.bucket === "pendiente") && <p className="mt-0.5 text-[10px] font-medium text-[#c2410c]">⚡ Actualizar estado desde Operaciones</p>
        )}
        {o.deliveryCostSource === "sin_tarifa" && <p className="mt-0.5 text-[10px] text-[#d97706]">Sin tarifa para esta entrega</p>}
        {o.fletePagaCliente && <p className="mt-0.5 text-[10px] font-medium text-[#027778] dark:text-teal-300">Flete: lo paga el cliente en la agencia</p>}
      </div>
      {o.paidToBusiness > 0 && <span className="w-[72px] shrink-0 text-right text-[10px] font-semibold text-[#15803d] dark:text-emerald-400">Adel: {soles(o.paidToBusiness)}</span>}
      <span className="flex w-[78px] shrink-0 flex-col items-end text-right">
        {chargeType === "A" && o.porCobrar > 0 ? (
          <span className="text-[11px] font-bold tabular-nums text-[#d97706]">{soles(o.porCobrar)}</span>
        ) : chargeType === "A" && paid ? (
          <>
            <span className="text-[10px] font-bold text-[#15803d] dark:text-emerald-400">Pagado ✓</span>
            {o.cobrar > 0 && <span className="text-[10px] tabular-nums text-muted-foreground">{soles(o.cobrar)}</span>}
          </>
        ) : chargeType === "A" ? (
          <span className="text-[11px] text-muted-foreground">—</span>
        ) : o.debeCliente ? (
          <span className="text-[11px] font-bold tabular-nums text-[#dc2626] dark:text-red-400">Debe {soles(o.debeCliente)}</span>
        ) : o.debeCliente === 0 && (o.bucket === "entregado" || onTheWay) ? (
          <span className="text-[10px] font-bold text-[#15803d] dark:text-emerald-400">Pagado ✓</span>
        ) : (
          <span className="text-[11px] tabular-nums text-muted-foreground">{soles(o.total)}</span>
        )}
        {costs > 0 && <span className="text-[10px] tabular-nums text-[#dc2626]">{negSoles(costs)}</span>}
      </span>
      <span className={`shrink-0 whitespace-nowrap rounded-[4px] px-1.5 py-0.5 text-[10px] font-semibold ${bucket.tag}`}>{bucket.label}</span>
      <div className="flex w-full flex-wrap justify-end gap-1 sm:ml-auto sm:w-auto">
        <button
          type="button"
          className={`${MINI_BTN} border-[#ddd6fe] bg-[#f5f3ff] text-[#6d28d9] dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-300`}
          aria-expanded={viewing}
          aria-label={viewing ? `Cerrar detalle de ${o.orderNumber}` : `Ver pedido ${o.orderNumber}`}
          onClick={onView}
        >
          {viewing ? "▴ Cerrar" : "👁 Ver"}
        </button>
        {o.bucket === "fallido" && (
          <button type="button" className={`${MINI_BTN} border-[#fde68a] bg-[#fffbeb] text-[#92400e] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300`} onClick={onReassign}>
            🔄 Reasignar
          </button>
        )}
        {o.bucket === "en_agencia" && (
          <>
            <button type="button" className={`${MINI_BTN} border-[#bbf7d0] bg-card text-[#15803d]`} disabled={disabled} onClick={onPickedUp}>
              Recogido
            </button>
            <button type="button" className={`${MINI_BTN} border-border bg-card text-foreground/80`} disabled={disabled} onClick={onReturn}>
              Iniciar retorno
            </button>
            <button type="button" className={`${MINI_BTN} border-[#a5d6a7] bg-[#e8f5e9] text-[#1e7e45]`} onClick={onRemind} aria-label={`WhatsApp a ${o.customerName ?? "cliente"} (${o.orderNumber})`}>
              WA
            </button>
          </>
        )}
        {/* En envío también: el cliente ya no lo quiere y el courier lo devuelve sin que pase por «En agencia».
            No si solo está asignado a la guía: el paquete aún no salió del almacén. */}
        {((o.bucket === "fallido" && !o.returnStatus) ||
          (o.bucket === "en_envio" && o.status !== "ASIGNADO_A_GUIA") ||
          (o.bucket === "retorno" && o.returnStatus === "TRACKING_DEVUELTO")) && (
          <button type="button" className={`${MINI_BTN} border-border bg-card text-foreground/80`} disabled={disabled} onClick={onReturn}>
            Iniciar retorno
          </button>
        )}
        {o.bucket === "retorno" && o.returnStatus === "EN_RETORNO" && (
          <button type="button" className={`${MINI_BTN} border-border bg-card text-foreground/80`} disabled={disabled} onClick={onReturned}>
            Llegó al almacén
          </button>
        )}
        {hasKeyState(o) && (
          <button
            type="button"
            className={`${MINI_BTN} border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]`}
            disabled={!o.clave!.enviar}
            title={!o.clave!.enviar ? o.clave!.label : !o.shippingKey ? "Envía el link donde el cliente ve su clave" : undefined}
            onClick={onKey}
          >
            🔑 Clave
          </button>
        )}
        {!hasKeyState(o) && keyReady && o.shippingKey && (o.bucket === "en_agencia" || o.bucket === "en_envio") && (
          <button type="button" className={`${MINI_BTN} border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]`} onClick={onKey}>
            🔑 Clave
          </button>
        )}
        {o.fleteClienteCorregible && (
          <button
            type="button"
            className={`${MINI_BTN} border-[#99d6d6] bg-[#e6f4f4] text-[#025e5f] dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-200`}
            disabled={busy === "flete-cliente"}
            aria-label={`El cliente pagó el flete de ${o.orderNumber}`}
            onClick={onFleteCliente}
          >
            Cliente pagó flete
          </button>
        )}
        {o.fleteClienteDeshacible && (
          <button
            type="button"
            className={`${MINI_BTN} border-border bg-card text-foreground/80`}
            disabled={busy === "flete-cliente"}
            aria-label={`Volver a flete del negocio en ${o.orderNumber}`}
            title="Deshace la corrección: el flete vuelve a descontarse"
            onClick={onUndoFleteCliente}
          >
            Deshacer flete cliente
          </button>
        )}
        {o.fleteConfirmable && (
          <button
            type="button"
            className={`${MINI_BTN} border-[#027778] bg-[#027778] text-white`}
            disabled={busy === "flete-cliente"}
            aria-label={`Confirmar en Shalom ${o.orderNumber}`}
            title="En la página de Shalom quedó como pago en destino"
            onClick={onConfirmarFlete}
          >
            Confirmar en Shalom
          </button>
        )}
        {o.fleteCobrableAlNegocio && (
          <button
            type="button"
            className={`${MINI_BTN} border-border bg-card text-foreground/80`}
            disabled={busy === "flete-cliente"}
            aria-label={`Shalom me cobró el flete de ${o.orderNumber}`}
            title="Vuelve a «el flete lo paga el negocio»"
            onClick={onCobradoFlete}
          >
            Shalom me cobró
          </button>
        )}
      </div>
      {viewing && <OrderSummary o={o} />}
    </div>
  );
}
