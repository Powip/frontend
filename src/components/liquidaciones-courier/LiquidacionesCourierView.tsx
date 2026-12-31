"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText, Loader2, RefreshCcw, Search, Settings2, Truck } from "lucide-react";
import { toast } from "sonner";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { usePdfDownload, useReportAuthor } from "@/hooks/usePdfDownload";
import { fleteShalomNoticeKey } from "@/components/liquidaciones-courier/FleteShalomNotice";
import {
  getLiquidationDetail,
  getLiquidationOverview,
  liquidationErrorMessage,
  logWhatsapp,
  type ChargeType,
  type CourierSummary,
  type GuideLiquidation,
} from "@/services/courierLiquidationsService";
import { BatchPaymentDialog } from "./BatchPaymentDialog";
import { cardSelection, cardTotal, KPI_CARDS, sameCard, type CardKey, type KpiKey } from "./cardFilter";
import { CourierProCard } from "./CourierProCard";
import { GuidesTable } from "./GuidesTable";
import { PickupNotice, payFreights, plural } from "@/components/guides-v23/pickupKeys";
import { useCanExportGuides } from "@/components/guides-v23/useCanExportGuides";
import { LiquidationModal, type LiquidationFocus } from "./LiquidationModal";
import { guidesSummaryPdfSpec, guidesWorkbookSpec } from "./liquidationExports";
import {
  addDays,
  agencyReminderMessage,
  CHARGE_TYPE_INFO,
  courierChargeMessage,
  courierOwed,
  dayLabel,
  guideChargeMessage,
  guideContactMessage,
  limaToday,
  paymentDirection,
  soles,
} from "./liquidationFormat";
import { WhatsAppMessageModal, type WhatsAppRecipient } from "./WhatsAppMessageModal";

// Estructura y estilos de liqui.html: KPIs, barra de tipo, filtros, cards por courier y tabla con pestañas.
export type Preset = "semana" | "mes" | "ultimo_mes" | "custom";
const PRESETS: Array<{ key: Preset; label: string }> = [
  { key: "semana", label: "Esta semana" },
  { key: "mes", label: "Este mes" },
  { key: "ultimo_mes", label: "Último mes" },
  { key: "custom", label: "Personalizado" },
];
type TableTab = "todas" | "agencia" | "pendientes" | "vencidas" | "liquidadas" | "incobrables" | "flete";
const TABLE_TABS: Array<{ key: TableTab; label: string; match: (g: GuideLiquidation) => boolean }> = [
  { key: "todas", label: "Todas", match: () => true },
  { key: "agencia", label: "En agencia", match: (g) => g.counts.en_agencia > 0 },
  { key: "pendientes", label: "Pendientes", match: (g) => ["pendiente", "pago_parcial", "en_agencia", "vencido"].includes(g.status) },
  { key: "vencidas", label: "Vencidas", match: (g) => g.status === "vencido" },
  { key: "liquidadas", label: "Liquidadas", match: (g) => g.status === "liquidado" || g.status === "sin_cod" },
  { key: "incobrables", label: "Incobrables", match: (g) => g.status === "incobrable" },
  // Caso Dealer: guías con pedidos «paga el cliente» que faltan confirmar en la página de Shalom.
  { key: "flete", label: "Falta confirmar en Shalom", match: (g) => (g.fleteSinConfirmar ?? 0) > 0 },
];
const CLOSED_STATUSES = ["liquidado", "sin_cod", "incobrable"];
/** Máximo de guías por pago conjunto que acepta ms-courier. */
const MAX_BATCH_GUIDES = 100;
const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const BOX = "rounded-[9px] border border-border bg-card";
const PILL = "whitespace-nowrap rounded-full border-[1.5px] px-3 py-[5px] text-[11px] font-medium transition-colors";
const PILL_ON = "border-[#027778] bg-[#027778] text-white";
const PILL_OFF = "border-border bg-card text-muted-foreground hover:text-foreground";
const BTN_EXPORT =
  "inline-flex items-center gap-1.5 rounded-[7px] border border-border bg-card px-3 py-1.5 text-xs text-foreground/80 transition-colors hover:border-[#027778] hover:text-[#027778] disabled:opacity-50";

/** Rango de fechas (días Lima) del período elegido. */
export function presetRange(preset: Preset, today: string, custom: { from: string; to: string }): { from: string; to: string } {
  if (preset === "custom") return custom;
  if (preset === "semana") {
    const dow = new Date(`${today}T00:00:00.000Z`).getUTCDay();
    return { from: addDays(today, -((dow + 6) % 7)), to: today };
  }
  if (preset === "mes") return { from: `${today.slice(0, 7)}-01`, to: today };
  const firstThis = `${today.slice(0, 7)}-01`;
  const lastPrev = addDays(firstThis, -1);
  return { from: `${lastPrev.slice(0, 7)}-01`, to: lastPrev };
}

interface KpiProps {
  value: string;
  sub: string;
  accent: string;
  tone: string;
  label: string;
  formula: string;
  active: boolean;
  /** Sin onClick (ms-courier sin detalle) la tarjeta solo informa. */
  onClick?: () => void;
  extra?: ReactNode;
}

function Kpi({ label, value, sub, formula, accent, tone, active, onClick, extra }: KpiProps) {
  const body = (
    <>
      <span className="mb-[3px] block text-[10px] uppercase tracking-[.04em] text-muted-foreground">{label}</span>
      <span className={`block text-lg font-bold tabular-nums ${tone}`}>{value}</span>
      <span className="mt-0.5 block text-[10px] text-muted-foreground">{sub}</span>
      <span className="mt-1.5 block border-t border-border/60 pt-1.5 text-[10px] leading-snug text-muted-foreground">{formula}</span>
    </>
  );
  return (
    <div className={`flex flex-col rounded-[10px] border border-t-[3px] bg-card ${active ? "border-[#027778] ring-1 ring-[#027778]" : "border-border"} ${accent}`}>
      {onClick ? (
        <button
          type="button"
          aria-pressed={active}
          title={active ? "Quitar filtro" : "Ver las guías de este monto"}
          className="flex flex-1 flex-col items-stretch justify-start rounded-[7px] px-3.5 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-[#027778]"
          onClick={onClick}
        >
          {body}
        </button>
      ) : (
        <div className="px-3.5 py-3">{body}</div>
      )}
      {extra}
    </div>
  );
}

/** Alertas internas de la spec (§3 y §5.1): rechazados para reasignar y pedidos por vencer en agencia, con acceso a su guía. */
function Alerts({ guides, onOpen }: { guides: GuideLiquidation[]; onOpen: (g: GuideLiquidation, focus: "agency" | "rejected" | "flete") => void }) {
  const open = guides.filter((g) => !CLOSED_STATUSES.includes(g.status));
  const rejected = open.filter((g) => g.counts.fallido > 0);
  const expiring = guides.filter((g) => g.agencyExpiringSoon > 0 && g.status !== "incobrable").sort((a, b) => (b.maxAgencyDays ?? 0) - (a.maxAgencyDays ?? 0));
  const fleteSinConfirmar = guides.filter((g) => (g.fleteSinConfirmar ?? 0) > 0);
  const rows = [
    {
      key: "flete" as const,
      icon: "📦",
      tone: "border-[#fde68a] bg-[#fffbeb] text-[#92400e] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200",
      guides: fleteSinConfirmar,
      count: (g: GuideLiquidation) => g.fleteSinConfirmar ?? 0,
      text: (n: number) =>
        `${plural(n, "pedido «paga el cliente» falta confirmar en Shalom", "pedidos «paga el cliente» faltan confirmar en Shalom")}: su flete se sigue descontando`,
    },
    {
      key: "rejected" as const,
      icon: "⚠",
      tone: "border-[#fde68a] bg-[#fffbeb] text-[#92400e] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200",
      guides: rejected,
      count: (g: GuideLiquidation) => g.counts.fallido,
      text: (n: number) => plural(n, "pedido rechazado disponible para reasignar", "pedidos rechazados disponibles para reasignar"),
    },
    {
      key: "agency" as const,
      icon: "🏪",
      tone: "border-[#bfdbfe] bg-[#eff6ff] text-[#1e40af] dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200",
      guides: expiring,
      count: (g: GuideLiquidation) => g.agencyExpiringSoon,
      text: (n: number) => `${plural(n, "pedido en agencia por vencer o ya vencido", "pedidos en agencia por vencer o ya vencidos")} (desde el día 25)`,
    },
  ].filter((r) => r.guides.length);
  if (!rows.length) return null;
  return (
    <div role="status" aria-label="Alertas de liquidaciones" className="mb-3.5 space-y-1.5">
      {rows.map((r) => (
        <div key={r.key} className={`flex flex-wrap items-center gap-1.5 rounded-[9px] border px-3.5 py-2 text-[12px] ${r.tone}`}>
          <span aria-hidden>{r.icon}</span>
          <span className="mr-1 font-semibold">{r.text(r.guides.reduce((s, g) => s + r.count(g), 0))}</span>
          {r.guides.slice(0, 4).map((g) => (
            <button
              key={g.guideId}
              type="button"
              className="rounded-full border border-current bg-card px-2 py-0.5 text-[11px] font-medium hover:opacity-80"
              onClick={() => onOpen(g, r.key)}
            >
              {g.guideNumber} · {r.count(g)}
            </button>
          ))}
          {r.guides.length > 4 && <span className="text-[11px]">y {plural(r.guides.length - 4, "guía más", "guías más")}</span>}
        </div>
      ))}
    </div>
  );
}

// FEAT-39 T5: con los 2 KPIs nuevos la fila pasa de 5 a 7 (en pantallas medianas, en dos filas).
const KPI_GRID: Record<number, string> = {
  5: "lg:grid-cols-5",
  6: "lg:grid-cols-3 2xl:grid-cols-6",
  7: "lg:grid-cols-4 2xl:grid-cols-7",
};

export interface LiquidacionesCourierViewProps {
  companyId: string;
  /** FEAT-39 T5: ver costo, margen e historial por pedido (Finanzas o VIEW_SHIPPING_COSTS). */
  canSeeShippingCosts?: boolean;
  /** FEAT-39 T5: editar costo e intentos fallidos (permiso de liquidaciones). */
  canEditShippingCosts?: boolean;
}

/** FEAT-36 v3 — Liquidaciones COD por courier (liquidación neta por guía). Se usa en /operaciones/liquidaciones. */
export function LiquidacionesCourierView({ companyId, canSeeShippingCosts = false, canEditShippingCosts = false }: LiquidacionesCourierViewProps) {
  const { auth } = useAuth();
  const router = useRouter();
  const business = auth?.company?.name ?? "Tu negocio";
  const author = useReportAuthor();
  const downloadPdf = usePdfDownload();
  const queryClient = useQueryClient();
  const today = limaToday();

  const [preset, setPreset] = useState<Preset>("semana");
  const [custom, setCustom] = useState({ from: addDays(today, -29), to: today });
  const period = presetRange(preset, today, custom);
  const [type, setType] = useState<ChargeType | "all">("all");
  const [courier, setCourier] = useState<string>("all");
  // FEAT-39 T6 (6.10): «Liquidar →» de Guías activas llega con ?guia=<N°> y abre la tabla buscando esa guía.
  const searchParams = useSearchParams();
  const [search, setSearch] = useState(() => searchParams?.get("guia")?.trim() ?? "");
  // Aviso «Falta confirmar en Shalom» (en todas las pantallas) llega con ?tab=flete y abre esa pestaña.
  const tabParam: TableTab | null = searchParams?.get("tab") === "flete" ? "flete" : null;
  const [tab, setTab] = useState<TableTab>(tabParam ?? "todas");
  const [seenTabParam, setSeenTabParam] = useState(tabParam);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<{ guideId: string; focus?: LiquidationFocus } | null>(null);
  const [wa, setWa] = useState<{
    kind: "cobro_courier" | "recordatorio_agencia";
    title: string;
    courierKey: string;
    guideId?: string;
    recipients: WhatsAppRecipient[];
  } | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  // Pago conjunto desde la tarjeta de un courier: sus guías vencidas, sin tocar lo marcado en la tabla.
  const [batchCourier, setBatchCourier] = useState<string | null>(null);
  // Tarjeta de monto tocada: la tabla muestra las guías que la forman.
  const [card, setCard] = useState<CardKey | null>(null);
  if (tabParam !== seenTabParam) {
    // Ya en la página, otro clic en el aviso cambia la URL: se abre la pestaña sin filtros de tarjeta.
    setSeenTabParam(tabParam);
    if (tabParam) {
      setTab(tabParam);
      setCard(null);
    }
  }
  const tableRef = useRef<HTMLDivElement>(null);

  const validCustom = preset !== "custom" || (!!custom.from && !!custom.to && custom.from <= custom.to);
  const query = useQuery({
    queryKey: ["courier-liquidations", companyId, "overview", period.from, period.to],
    queryFn: ({ signal }) => getLiquidationOverview(companyId, { from: period.from, to: period.to }, signal),
    enabled: validCustom,
    placeholderData: (previous) => previous,
  });
  const data = query.data;
  const refresh = () => {
    // El aviso global de «Falta confirmar en Shalom» se recalcula junto con la tabla.
    void queryClient.invalidateQueries({ queryKey: fleteShalomNoticeKey(companyId) });
    return queryClient.invalidateQueries({ queryKey: ["courier-liquidations", companyId, "overview"] });
  };

  const allGuides = useMemo(() => [...(data?.guides ?? []), ...(data?.otherGuides ?? [])], [data]);
  const picked = data && card ? cardSelection(data, card) : null;
  const needle = search.trim().toLowerCase();
  const matchesFilters = (g: GuideLiquidation) =>
    (type === "all" || g.chargeType === type) &&
    (courier === "all" || g.courierKey === courier) &&
    (!needle || g.guideNumber.toLowerCase().includes(needle) || g.courierName.toLowerCase().includes(needle));
  const inPeriod = (data?.guides ?? []).filter(matchesFilters);
  const filtered = picked ? allGuides.filter((g) => picked.amounts.has(g.guideId) && matchesFilters(g)) : inPeriod;
  const tabGuides = filtered.filter(TABLE_TABS.find((t) => t.key === tab)!.match);
  // Una guía que se cerró o salió de la lista deja de contar para el pago conjunto.
  const selectedGuides = allGuides.filter((g) => selected.has(g.guideId) && g.chargeType !== "C" && !CLOSED_STATUSES.includes(g.status));
  const overdueOf = (courierKey: string) =>
    allGuides
      .filter((g) => g.courierKey === courierKey && g.status === "vencido" && courierOwed(g) > 0)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(0, MAX_BATCH_GUIDES);
  const courierOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of data?.guides ?? []) map.set(g.courierKey, g.courierName);
    for (const c of data?.couriers ?? []) map.set(c.courierKey, c.courierName);
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [data]);
  let pendingTotal = 0;
  let freightTotal = 0;
  for (const g of tabGuides) {
    if (g.status === "incobrable") continue;
    const direction = paymentDirection(g);
    if (direction === "courier" && g.saldo > 0) pendingTotal += g.saldo;
    if (direction === "negocio" && g.saldo < 0) freightTotal -= g.saldo;
  }

  const toggle = (guideId: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(guideId)) next.delete(guideId);
      else next.add(guideId);
      return next;
    });
  const toggleAll = (checked: boolean) =>
    setSelected(
      checked
        ? new Set(tabGuides.filter((g) => g.chargeType !== "C" && !CLOSED_STATUSES.includes(g.status)).map((g) => g.guideId))
        : new Set(),
    );

  // Pago conjunto neto: desde lo marcado, suma todas las guías de ese courier y esa fecha (cobros y fletes juntos).
  const sameDayKeys = new Set(selectedGuides.map((g) => `${g.courierKey}|${g.dispatchDate}`));
  const sameDayGuides = allGuides.filter(
    (g) => g.chargeType !== "C" && !CLOSED_STATUSES.includes(g.status) && sameDayKeys.has(`${g.courierKey}|${g.dispatchDate}`),
  );
  const pickSameDay = () =>
    setSelected((current) => {
      // Lo ya marcado va primero; se completa con las del día hasta el máximo del pago conjunto.
      const next = new Set(current);
      for (const g of sameDayGuides) if (next.size < MAX_BATCH_GUIDES) next.add(g.guideId);
      return next;
    });

  const chargeCourier = (c: CourierSummary) =>
    setWa({
      kind: "cobro_courier",
      title: `Cobro al courier — ${c.courierName}`,
      courierKey: c.courierKey,
      recipients: [{ key: c.courierKey, label: c.courierName, phone: c.phone, message: courierChargeMessage(c, business) }],
    });
  const chargeGuide = (g: GuideLiquidation) =>
    setWa({
      kind: "cobro_courier",
      title: `Cobro al courier — ${g.courierName}`,
      courierKey: g.courierKey,
      guideId: g.guideId,
      recipients: [{ key: g.courierKey, label: `${g.courierName} · ${g.guideNumber}`, phone: g.courierPhone, message: guideChargeMessage(g, business) }],
    });

  const registerCourier = (courierKey: string) => {
    const list = overdueOf(courierKey);
    if (list.length === 1) return setOpen({ guideId: list[0].guideId, focus: "payment" });
    setBatchCourier(courierKey);
    setBatchOpen(true);
  };

  const whatsappGuide = async (g: GuideLiquidation) => {
    if (g.counts.en_agencia > 0) {
      try {
        const detail = await queryClient.fetchQuery({
          queryKey: ["courier-liquidations", companyId, "detail", g.guideId],
          queryFn: ({ signal }) => getLiquidationDetail(companyId, g.guideId, signal),
        });
        const recipients = detail.orders
          .filter((o) => o.bucket === "en_agencia")
          .map((o) => ({ key: o.orderId, label: `${o.orderNumber} · ${o.customerName ?? "Cliente"}`, phone: o.customerPhone, message: agencyReminderMessage(o, business) }));
        if (recipients.length)
          return setWa({ kind: "recordatorio_agencia", title: `Recordatorio de agencia — ${g.guideNumber}`, courierKey: g.courierKey, guideId: g.guideId, recipients });
      } catch (error) {
        toast.error(liquidationErrorMessage(error, "No se pudieron cargar los pedidos de la guía."));
        return;
      }
    }
    if (courierOwed(g) > 0) return chargeGuide(g);
    setWa({
      kind: "cobro_courier",
      title: `Mensaje al courier — ${g.courierName}`,
      courierKey: g.courierKey,
      guideId: g.guideId,
      recipients: [{ key: g.courierKey, label: `${g.courierName} · ${g.guideNumber}`, phone: g.courierPhone, message: guideContactMessage(g, business) }],
    });
  };

  const filterRows = (): Array<[string, string]> => [
    ["Período", `${dayLabel(period.from)} al ${dayLabel(period.to)} (más las abiertas de los últimos 60 días)`],
    ["Tipo", type === "all" ? "Todos" : CHARGE_TYPE_INFO[type].short],
    ["Courier", courier === "all" ? "Todos" : (courierOptions.find(([key]) => key === courier)?.[1] ?? courier)],
    ["Pestaña", TABLE_TABS.find((t) => t.key === tab)!.label],
    ["Búsqueda", search.trim() || "—"],
    ...(picked ? [["Tarjeta", picked.label] as [string, string]] : []),
  ];
  const canExport = useCanExportGuides();
  const readyFreights = data?.clavesYFletes?.fletesListos.orderIds ?? [];
  const [payingFreights, setPayingFreights] = useState(false);
  const payReady = async () => {
    setPayingFreights(true);
    if (await payFreights(companyId, readyFreights)) {
      refresh();
      queryClient.invalidateQueries({ queryKey: ["courier-liquidations", companyId, "detail"] });
    }
    setPayingFreights(false);
  };
  // FEAT-43 T3: couriers que dejan en Shalom y los que no cobran nada al cliente (ninguna guía tipo A).
  const dropsAtShalom = new Set((data?.couriers ?? []).filter((c) => c.dejaEnShalom).map((c) => c.courierKey));
  const businessCollects = (key: string) => {
    const own = data?.clavesYFletes ? data.guides.filter((g) => g.courierKey === key) : [];
    return own.length > 0 && own.every((g) => g.chargeType !== "A");
  };
  const exportExcel = async () => {
    try {
      const { buildReportWorkbook, downloadWorkbook } = await import("@/lib/reports/excel");
      await downloadWorkbook(buildReportWorkbook(guidesWorkbookSpec(tabGuides, filterRows(), author, { canSeeShippingCosts, card: picked })), `liquidaciones-courier-${period.from}-${period.to}`);
    } catch {
      toast.error("No se pudo generar el Excel");
    }
  };
  const exportPdf = () =>
    downloadPdf(guidesSummaryPdfSpec(tabGuides, data?.couriers ?? [], period)).catch(() => toast.error("No se pudo generar el PDF"));

  const toggleCard = (next: CardKey) => {
    if (sameCard(card, next)) return setCard(null);
    // Se limpian los demás filtros para que se vean todas las guías del monto.
    setCard(next);
    setType("all");
    setCourier("all");
    setSearch("");
    setTab("todas");
    requestAnimationFrame(() => tableRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }));
  };
  const kpiCard = (kpi: KpiKey) => ({
    label: KPI_CARDS[kpi].label,
    formula: KPI_CARDS[kpi].formula,
    active: card?.kind === "kpi" && card.kpi === kpi,
    onClick: data?.kpis[kpi]?.detalle ? () => toggleCard({ kind: "kpi", kpi }) : undefined,
  });

  const k = data?.kpis;
  const monthLabel = k ? `${MONTHS[Number(k.liquidadoMes.month.slice(5, 7)) - 1] ?? ""} ${k.liquidadoMes.month.slice(0, 4)}` : "";
  const overdueCouriers = (data?.couriers ?? []).filter((c) => c.estadoGeneral === "vencido");
  const overdueSub = !k
    ? ""
    : !k.vencido.guides
      ? "Nada vencido"
      : overdueCouriers.length === 1
        ? `${overdueCouriers[0].courierName} · ${overdueCouriers[0].maxOverdueDays} días sin rendir`
        : `${k.vencido.guides} guía(s) · hasta ${k.vencido.maxDays} días sin rendir`;
  // FEAT-39 T5 R7 (ausentes si responde un ms-courier anterior).
  const pendingCosts = k?.costosPendientes;
  const netToCollect = k?.netoPorCobrar;
  const kpiCount = 5 + (pendingCosts ? 1 : 0) + (netToCollect ? 1 : 0);

  return (
    <div className="animate-in fade-in pb-12 text-[13px] duration-300">
      {query.isError && !data && (
        <div className={`${BOX} mb-3 flex flex-wrap items-center justify-between gap-3 border-red-200 p-4 text-sm text-red-700`}>
          {liquidationErrorMessage(query.error, "No se pudieron cargar las liquidaciones.")}
          <Button variant="outline" size="sm" onClick={() => query.refetch()}>
            Reintentar
          </Button>
        </div>
      )}

      {/* KPIs */}
      <div className={`mb-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 ${KPI_GRID[kpiCount]}`}>
        <Kpi
          {...kpiCard("codPendiente")}
          extra={
            k?.fletePorPagar.detalle && k.fletePorPagar.amount > 0 ? (
              <button
                type="button"
                aria-pressed={card?.kind === "kpi" && card.kpi === "fletePorPagar"}
                className="border-t border-border/60 px-3.5 py-1.5 text-left text-[10px] font-semibold text-[#0369a1] hover:underline dark:text-sky-300"
                onClick={() => toggleCard({ kind: "kpi", kpi: "fletePorPagar" })}
              >
                Ver flete por pagar {soles(k.fletePorPagar.amount)} →
              </button>
            ) : null
          }
          value={k ? soles(k.codPendiente.amount) : "…"}
          sub={k ? `${k.codPendiente.couriers} courier(s) · ${k.codPendiente.guides} guía(s)${k.fletePorPagar.amount ? ` · flete ${soles(k.fletePorPagar.amount)}` : ""}` : ""}
          accent="border-t-[#f59e0b]"
          tone="text-[#d97706] dark:text-amber-400"
        />
        {pendingCosts && (
          <Kpi
            {...kpiCard("costosPendientes")}
            value={soles(pendingCosts.monto)}
            sub={pendingCosts.faltanTarifas ? plural(pendingCosts.faltanTarifas, "guía con faltantes", "guías con faltantes") : "calculados con la tarifa"}
            accent="border-t-[#ef4444]"
            tone="text-[#dc2626] dark:text-red-400"
          />
        )}
        {netToCollect && (
          <Kpi
            {...kpiCard("netoPorCobrar")}
            value={soles(netToCollect.monto)}
            sub={plural(netToCollect.guias, "guía", "guías")}
            accent="border-t-[#027778]"
            tone="text-foreground"
          />
        )}
        <Kpi
          {...kpiCard("enAgencia")}
          value={k ? soles(k.enAgencia.amount) : "…"}
          sub={k ? `${k.enAgencia.orders} pedido(s) ≤30d${k.enAgencia.expiringSoon ? ` · ${k.enAgencia.expiringSoon} por vencer` : ""}` : ""}
          accent="border-t-[#3b82f6]"
          tone="text-[#3b82f6]"
        />
        <Kpi {...kpiCard("vencido")} value={k ? soles(k.vencido.amount) : "…"} sub={overdueSub} accent="border-t-[#ef4444]" tone="text-[#dc2626] dark:text-red-400" />
        <Kpi
          {...kpiCard("liquidadoMes")}
          value={k ? soles(k.liquidadoMes.amount) : "…"}
          sub={k ? `${k.liquidadoMes.guides !== undefined ? `${k.liquidadoMes.guides} guía(s) · ` : ""}${monthLabel}` : ""}
          accent="border-t-[#22c55e]"
          tone="text-[#15803d] dark:text-emerald-400"
        />
        <Kpi
          {...kpiCard("reasignados")}
          value={k ? String(k.reasignados.active) : "…"}
          sub={k ? `En camino al nuevo cliente${k.reasignados.delivered ? ` · ${k.reasignados.delivered} entregado(s)` : ""}` : ""}
          accent="border-t-[#8b5cf6]"
          tone="text-[#7c3aed] dark:text-violet-400"
        />
      </div>

      {data?.clavesYFletes && (
        <div className="mb-[11px]">
          <PickupNotice
            testId="fletes-listos"
            title={`Tus clientes te deben ${soles(data.clavesYFletes.clientesDeben)} y tienes ${plural(readyFreights.length, "flete listo", "fletes listos")} para pagar${readyFreights.length ? `: ${soles(data.clavesYFletes.fletesListos.monto)}` : "."}`}
            action={
              <Button size="sm" disabled={!readyFreights.length || payingFreights} onClick={payReady}>
                Ya pagué ({readyFreights.length})
              </Button>
            }
          >
            El saldo que cobra el negocio (Tipo B) ya no se cuenta como deuda del courier.{" "}
            {readyFreights.length
              ? "Paga esos fletes en Shalom Pro antes de dar la clave; si no, Shalom se los cobra al cliente."
              : "Los fletes aparecen aquí cuando Finanzas valida el saldo."}
          </PickupNotice>
        </div>
      )}

      <Alerts guides={inPeriod} onOpen={(g, focus) => setOpen({ guideId: g.guideId, focus })} />

      {/* Tipo */}
      <div className={`${BOX} mb-[11px] flex flex-wrap items-center gap-1.5 px-3.5 py-[9px]`}>
        <span className="text-[10px] font-semibold uppercase tracking-[.05em] text-muted-foreground/70">Tipo:</span>
        {(["all", "A", "B", "C"] as const).map((t) => (
          <button key={t} type="button" className={`${PILL} ${type === t ? PILL_ON : PILL_OFF}`} onClick={() => setType(t)}>
            {t === "all" ? "Todos" : CHARGE_TYPE_INFO[t].label}
          </button>
        ))}
      </div>

      {/* Filtros */}
      <div className={`${BOX} mb-[13px] flex flex-wrap items-center gap-[7px] px-[13px] py-[9px]`}>
        <div className="flex min-w-[150px] flex-1 items-center gap-1.5 rounded-[7px] border border-border bg-muted/40 px-2.5 py-1.5">
          <Search className="h-3 w-3 shrink-0 text-muted-foreground/60" />
          <input
            className="flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground/70"
            placeholder="Buscar por Nº Guía, courier..."
            aria-label="Buscar guía o courier"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={courier} onValueChange={setCourier}>
          <SelectTrigger className="h-8 w-[180px] rounded-[7px] text-xs" aria-label="Courier">
            <SelectValue placeholder="Todos los couriers" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los couriers</SelectItem>
            {courierOptions.map(([key, name]) => (
              <SelectItem key={key} value={key}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex overflow-hidden rounded-[7px] border border-border bg-muted/40">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              className={`border-r border-border px-[11px] py-1.5 text-[11px] font-medium last:border-r-0 ${
                preset === p.key ? "bg-[#027778] text-white" : "text-muted-foreground hover:text-foreground"
              }`}
              onClick={() => setPreset(p.key)}
            >
              {p.label}
            </button>
          ))}
        </div>
        {preset === "custom" && (
          <div className="flex items-center gap-1">
            <Input type="date" aria-label="Desde" className="h-8 w-[140px] text-xs" max={today} value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
            <span className="text-muted-foreground">–</span>
            <Input type="date" aria-label="Hasta" className="h-8 w-[140px] text-xs" max={today} value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
          </div>
        )}
        {!validCustom && (
          <p role="alert" className="w-full text-[11px] font-medium text-[#b91c1c] dark:text-red-400">
            Elige las dos fechas, con «Desde» igual o anterior a «Hasta». Los montos siguen siendo del rango anterior.
          </p>
        )}
        {canExport && (
          <button type="button" className={BTN_EXPORT} onClick={exportExcel} disabled={!validCustom || !tabGuides.length}>
            <Download className="h-3 w-3" /> Exportar Excel
          </button>
        )}
        <button type="button" className={BTN_EXPORT} onClick={() => router.push("/operaciones/guias?tab=config")}>
          <Settings2 className="h-3 w-3" /> Tarifas
        </button>
        <button type="button" className={BTN_EXPORT} onClick={refresh} disabled={query.isFetching} aria-label="Actualizar">
          <RefreshCcw className={`h-3 w-3 ${query.isFetching ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* Cards PRO por courier */}
      {query.isLoading ? (
        <p className="mb-3.5 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando liquidaciones…
        </p>
      ) : (
        !!data?.couriers.length && (
          <div className="mb-3.5 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {data.couriers.map((c) => (
              <CourierProCard
                key={c.courierKey}
                courier={c}
                active={courier === c.courierKey}
                onFilter={() => {
                  setCard(null);
                  setCourier(courier === c.courierKey ? "all" : c.courierKey);
                }}
                activeMetric={card?.kind === "courier" && card.courierKey === c.courierKey ? card.metric : null}
                onMetric={c.detalle ? (metric) => toggleCard({ kind: "courier", courierKey: c.courierKey, metric }) : undefined}
                onCharge={() => chargeCourier(c)}
                businessCollects={businessCollects(c.courierKey)}
                onRegister={overdueOf(c.courierKey).length ? () => registerCourier(c.courierKey) : undefined}
              />
            ))}
          </div>
        )
      )}

      {/* Tabla */}
      <div ref={tableRef} className="overflow-hidden rounded-[10px] border border-border bg-card">
        {picked && (
          <div role="status" aria-label="Filtro por tarjeta" className="flex flex-wrap items-center justify-between gap-2 border-b border-[#027778]/30 bg-[#027778]/10 px-4 py-2 text-[12px]">
            <span>
              Filtro: <strong>{picked.label}</strong> · {plural(tabGuides.length, "guía", "guías")} ·{" "}
              <strong className="tabular-nums">
                {picked.unit === "soles"
                  ? soles(cardTotal(picked, tabGuides.map((g) => g.guideId)))
                  : plural(cardTotal(picked, tabGuides.map((g) => g.guideId)), "pedido", "pedidos")}
              </strong>
            </span>
            <button type="button" className={BTN_EXPORT} onClick={() => setCard(null)}>
              Quitar filtro
            </button>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-border/60 px-4 py-[11px]">
          <div className="flex items-center gap-1.5 text-[13px] font-semibold">
            <Truck className="h-[13px] w-[13px]" /> Guías con liquidación
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex flex-wrap gap-[3px]">
              {TABLE_TABS.map((t) => {
                const count = filtered.filter(t.match).length;
                if ((t.key === "incobrables" || t.key === "flete") && !count && tab !== t.key) return null;
                return (
                  <button
                    key={t.key}
                    type="button"
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${tab === t.key ? PILL_ON : PILL_OFF}`}
                    onClick={() => {
                      setTab(t.key);
                      // Se quita «?tab=flete» de la URL: así un nuevo clic en el aviso vuelve a abrir esa pestaña.
                      if (tabParam) window.history.replaceState(null, "", window.location.pathname);
                    }}
                  >
                    {t.label} <span className="opacity-70">{count}</span>
                  </button>
                );
              })}
            </div>
            {selectedGuides.length > 0 && sameDayGuides.length > selectedGuides.length && (
              <button type="button" className={BTN_EXPORT} onClick={pickSameDay}>
                Elegir todas las del courier y día ({sameDayGuides.length})
              </button>
            )}
            {selectedGuides.length > 0 && (
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-[7px] bg-[#027778] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#026263]"
                onClick={() => {
                  setBatchCourier(null);
                  setBatchOpen(true);
                }}
              >
                💵 Pago conjunto ({selectedGuides.length})
              </button>
            )}
            <button type="button" className={BTN_EXPORT} onClick={exportPdf} disabled={!validCustom || !tabGuides.length}>
              <FileText className="h-3 w-3" /> PDF
            </button>
          </div>
        </div>
        <GuidesTable
          guides={tabGuides}
          selected={selected}
          onToggle={toggle}
          onToggleAll={toggleAll}
          onOpen={(g, focus) => setOpen({ guideId: g.guideId, focus })}
          onCharge={chargeGuide}
          onWhatsApp={whatsappGuide}
          dropsAtShalom={dropsAtShalom}
        />
        <div className="flex flex-wrap justify-between gap-2 border-t border-border/60 px-3.5 py-[9px] text-[11px] text-muted-foreground">
          <span>
            Mostrando {tabGuides.length} guía{tabGuides.length === 1 ? "" : "s"} ·{" "}
            {picked ? `las que forman «${picked.label}»` : `${dayLabel(period.from)} al ${dayLabel(period.to)} + abiertas de los últimos 60 días`}
          </span>
          <span className="flex flex-wrap gap-3">
            {freightTotal > 0 && <span className="font-semibold text-[#0369a1] dark:text-sky-300">Flete por pagar: {soles(freightTotal)}</span>}
            <span className="font-semibold text-[#d97706] dark:text-amber-400">Total neto pendiente: {soles(pendingTotal)}</span>
          </span>
        </div>
      </div>

      <LiquidationModal
        companyId={companyId}
        guideId={open?.guideId ?? null}
        focus={open?.focus}
        onClose={() => setOpen(null)}
        onChanged={refresh}
        canSeeCosts={canSeeShippingCosts}
        canEditCosts={canEditShippingCosts}
      />
      <WhatsAppMessageModal
        open={!!wa}
        title={wa?.title ?? ""}
        note={
          wa?.kind === "recordatorio_agencia"
            ? "Se abre un chat por cliente. Cada mensaje lleva el detalle de su pedido. Queda registrado en el historial de la guía."
            : `Revisa el mensaje antes de enviarlo.${wa?.guideId ? " Queda registrado en el historial de la guía." : ""}`
        }
        recipients={wa?.recipients ?? []}
        onClose={() => setWa(null)}
        onSent={(keys) => {
          if (!wa) return;
          const orderIds = wa.kind === "recordatorio_agencia" ? keys : undefined;
          void logWhatsapp(companyId, { kind: wa.kind, courierKey: wa.courierKey, guideId: wa.guideId, orderIds }).catch(() => undefined);
        }}
      />
      <BatchPaymentDialog
        companyId={companyId}
        guides={batchCourier ? overdueOf(batchCourier) : selectedGuides}
        canApprove={!!data?.capabilities.canApprove}
        open={batchOpen}
        onClose={() => setBatchOpen(false)}
        onDone={() => {
          if (!batchCourier) setSelected(new Set());
          refresh();
          queryClient.invalidateQueries({ queryKey: ["courier-liquidations", companyId, "detail"] });
        }}
      />
    </div>
  );
}
