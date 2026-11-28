"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, FileText, Loader2, Paperclip } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { usePdfDownload } from "@/hooks/usePdfDownload";
import { ZONE_LABELS } from "@/constants/operationsDomain";
import {
  confirmAgencyReturned,
  createCharge,
  createPayment,
  getLiquidationDetail,
  getPaymentProofUrl,
  liquidationErrorMessage,
  logWhatsapp,
  markPickedUp,
  reviewPayment,
  setChargeType,
  setLiquidationStatus,
  startAgencyReturn,
  validateProof,
  voidCharge,
  type ChargeKind,
  type ChargeType,
  type CodSubtype,
  type LiquidationDetail,
  type LiquidationOrder,
  type OrderBucket,
  type PaymentMethod,
} from "@/services/courierLiquidationsService";
import {
  agencyReminderMessage,
  agencyTone,
  amountText,
  BUCKET_INFO,
  CHARGE_KIND_LABEL,
  CHARGE_TYPE_INFO,
  COD_SUBTYPE_LABEL,
  dateTimeLabel,
  dayLabel,
  guideChargeMessage,
  limaToday,
  METHOD_BADGE,
  methodsFor,
  negSoles,
  orderPlace,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_INFO,
  payableAmount,
  paymentDirection,
  pickupKeyMessage,
  signedSoles,
  soles,
  STATUS_INFO,
} from "./liquidationFormat";
import { guideStatementPdfSpec } from "./liquidationExports";
import { NotePrompt, type NotePromptConfig } from "./NotePrompt";
import { ReassignModal } from "./ReassignModal";
import { WhatsAppMessageModal, type WhatsAppRecipient } from "./WhatsAppMessageModal";

type OrderTab = "todos" | "en_agencia" | "cobrados" | "rechazados" | "retorno" | "en_envio";
const ORDER_TABS: Array<{ key: OrderTab; label: string; buckets: OrderBucket[] | null }> = [
  { key: "todos", label: "Todos", buckets: null },
  { key: "en_agencia", label: "En agencia", buckets: ["en_agencia"] },
  { key: "cobrados", label: "Cobrados", buckets: ["entregado"] },
  { key: "rechazados", label: "Rechazados", buckets: ["fallido", "reasignado"] },
  { key: "retorno", label: "Retorno", buckets: ["retorno"] },
  { key: "en_envio", label: "En envío", buckets: ["en_envio", "pendiente"] },
];
const BAR_COLOR = { green: "bg-emerald-500", amber: "bg-amber-500", red: "bg-red-500" };
const EVENT_LABEL: Record<string, string> = {
  CHARGE_TYPE_CHANGED: "Cambió el tipo de cobro",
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
};

function Kpi({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={`mt-1 text-lg font-bold tabular-nums ${tone ?? ""}`}>{value}</p>
    </div>
  );
}

export interface LiquidationModalProps {
  companyId: string;
  guideId: string | null;
  focus?: "agency" | "payment";
  onClose: () => void;
  onChanged: () => void;
}

/** FEAT-36 v3 — Gestión de cobro de una guía (spec §11.1, 13 bloques). */
export function LiquidationModal({ companyId, guideId, focus, onClose, onChanged }: LiquidationModalProps) {
  const { auth } = useAuth();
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
  const [reassigning, setReassigning] = useState<LiquidationOrder | null>(null);
  const [wa, setWa] = useState<{ title: string; kind: "cobro_courier" | "recordatorio_agencia" | "clave_recojo"; recipients: WhatsAppRecipient[] } | null>(null);
  // Formulario de pago.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const [reference, setReference] = useState("");
  const [paymentDate, setPaymentDate] = useState(limaToday());
  const [observations, setObservations] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  // Cargo manual.
  const [chargeKind, setChargeKind] = useState<ChargeKind>("almacenaje");
  const [chargeAmount, setChargeAmount] = useState("");
  const [chargeConcept, setChargeConcept] = useState("");

  const methods = useMemo(() => (g ? methodsFor(g) : []), [g]);
  const payable = g ? payableAmount(g) : 0;
  const direction = g ? paymentDirection(g) : null;

  // Al abrir otra guía: pestaña, formulario y foco.
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  if (g && loadedFor !== g.guideId) {
    setLoadedFor(g.guideId);
    setTab(focus === "agency" ? "en_agencia" : "todos");
    setAmount(payable ? amountText(payable) : "");
    setMethod(methods[0] ?? "");
    setReference("");
    setObservations("");
    setFile(null);
    setPaymentDate(limaToday());
    setRequestId(crypto.randomUUID());
  }
  useEffect(() => {
    if (focus === "payment" && loadedFor) formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focus, loadedFor]);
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

  const orders = useMemo(() => detail?.orders ?? [], [detail]);
  const tabOrders = useMemo(() => {
    const buckets = ORDER_TABS.find((t) => t.key === tab)?.buckets;
    return buckets ? orders.filter((o) => buckets.includes(o.bucket)) : orders;
  }, [orders, tab]);
  const agencyOrders = orders.filter((o) => o.bucket === "en_agencia");
  const keyOrders = orders.filter((o) => o.shippingKey && (o.bucket === "en_agencia" || o.bucket === "en_envio"));

  if (!guideId) return null;
  const close = () => {
    setLoadedFor(null);
    onClose();
  };

  const changeType = (chargeType: ChargeType, codSubtype?: CodSubtype, collectDifference?: boolean | null) =>
    quiet(
      "type",
      () =>
        setChargeType(companyId, guideId, {
          chargeType,
          ...(chargeType === "A" ? { codSubtype: codSubtype ?? g?.codSubtype ?? "todo" } : {}),
          ...(chargeType === "A" && collectDifference !== undefined ? { collectDifference } : {}),
        }),
      "Tipo de cobro actualizado",
    );

  const submitPayment = async () => {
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
      .catch(() => undefined);
  };
  const reminderRecipients = (list: LiquidationOrder[]): WhatsAppRecipient[] =>
    list.map((o) => ({ key: o.orderId, label: `${o.orderNumber} · ${o.customerName ?? "Cliente"}`, phone: o.customerPhone, message: agencyReminderMessage(o, business) }));
  const keyRecipients = (list: LiquidationOrder[]): WhatsAppRecipient[] =>
    list.map((o) => ({ key: o.orderId, label: `${o.orderNumber} · ${o.customerName ?? "Cliente"}`, phone: o.customerPhone, message: pickupKeyMessage(o, business) }));

  const zones = g?.zones.map((z) => ZONE_LABELS[z] ?? z).join(", ");
  const typeInfo = g ? CHARGE_TYPE_INFO[g.chargeType] : null;
  const closedStatus = g && (g.status === "liquidado" || g.status === "incobrable");

  return (
    <>
      <Dialog open={!!guideId} onOpenChange={(value) => !value && close()}>
        <DialogContent className="flex max-h-[94vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
          {/* 1. Header */}
          <DialogHeader className="border-b bg-background p-5 pr-12">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <DialogTitle className="flex items-center gap-2 text-lg">💰 Gestión de Cobro — {g?.guideNumber ?? "…"}</DialogTitle>
                <DialogDescription className="mt-1">
                  {g
                    ? `${g.courierName} · ${zones || "Sin zona"} · ${g.counts.total} pedido${g.counts.total === 1 ? "" : "s"} · ${dayLabel(g.dispatchDate)}`
                    : "Cargando liquidación…"}
                </DialogDescription>
              </div>
              {g && (
                <div className="flex items-center gap-2">
                  <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_INFO[g.status].pill}`}>
                    {STATUS_INFO[g.status].label}
                    {g.sending && " ⚡"}
                  </span>
                  <Button size="sm" variant="outline" onClick={() => detail && downloadPdf(guideStatementPdfSpec(detail)).catch(() => toast.error("No se pudo generar el PDF"))}>
                    <FileText className="mr-1 h-4 w-4" /> PDF
                  </Button>
                </div>
              )}
            </div>
          </DialogHeader>

          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            {query.isLoading && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Cargando liquidación…
              </p>
            )}
            {query.isError && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                {liquidationErrorMessage(query.error, "No se pudo cargar la liquidación.")}{" "}
                <Button size="sm" variant="outline" onClick={() => query.refetch()}>
                  Reintentar
                </Button>
              </div>
            )}
            {g && detail && typeInfo && (
              <>
                {/* Avisos de configuración */}
                {(!detail.liquidation.courierRegistered || !detail.liquidation.hasRates) && (
                  <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
                    {!detail.liquidation.courierRegistered
                      ? "El courier de esta guía no está registrado en Couriers & Tarifas: no hay tarifas para calcular costos."
                      : "Este courier no tiene tarifas cargadas: los costos de entrega solo salen del costo de envío de cada pedido. Cárgalas en «⚙ Tarifas»."}
                  </p>
                )}
                {g.status === "incobrable" && (
                  <p className="rounded-lg border border-zinc-300 bg-zinc-100 px-4 py-3 text-sm dark:bg-zinc-500/10">
                    Guía declarada <strong>incobrable</strong>
                    {g.manualStatusNotes ? `: ${g.manualStatusNotes}` : ""}.
                  </p>
                )}
                {/* 2. En envío */}
                {g.counts.en_envio > 0 && (
                  <div className="rounded-lg border border-yellow-300 bg-yellow-50 px-4 py-3 text-sm text-yellow-900 dark:border-yellow-500/30 dark:bg-yellow-500/10 dark:text-yellow-200">
                    ⚡ <strong>{g.counts.en_envio}</strong> pedido{g.counts.en_envio === 1 ? "" : "s"} aún en estado EN ENVÍO. Actualiza desde Operaciones antes de liquidar.
                  </div>
                )}
                {/* 3. Flete saliente (B, o A con neto negativo) */}
                {direction === "negocio" && g.status !== "liquidado" && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 dark:border-blue-500/30 dark:bg-blue-500/10">
                    <div>
                      <p className="text-sm text-blue-800 dark:text-blue-200">💸 El negocio debe al courier</p>
                      <p className="text-2xl font-bold text-blue-700 dark:text-blue-300">{soles(Math.abs(g.saldo))}</p>
                    </div>
                    <Button className="bg-blue-600 text-white hover:bg-blue-700" onClick={() => formRef.current?.scrollIntoView({ behavior: "smooth" })}>
                      Registrar pago de flete
                    </Button>
                  </div>
                )}
                {/* 4. Agencia */}
                {agencyOrders.length > 0 && g.chargeType === "A" && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm dark:border-blue-500/30 dark:bg-blue-500/10">
                    <p className="text-blue-800 dark:text-blue-200">
                      🏪 <strong>{agencyOrders.length}</strong> pedido{agencyOrders.length === 1 ? "" : "s"} en agencia esperando recojo
                      {g.agencyExpiringSoon > 0 && <span className="font-semibold text-red-600"> · {g.agencyExpiringSoon} por vencer</span>}
                    </p>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => setTab("en_agencia")}>
                        Ver en agencia
                      </Button>
                      <Button
                        size="sm"
                        className="bg-emerald-600 text-white hover:bg-emerald-700"
                        onClick={() => sendWa("recordatorio_agencia", "Recordatorio de agencia", reminderRecipients(agencyOrders))}
                      >
                        Enviar WA recordatorio
                      </Button>
                    </div>
                  </div>
                )}
                {/* 5. Clave de recojo */}
                {keyOrders.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm dark:border-emerald-500/30 dark:bg-emerald-500/10">
                    <p className="text-emerald-800 dark:text-emerald-200">
                      🔑 {keyOrders.length === 1 ? "El cliente pagó al negocio." : `${keyOrders.length} clientes pagaron al negocio.`} Envíale la clave de recojo.
                    </p>
                    <Button
                      size="sm"
                      className="bg-emerald-600 text-white hover:bg-emerald-700"
                      onClick={() => sendWa("clave_recojo", "Clave de recojo", keyRecipients(keyOrders))}
                    >
                      Enviar clave por WA
                    </Button>
                  </div>
                )}

                {/* 6. Tipo de cobro */}
                <section className="space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Tipo de cobro {g.chargeTypeSource === "default" && <span className="normal-case">(por defecto de la guía)</span>}
                  </p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {(["A", "B", "C"] as ChargeType[]).map((t) => {
                      const info = CHARGE_TYPE_INFO[t];
                      const active = g.chargeType === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          disabled={busy === "type" || g.status === "incobrable"}
                          onClick={() => !active && changeType(t)}
                          className={`rounded-lg border p-3 text-left transition disabled:opacity-60 ${active ? "border-[#027778] bg-teal-50 ring-1 ring-[#027778] dark:bg-teal-500/10" : "hover:bg-muted/40"}`}
                        >
                          <p className="text-sm font-semibold">{info.label}</p>
                          <p className="mt-1 text-xs text-muted-foreground">{info.description}</p>
                        </button>
                      );
                    })}
                  </div>
                  {/* 7. Subtipo (A) */}
                  {g.chargeType === "A" && (
                    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/40 p-2">
                      {(["todo", "envio", "nada"] as CodSubtype[]).map((s) => (
                        <Button
                          key={s}
                          size="sm"
                          variant={g.codSubtype === s ? "default" : "ghost"}
                          className={`h-7 rounded-full px-3 text-xs ${g.codSubtype === s ? "bg-[#027778] text-white hover:bg-[#026263]" : ""}`}
                          disabled={busy === "type"}
                          onClick={() => g.codSubtype !== s && changeType("A", s)}
                        >
                          {COD_SUBTYPE_LABEL[s]}
                        </Button>
                      ))}
                      <label className="ml-auto flex items-center gap-2 text-xs">
                        <Switch
                          checked={g.collectDifference}
                          disabled={busy === "type"}
                          onCheckedChange={(checked) => changeType("A", g.codSubtype, checked)}
                          aria-label="Cobra solo la diferencia"
                        />
                        Cobra solo la diferencia (descontando adelantos)
                      </label>
                    </div>
                  )}
                </section>

                {/* 8. KPIs */}
                <section className="grid grid-cols-2 gap-2 md:grid-cols-5">
                  <Kpi label="COD bruto" value={g.chargeType === "A" ? soles(g.codBruto) : "—"} />
                  <Kpi label="Adelantos" value={g.chargeType === "A" && g.adelantos ? negSoles(g.adelantos) : "—"} tone="text-emerald-600 dark:text-emerald-400" />
                  <Kpi label="COD neto courier" value={g.chargeType === "A" ? soles(g.codNeto) : "—"} tone="text-amber-600 dark:text-amber-400" />
                  <Kpi label="Costos" value={g.costs.total ? negSoles(g.costs.total) : soles(0)} tone="text-red-600 dark:text-red-400" />
                  <Kpi
                    label={direction === "negocio" ? "Flete a pagar" : "Neto a cobrar"}
                    value={g.chargeType === "C" ? "—" : soles(Math.abs(g.saldo))}
                    tone={g.status === "liquidado" ? "text-emerald-600 dark:text-emerald-400" : direction === "negocio" ? "text-blue-600 dark:text-blue-400" : "text-emerald-600 dark:text-emerald-400"}
                  />
                </section>
                <p className="-mt-3 text-xs text-muted-foreground">
                  Neto {signedSoles(g.neto)} · Cobrado {signedSoles(g.cobrado)}
                  {g.pendingPayments !== 0 && ` · Por aprobar ${signedSoles(g.pendingPayments)}`}
                  {g.dueDate && ` · Vence ${dayLabel(g.dueDate)} (plazo ${detail.liquidation.paymentTermDays} d)`}
                  {g.overdueDays > 0 && <span className="font-semibold text-red-600"> · {g.overdueDays} d vencida</span>}
                </p>

                {/* 9. Pedidos */}
                <section className="space-y-2">
                  <div className="flex flex-wrap gap-1 border-b pb-2">
                    {ORDER_TABS.map((t) => {
                      const count = t.buckets ? orders.filter((o) => t.buckets!.includes(o.bucket)).length : orders.length;
                      return (
                        <Button
                          key={t.key}
                          size="sm"
                          variant={tab === t.key ? "default" : "ghost"}
                          className={`h-7 rounded-full px-3 text-xs ${tab === t.key ? "bg-[#027778] text-white hover:bg-[#026263]" : ""}`}
                          onClick={() => setTab(t.key)}
                        >
                          {t.label} <span className="ml-1 opacity-70">{count}</span>
                        </Button>
                      );
                    })}
                  </div>
                  <div className="divide-y rounded-lg border">
                    {tabOrders.map((o) => (
                      <OrderRowView
                        key={o.orderId}
                        o={o}
                        chargeType={g.chargeType}
                        busy={busy}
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
                            amount: { label: "Costo del retorno (S/)", initial: "" },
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
                        onKey={() => sendWa("clave_recojo", "Clave de recojo", keyRecipients([o]))}
                      />
                    ))}
                    {!tabOrders.length && <p className="p-6 text-center text-sm text-muted-foreground">Sin pedidos en esta pestaña.</p>}
                  </div>
                </section>

                {/* 10. Desglose */}
                <section className="rounded-lg border">
                  <button type="button" className="flex w-full items-center justify-between p-3 text-sm font-semibold" onClick={() => setShowBreakdown((v) => !v)}>
                    Desglose del cálculo
                    <ChevronDown className={`h-4 w-4 transition ${showBreakdown ? "rotate-180" : ""}`} />
                  </button>
                  {showBreakdown && (
                    <div className="space-y-1 border-t p-3 text-sm">
                      {g.chargeType === "A" && (
                        <>
                          <Line label="COD bruto (entregados)" value={soles(g.codBruto)} />
                          {g.adelantos > 0 && <Line label="Adelantos al negocio" value={negSoles(g.adelantos)} tone="text-emerald-600" />}
                          <Line label="COD neto courier" value={soles(g.codNeto)} strong />
                          <hr className="my-2" />
                        </>
                      )}
                      {detail.liquidation.costLines.map((l, i) => (
                        <Line
                          key={`${l.kind}-${l.orderId}-${i}`}
                          label={l.label}
                          value={l.amount < 0 ? `+${soles(-l.amount)}` : negSoles(l.amount)}
                          tone={l.kind === "entregaReasignada" ? "text-violet-600" : l.amount < 0 ? "text-emerald-600" : "text-red-600"}
                          hint={l.source === "sin_tarifa" ? "sin tarifa" : l.source === "pedido" ? "costo del pedido" : undefined}
                        />
                      ))}
                      {!detail.liquidation.costLines.length && <Line label="Sin costos" value={soles(0)} />}
                      <hr className="my-2" />
                      <Line label="NETO" value={signedSoles(g.neto)} tone="text-emerald-600" strong />
                      <Line label="Cobrado / pagado" value={signedSoles(g.cobrado)} />
                      <Line label="SALDO" value={signedSoles(g.saldo)} tone="text-amber-600" strong />
                    </div>
                  )}
                </section>

                {/* Cargos manuales */}
                <section className="space-y-2 rounded-lg border p-3">
                  <p className="text-sm font-semibold">Cargos y descuentos</p>
                  {detail.charges.map((c) => (
                    <div key={c.id} className={`flex flex-wrap items-center justify-between gap-2 text-sm ${c.voidedAt ? "opacity-50" : ""}`}>
                      <span>
                        <span className="mr-2 rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold">{CHARGE_KIND_LABEL[c.kind]}</span>
                        {c.concept}
                        {c.voidedAt && <span className="ml-2 text-xs">· anulado: {c.voidNotes}</span>}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className={`tabular-nums ${c.amount < 0 ? "text-emerald-600" : "text-red-600"}`}>{c.amount < 0 ? `+${soles(-c.amount)}` : negSoles(c.amount)}</span>
                        {!c.voidedAt && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-xs text-red-600"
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
                          </Button>
                        )}
                      </span>
                    </div>
                  ))}
                  {!closedStatus && (
                    <div className="grid gap-2 sm:grid-cols-[150px_120px_1fr_auto]">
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
                      <Button size="sm" variant="outline" className="h-8" disabled={busy === "charge"} onClick={addCharge}>
                        Agregar
                      </Button>
                    </div>
                  )}
                </section>

                {/* 11. Historial de pagos */}
                <section className="space-y-2">
                  <p className="text-sm font-semibold">Historial de pagos</p>
                  {detail.payments.map((p) => (
                    <div key={p.id} className="rounded-lg border p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex flex-wrap items-center gap-2">
                          <strong className="tabular-nums">{soles(p.amount)}</strong>
                          <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${METHOD_BADGE[p.method]}`}>{PAYMENT_METHOD_LABEL[p.method]}</span>
                          <span className="text-xs text-muted-foreground">{dayLabel(p.paymentDate)}</span>
                          {p.reference && <span className="text-xs text-muted-foreground">Op. {p.reference}</span>}
                          {p.batchId && <span className="rounded bg-muted px-1.5 py-0.5 text-[10px]">Pago conjunto</span>}
                        </span>
                        <span className="flex items-center gap-2">
                          {p.hasProof && (
                            <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => openProof(p.id)}>
                              <Paperclip className="mr-1 h-3 w-3" /> Comprobante
                            </Button>
                          )}
                          <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${PAYMENT_STATUS_INFO[p.status].badge}`}>{PAYMENT_STATUS_INFO[p.status].label}</span>
                        </span>
                      </div>
                      {p.observations && <p className="mt-1 text-xs text-muted-foreground">{p.observations}</p>}
                      {p.reviewNotes && <p className="mt-1 text-xs text-muted-foreground">Revisión: {p.reviewNotes}</p>}
                      {canApprove && (p.status === "PENDIENTE" || p.status === "APROBADO") && (
                        <div className="mt-2 flex justify-end gap-2">
                          {p.status === "PENDIENTE" ? (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs text-red-600"
                                onClick={() =>
                                  setPrompt({
                                    title: "Rechazar pago",
                                    confirmLabel: "Rechazar",
                                    minLength: 5,
                                    destructive: true,
                                    onConfirm: (note) => run("review", () => reviewPayment(companyId, guideId, p.id, { action: "reject", notes: note }), "Pago rechazado"),
                                  })
                                }
                              >
                                Rechazar
                              </Button>
                              <Button
                                size="sm"
                                className="h-7 bg-emerald-600 text-xs text-white hover:bg-emerald-700"
                                disabled={busy === "review"}
                                onClick={() => quiet("review", () => reviewPayment(companyId, guideId, p.id, { action: "approve" }), "Pago aprobado")}
                              >
                                Aprobar
                              </Button>
                            </>
                          ) : (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 text-xs text-red-600"
                              onClick={() =>
                                setPrompt({
                                  title: "Anular pago aprobado",
                                  description: "Úsalo para corregir un error. El pago queda en el historial como anulado.",
                                  confirmLabel: "Anular pago",
                                  minLength: 5,
                                  destructive: true,
                                  onConfirm: (note) => run("review", () => reviewPayment(companyId, guideId, p.id, { action: "void", notes: note }), "Pago anulado"),
                                })
                              }
                            >
                              Anular
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                  {!detail.payments.length && <p className="text-sm text-muted-foreground">Todavía no hay pagos registrados.</p>}
                </section>

                {/* 12. Nuevo pago */}
                <section ref={formRef} className="scroll-mt-4 space-y-3 rounded-lg border p-4">
                  {g.chargeType === "C" ? (
                    <div className="rounded-md bg-violet-50 px-3 py-2 text-sm text-violet-800 dark:bg-violet-500/10 dark:text-violet-200">
                      Guía prepagada: el flete se pagó al registrar el envío. Revisa los costos y confírmalos para cerrarla.
                      {g.costsConfirmedAt && <strong className="ml-1">Costos confirmados el {dateTimeLabel(g.costsConfirmedAt)}.</strong>}
                    </div>
                  ) : (
                    <>
                      <div
                        className={`rounded-md px-3 py-2 text-sm ${
                          direction === "courier"
                            ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200"
                            : "bg-blue-50 text-blue-800 dark:bg-blue-500/10 dark:text-blue-200"
                        }`}
                      >
                        {direction === "courier"
                          ? `El courier rinde al negocio. Saldo por registrar: ${soles(payable)}.`
                          : `El negocio le paga el flete al courier. Saldo por registrar: ${soles(payable)}.`}
                        {!canApprove && " Tu pago queda por aprobar por Finanzas."}
                      </div>
                      {g.status === "incobrable" ? (
                        <p className="text-sm text-muted-foreground">Reabre la guía para registrar pagos.</p>
                      ) : payable <= 0 ? (
                        <p className="text-sm text-muted-foreground">No hay saldo pendiente para registrar.</p>
                      ) : (
                        <div className="grid gap-3 md:grid-cols-2">
                          <div className="space-y-1">
                            <Label htmlFor="liq-amount">Monto (S/)</Label>
                            <Input id="liq-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
                          </div>
                          <div className="space-y-1">
                            <Label>Método</Label>
                            <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
                              <SelectTrigger aria-label="Método de pago">
                                <SelectValue placeholder="Elige el método" />
                              </SelectTrigger>
                              <SelectContent>
                                {methods.map((m) => (
                                  <SelectItem key={m} value={m}>
                                    {PAYMENT_METHOD_LABEL[m]}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor="liq-reference">Nº de operación</Label>
                            <Input id="liq-reference" maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} />
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor="liq-date">Fecha</Label>
                            <Input id="liq-date" type="date" max={limaToday()} value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
                          </div>
                          <div className="space-y-1 md:col-span-2">
                            <Label htmlFor="liq-proof">Comprobante (JPG, PNG, WebP o PDF · máx. 10 MB)</Label>
                            <Input
                              id="liq-proof"
                              ref={fileRef}
                              type="file"
                              accept="image/jpeg,image/png,image/webp,application/pdf"
                              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                            />
                          </div>
                          <div className="space-y-1 md:col-span-2">
                            <Label htmlFor="liq-observations">Observaciones</Label>
                            <Textarea id="liq-observations" maxLength={400} rows={2} value={observations} onChange={(e) => setObservations(e.target.value)} />
                            <p className="text-right text-[11px] text-muted-foreground">{observations.length}/400</p>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </section>

                {/* Más acciones e historial */}
                <section className="flex flex-wrap items-center gap-2">
                  {canApprove && g.chargeType !== "C" && g.status !== "incobrable" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-zinc-700"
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
                    <Button size="sm" variant="outline" onClick={() => quiet("status", () => setLiquidationStatus(companyId, guideId, { action: "reabrir" }), "Guía reabierta")}>
                      Reabrir guía
                    </Button>
                  )}
                  {g.chargeType === "C" && g.costsConfirmedAt && canApprove && (
                    <Button size="sm" variant="outline" onClick={() => quiet("status", () => setLiquidationStatus(companyId, guideId, { action: "desconfirmar_costos" }), "Confirmación quitada")}>
                      Quitar confirmación de costos
                    </Button>
                  )}
                  {direction === "courier" && g.saldo > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-emerald-700"
                      onClick={() =>
                        sendWa("cobro_courier", "Cobro al courier", [
                          { key: g.courierKey, label: g.courierName, phone: g.courierPhone, message: guideChargeMessage(g, business) },
                        ])
                      }
                    >
                      📲 WhatsApp de cobro
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" className="ml-auto text-xs" onClick={() => setShowEvents((v) => !v)}>
                    {showEvents ? "Ocultar historial" : `Historial de cambios (${detail.events.length})`}
                  </Button>
                </section>
                {showEvents && (
                  <ul className="space-y-1 rounded-lg border p-3 text-xs">
                    {detail.events.map((e) => (
                      <li key={e.id} className="flex justify-between gap-2">
                        <span>{EVENT_LABEL[e.eventType] ?? e.eventType}</span>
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
          <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-background p-4">
            <Button variant="outline" disabled={!detail} onClick={() => detail && downloadPdf(guideStatementPdfSpec(detail)).catch(() => toast.error("No se pudo generar el PDF"))}>
              <FileText className="mr-1 h-4 w-4" /> Exportar PDF
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={close}>
                Cancelar
              </Button>
              {g?.chargeType === "C" ? (
                !g.costsConfirmedAt && (
                  <Button
                    className="bg-violet-600 text-white hover:bg-violet-700"
                    disabled={busy === "status"}
                    onClick={() => quiet("status", () => setLiquidationStatus(companyId, guideId, { action: "confirmar_costos" }), "Costos confirmados")}
                  >
                    Confirmar costos
                  </Button>
                )
              ) : (
                <Button
                  className="bg-[#027778] text-white hover:bg-[#026263]"
                  disabled={!g || !method || payable <= 0 || g.status === "incobrable" || busy === "payment"}
                  onClick={submitPayment}
                >
                  {busy === "payment" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                  {direction === "negocio" ? "Registrar pago de flete" : "Registrar pago"}
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <NotePrompt config={prompt} onClose={() => setPrompt(null)} />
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
        description={wa?.kind === "cobro_courier" ? "Revisa el monto antes de enviarlo." : "Se abre un chat por cliente. Queda registrado en el historial de la guía."}
        recipients={wa?.recipients ?? []}
        onClose={() => setWa(null)}
        onSent={logWa}
      />
    </>
  );
}

function Line({ label, value, tone, strong, hint }: { label: string; value: string; tone?: string; strong?: boolean; hint?: string }) {
  return (
    <div className={`flex justify-between gap-2 ${strong ? "font-semibold" : ""}`}>
      <span>
        {label}
        {hint && <span className="ml-1 text-[11px] text-muted-foreground">({hint})</span>}
      </span>
      <span className={`tabular-nums ${tone ?? ""}`}>{value}</span>
    </div>
  );
}

function OrderRowView({
  o,
  chargeType,
  busy,
  onReassign,
  onPickedUp,
  onReturn,
  onReturned,
  onRemind,
  onKey,
}: {
  o: LiquidationOrder;
  chargeType: ChargeType;
  busy: string | null;
  onReassign: () => void;
  onPickedUp: () => void;
  onReturn: () => void;
  onReturned: () => void;
  onRemind: () => void;
  onKey: () => void;
}) {
  const bucket = BUCKET_INFO[o.bucket];
  const check = o.bucket === "entregado" ? "bg-emerald-500 text-white" : o.bucket === "reasignado" ? "bg-violet-500 text-white" : "border bg-background";
  const agencyDays = o.agency?.days ?? null;
  const tone = agencyTone(agencyDays);
  const disabled = busy === "order";
  return (
    <div className="flex flex-wrap items-center gap-3 p-3 text-sm">
      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] ${check}`} aria-hidden>
        {o.bucket === "entregado" ? "✓" : o.bucket === "reasignado" ? "🔄" : ""}
      </span>
      <div className="min-w-[180px] flex-1">
        <p className="font-semibold">
          {o.orderNumber} <span className="font-normal text-muted-foreground">· {o.customerName ?? "—"}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          {orderPlace(o)}
          {o.agencyName && ` · Agencia ${o.agencyName}`}
          {o.reassignedTo && <span className="text-violet-600"> · 🔄 Reasignado → {o.reassignedTo.orderNumber}</span>}
          {o.reassignedFrom && <span className="text-violet-600"> · 🔄 Reemplaza a {o.reassignedFrom.orderNumber}</span>}
          {o.pickupKeySentAt && <span className="text-emerald-600"> · 🔑 Clave enviada</span>}
        </p>
        {o.agency && (
          <div className="mt-1 flex items-center gap-2">
            <div className="h-1.5 w-32 overflow-hidden rounded-full bg-muted">
              <div className={`h-full ${BAR_COLOR[tone]}`} style={{ width: `${Math.min(100, ((agencyDays ?? 0) / 30) * 100)}%` }} />
            </div>
            <span className={`text-[11px] font-semibold ${tone === "red" ? "text-red-600" : tone === "amber" ? "text-amber-600" : "text-emerald-600"}`}>
              {agencyDays ?? 0}d/30d{o.agency.expired ? " · vencido en agencia" : o.agency.deadline ? ` · vence ${dayLabel(o.agency.deadline)}` : ""}
            </span>
          </div>
        )}
      </div>
      <div className="text-right text-xs">
        {o.paidToBusiness > 0 && <p className="text-emerald-600">Adelanto {soles(o.paidToBusiness)}</p>}
        {chargeType === "A" && o.cobrar > 0 ? (
          <p className="text-sm font-semibold tabular-nums">A cobrar {soles(o.cobrar)}</p>
        ) : (
          <p className="text-sm tabular-nums text-muted-foreground">Total {soles(o.total)}</p>
        )}
        {(o.deliveryCost > 0 || o.failedCost > 0 || o.returnCost > 0) && (
          <p className="text-red-600">Costo {negSoles(o.deliveryCost + o.failedCost + o.returnCost + o.commission)}</p>
        )}
        {o.deliveryCostSource === "sin_tarifa" && <p className="text-amber-600">Sin tarifa</p>}
      </div>
      <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${bucket.tag}`}>
        {bucket.label}
        {o.returnStatus === "EN_RETORNO" && " · en camino"}
        {o.returnStatus === "DEVUELTO" && " · recibido"}
      </span>
      <div className="flex flex-wrap justify-end gap-1">
        {o.bucket === "fallido" && (
          <Button size="sm" variant="outline" className="h-7 border-violet-200 px-2 text-xs text-violet-700" onClick={onReassign}>
            🔄 Reasignar
          </Button>
        )}
        {o.bucket === "en_agencia" && (
          <>
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={disabled} onClick={onPickedUp}>
              Recogido
            </Button>
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={disabled} onClick={onReturn}>
              Iniciar retorno
            </Button>
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-emerald-700" onClick={onRemind}>
              WA
            </Button>
          </>
        )}
        {o.bucket === "fallido" && !o.returnStatus && (
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={disabled} onClick={onReturn}>
            Iniciar retorno
          </Button>
        )}
        {o.returnStatus === "EN_RETORNO" && (
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={disabled} onClick={onReturned}>
            Llegó al almacén
          </Button>
        )}
        {o.shippingKey && (o.bucket === "en_agencia" || o.bucket === "en_envio") && (
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-emerald-700" onClick={onKey}>
            🔑 Clave
          </Button>
        )}
      </div>
    </div>
  );
}
