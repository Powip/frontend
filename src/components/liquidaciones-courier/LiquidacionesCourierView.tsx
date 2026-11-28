"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText, Loader2, RefreshCcw, Search, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { usePdfDownload, useReportAuthor } from "@/hooks/usePdfDownload";
import {
  getLiquidationOverview,
  liquidationErrorMessage,
  logWhatsapp,
  type ChargeType,
  type CourierSummary,
  type GuideLiquidation,
} from "@/services/courierLiquidationsService";
import { BatchPaymentDialog } from "./BatchPaymentDialog";
import { CourierProCard } from "./CourierProCard";
import { GuidesTable } from "./GuidesTable";
import { LiquidationModal } from "./LiquidationModal";
import { guidesSummaryPdfSpec, guidesWorkbookSpec } from "./liquidationExports";
import { addDays, CHARGE_TYPE_INFO, courierChargeMessage, dayLabel, guideChargeMessage, limaToday, soles } from "./liquidationFormat";
import { RatesDialog } from "./RatesDialog";
import { WhatsAppMessageModal, type WhatsAppRecipient } from "./WhatsAppMessageModal";

type Preset = "semana" | "mes" | "ultimo_mes" | "60d" | "custom";
const PRESETS: Array<{ key: Preset; label: string }> = [
  { key: "semana", label: "Esta semana" },
  { key: "mes", label: "Este mes" },
  { key: "ultimo_mes", label: "Último mes" },
  { key: "60d", label: "60 días" },
  { key: "custom", label: "Personalizado" },
];
type TableTab = "todas" | "agencia" | "pendientes" | "vencidas" | "liquidadas" | "incobrables";
const TABLE_TABS: Array<{ key: TableTab; label: string; match: (g: GuideLiquidation) => boolean }> = [
  { key: "todas", label: "Todas", match: () => true },
  { key: "agencia", label: "En agencia", match: (g) => g.counts.en_agencia > 0 },
  { key: "pendientes", label: "Pendientes", match: (g) => g.status === "pendiente" || g.status === "pago_parcial" || g.status === "en_agencia" },
  { key: "vencidas", label: "Vencidas", match: (g) => g.status === "vencido" },
  { key: "liquidadas", label: "Liquidadas", match: (g) => g.status === "liquidado" || g.status === "sin_cod" },
  { key: "incobrables", label: "Incobrables", match: (g) => g.status === "incobrable" },
];

/** Rango de fechas (días Lima) del período elegido. */
export function presetRange(preset: Preset, today: string, custom: { from: string; to: string }): { from: string; to: string } {
  if (preset === "custom") return custom;
  if (preset === "semana") {
    const dow = new Date(`${today}T00:00:00.000Z`).getUTCDay();
    return { from: addDays(today, -((dow + 6) % 7)), to: today };
  }
  if (preset === "mes") return { from: `${today.slice(0, 7)}-01`, to: today };
  if (preset === "ultimo_mes") {
    const firstThis = `${today.slice(0, 7)}-01`;
    const lastPrev = addDays(firstThis, -1);
    return { from: `${lastPrev.slice(0, 7)}-01`, to: lastPrev };
  }
  return { from: addDays(today, -59), to: today };
}

function Metric({ title, value, subtitle, border, tone }: { title: string; value: string; subtitle: string; border: string; tone: string }) {
  return (
    <Card className={`border-t-4 shadow-sm ${border} dark:bg-card/50`}>
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">{title}</CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0">
        <div className={`text-2xl font-bold ${tone}`}>{value}</div>
        <p className="mt-1 text-xs font-medium text-muted-foreground">{subtitle}</p>
      </CardContent>
    </Card>
  );
}

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** FEAT-36 v3 — Liquidaciones COD por courier (liquidación neta por guía). Se usa en /operaciones/liquidaciones y /finanzas. */
export function LiquidacionesCourierView({ companyId }: { companyId: string }) {
  const { auth } = useAuth();
  const business = auth?.company?.name ?? "Tu negocio";
  const author = useReportAuthor();
  const downloadPdf = usePdfDownload();
  const queryClient = useQueryClient();
  const today = limaToday();

  const [preset, setPreset] = useState<Preset>("60d");
  const [custom, setCustom] = useState({ from: addDays(today, -29), to: today });
  const period = presetRange(preset, today, custom);
  const [type, setType] = useState<ChargeType | "all">("all");
  const [courier, setCourier] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<TableTab>("todas");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<{ guideId: string; focus?: "agency" | "payment" } | null>(null);
  const [wa, setWa] = useState<{ title: string; courierKey: string; guideId?: string; recipients: WhatsAppRecipient[] } | null>(null);
  const [ratesOpen, setRatesOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);

  const validCustom = preset !== "custom" || (!!custom.from && !!custom.to && custom.from <= custom.to);
  const queryKey = ["courier-liquidations", companyId, "overview", period.from, period.to];
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getLiquidationOverview(companyId, { from: period.from, to: period.to }, signal),
    enabled: validCustom,
    placeholderData: (previous) => previous,
  });
  const data = query.data;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["courier-liquidations", companyId, "overview"] });

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (data?.guides ?? []).filter(
      (g) =>
        (type === "all" || g.chargeType === type) &&
        (courier === "all" || g.courierKey === courier) &&
        (!needle || g.guideNumber.toLowerCase().includes(needle) || g.courierName.toLowerCase().includes(needle)),
    );
  }, [data, type, courier, search]);
  const tabGuides = filtered.filter(TABLE_TABS.find((t) => t.key === tab)!.match);
  const selectedGuides = (data?.guides ?? []).filter((g) => selected.has(g.guideId));
  const courierOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of data?.guides ?? []) map.set(g.courierKey, g.courierName);
    for (const c of data?.couriers ?? []) map.set(c.courierKey, c.courierName);
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [data]);

  const toggle = (guideId: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(guideId)) next.delete(guideId);
      else next.add(guideId);
      return next;
    });
  const toggleAll = (checked: boolean) =>
    setSelected(checked ? new Set(tabGuides.filter((g) => g.chargeType !== "C" && g.status !== "incobrable" && g.status !== "liquidado").map((g) => g.guideId)) : new Set());

  const chargeCourier = (c: CourierSummary) =>
    setWa({
      title: `Cobro a ${c.courierName}`,
      courierKey: c.courierKey,
      recipients: [{ key: c.courierKey, label: c.courierName, phone: c.phone, message: courierChargeMessage(c, business) }],
    });
  const waGuide = (g: GuideLiquidation) =>
    setWa({
      title: `Mensaje a ${g.courierName}`,
      courierKey: g.courierKey,
      guideId: g.guideId,
      recipients: [{ key: g.courierKey, label: `${g.courierName} · ${g.guideNumber}`, phone: g.courierPhone, message: guideChargeMessage(g, business) }],
    });

  const filterRows = (): Array<[string, string]> => [
    ["Período", `${dayLabel(period.from)} al ${dayLabel(period.to)}`],
    ["Tipo", type === "all" ? "Todos" : CHARGE_TYPE_INFO[type].short],
    ["Courier", courier === "all" ? "Todos" : (courierOptions.find(([k]) => k === courier)?.[1] ?? courier)],
    ["Pestaña", TABLE_TABS.find((t) => t.key === tab)!.label],
    ["Búsqueda", search.trim() || "—"],
  ];
  const exportExcel = async () => {
    try {
      const { buildReportWorkbook, downloadWorkbook } = await import("@/lib/reports/excel");
      await downloadWorkbook(buildReportWorkbook(guidesWorkbookSpec(tabGuides, filterRows(), author)), `liquidaciones-courier-${period.from}-${period.to}`);
    } catch {
      toast.error("No se pudo generar el Excel");
    }
  };
  const exportPdf = () =>
    downloadPdf(guidesSummaryPdfSpec(tabGuides, data?.couriers ?? [], period)).catch(() => toast.error("No se pudo generar el PDF"));

  const k = data?.kpis;
  const monthLabel = k ? `${MONTHS[Number(k.liquidadoMes.month.slice(5, 7)) - 1] ?? ""} ${k.liquidadoMes.month.slice(0, 4)}` : "";

  return (
    <div className="animate-in fade-in space-y-6 pb-12 duration-300">
      {query.isError && !data && (
        <Card className="border-red-200">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-6 text-sm text-red-700">
            {liquidationErrorMessage(query.error, "No se pudieron cargar las liquidaciones.")}
            <Button variant="outline" size="sm" onClick={() => query.refetch()}>
              Reintentar
            </Button>
          </CardContent>
        </Card>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
        <Metric
          title="COD pendiente"
          value={k ? soles(k.codPendiente.amount) : "…"}
          subtitle={k ? `${k.codPendiente.couriers} courier(s) · ${k.codPendiente.guides} guía(s)${k.fletePorPagar.amount ? ` · flete por pagar ${soles(k.fletePorPagar.amount)}` : ""}` : ""}
          border="border-amber-400"
          tone="text-amber-500"
        />
        <Metric
          title="En agencia (recojo)"
          value={k ? `${k.enAgencia.orders} pedido${k.enAgencia.orders === 1 ? "" : "s"}` : "…"}
          subtitle={k ? `${soles(k.enAgencia.amount)} por cobrar${k.enAgencia.expiringSoon ? ` · ${k.enAgencia.expiringSoon} por vencer` : " · ≤30 días"}` : ""}
          border="border-blue-400"
          tone="text-blue-600"
        />
        <Metric
          title="Vencido"
          value={k ? soles(k.vencido.amount) : "…"}
          subtitle={k ? (k.vencido.guides ? `${k.vencido.guides} guía(s) · hasta ${k.vencido.maxDays} días sin rendir` : "Nada vencido") : ""}
          border="border-red-500"
          tone="text-red-600"
        />
        <Metric
          title="Liquidado este mes"
          value={k ? soles(k.liquidadoMes.amount) : "…"}
          subtitle={k ? `Rendido por couriers · ${monthLabel}` : ""}
          border="border-emerald-500"
          tone="text-emerald-600"
        />
        <Metric
          title="Reasignados"
          value={k ? String(k.reasignados.count) : "…"}
          subtitle={k ? `${k.reasignados.delivered} entregado(s) al nuevo cliente` : ""}
          border="border-violet-400"
          tone="text-violet-600"
        />
      </div>

      {/* Filtros */}
      <Card className="overflow-hidden border-border shadow-sm">
        <div className="flex flex-wrap items-center gap-2 border-b bg-muted/20 p-2 px-4 text-sm">
          <span className="mr-2 font-medium text-muted-foreground">TIPO:</span>
          {(["all", "A", "B", "C"] as const).map((t) => (
            <Button
              key={t}
              variant={type === t ? "default" : "ghost"}
              size="sm"
              className={`h-7 rounded-full px-4 ${type === t ? "bg-[#027778] text-white hover:bg-[#026263]" : ""}`}
              onClick={() => setType(t)}
            >
              {t === "all" ? "Todos" : CHARGE_TYPE_INFO[t].label}
            </Button>
          ))}
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="outline" className="h-7" onClick={() => setRatesOpen(true)}>
              <Settings2 className="mr-1 h-3.5 w-3.5" /> Tarifas
            </Button>
            <Button size="sm" variant="ghost" className="h-7" onClick={refresh} disabled={query.isFetching} aria-label="Actualizar">
              <RefreshCcw className={`h-3.5 w-3.5 ${query.isFetching ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>
        <div className="flex flex-col items-center justify-between gap-4 p-4 md:flex-row">
          <div className="relative w-full md:max-w-[360px]">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Buscar por N° Guía, courier..." className="bg-background pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">
            <Select value={courier} onValueChange={setCourier}>
              <SelectTrigger className="w-[190px] bg-background" aria-label="Courier">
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
            <div className="flex flex-wrap items-center rounded-md border border-input bg-muted/10 p-1">
              {PRESETS.map((p) => (
                <Button
                  key={p.key}
                  variant={preset === p.key ? "secondary" : "ghost"}
                  size="sm"
                  className={`h-8 ${preset === p.key ? "shadow-sm" : ""}`}
                  onClick={() => setPreset(p.key)}
                >
                  {p.label}
                </Button>
              ))}
            </div>
            {preset === "custom" && (
              <div className="flex items-center gap-1">
                <Input type="date" aria-label="Desde" className="h-9 w-[150px]" max={today} value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
                <span className="text-muted-foreground">–</span>
                <Input type="date" aria-label="Hasta" className="h-9 w-[150px]" max={today} value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
              </div>
            )}
            <Button variant="outline" className="h-10 bg-background" onClick={exportExcel} disabled={!tabGuides.length}>
              <Download className="mr-2 h-4 w-4" /> Exportar Excel
            </Button>
          </div>
        </div>
      </Card>

      {/* Cards PRO */}
      {query.isLoading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando liquidaciones…
        </p>
      ) : (
        !!data?.couriers.length && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {data.couriers.map((c) => (
              <CourierProCard
                key={c.courierKey}
                courier={c}
                active={courier === c.courierKey}
                onFilter={() => setCourier(courier === c.courierKey ? "all" : c.courierKey)}
                onCharge={() => chargeCourier(c)}
              />
            ))}
          </div>
        )
      )}

      {/* Tabla */}
      <Card className="overflow-hidden shadow-sm">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b p-4">
          <CardTitle className="text-base">Guías con liquidación</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            {selectedGuides.length > 0 && (
              <Button size="sm" className="h-8 bg-[#027778] text-white hover:bg-[#026263]" onClick={() => setBatchOpen(true)}>
                💵 Pago conjunto ({selectedGuides.length})
              </Button>
            )}
            <Button size="sm" variant="outline" className="h-8" onClick={exportPdf} disabled={!tabGuides.length}>
              <FileText className="mr-1 h-4 w-4" /> PDF
            </Button>
          </div>
        </CardHeader>
        <div className="flex flex-wrap gap-1 border-b px-4 py-2">
          {TABLE_TABS.map((t) => {
            const count = filtered.filter(t.match).length;
            if (t.key === "incobrables" && !count) return null;
            return (
              <Button
                key={t.key}
                variant={tab === t.key ? "default" : "ghost"}
                size="sm"
                className={`h-7 rounded-full px-4 ${tab === t.key ? "bg-[#027778] text-white hover:bg-[#026263]" : ""}`}
                onClick={() => setTab(t.key)}
              >
                {t.label} <span className="ml-1 opacity-70">{count}</span>
              </Button>
            );
          })}
        </div>
        <GuidesTable
          guides={tabGuides}
          selected={selected}
          onToggle={toggle}
          onToggleAll={toggleAll}
          onOpen={(g, focus) => setOpen({ guideId: g.guideId, focus })}
          onWhatsApp={waGuide}
        />
        <div className="flex flex-wrap justify-between gap-2 border-t p-4 text-xs text-muted-foreground">
          <span>
            {tabGuides.length} guía(s) · {dayLabel(period.from)} al {dayLabel(period.to)}
          </span>
          <span>Saldo positivo: el courier debe rendir · Flete: el negocio le debe al courier</span>
        </div>
      </Card>

      <LiquidationModal
        companyId={companyId}
        guideId={open?.guideId ?? null}
        focus={open?.focus}
        onClose={() => setOpen(null)}
        onChanged={refresh}
      />
      <WhatsAppMessageModal
        open={!!wa}
        title={wa?.title ?? ""}
        description="Revisa el monto antes de enviarlo. Queda registrado en el historial."
        recipients={wa?.recipients ?? []}
        onClose={() => setWa(null)}
        onSent={() => {
          if (wa) void logWhatsapp(companyId, { kind: "cobro_courier", courierKey: wa.courierKey, guideId: wa.guideId }).catch(() => undefined);
        }}
      />
      <RatesDialog companyId={companyId} open={ratesOpen} onClose={() => setRatesOpen(false)} onChanged={refresh} />
      <BatchPaymentDialog
        companyId={companyId}
        guides={selectedGuides}
        canApprove={!!data?.capabilities.canApprove}
        open={batchOpen}
        onClose={() => setBatchOpen(false)}
        onDone={() => {
          setSelected(new Set());
          refresh();
          queryClient.invalidateQueries({ queryKey: ["courier-liquidations", companyId, "detail"] });
        }}
      />
    </div>
  );
}
