"use client";

import { OperationsDataError } from "@/app/operaciones/_shared/OperationsDataError";
import { useBusinessOrders } from "@/hooks/useBusinessOrders";
import { useBusinessGuides } from "@/hooks/useBusinessGuides";

import { useMemo } from "react";
import { ClipboardList, Clock3, CheckCircle2, Wallet } from "lucide-react";
import type { OrderHeader } from "@/interfaces/IOrder";
import { guideShippingCost } from "./guideShippingCost";
import { guideProviderPending } from "./guideProviderPending";
import type { ShippingGuide } from "@/components/modals/GuideDetailsModal";

/* -----------------------------------------------------------------------
   Fila de 4 KPIs sobre las 5 pestañas de Guías & Courier — el mockup los
   tenía justo debajo del header de la pantalla. Se fue en el primer corte
   (no estaba en el brief del agente); se agrega acá como componente propio
   para no reabrir page.tsx/GuiasActivasTab más de lo necesario.
   FEAT-39 T6 (6.10, V8): «Sin enviar al courier», «Entregadas» y el costo
   de las guías del mes (real + estimado), como el mockup `guias-activas`.
------------------------------------------------------------------------ */

const CLOSED_STATUSES = new Set(["ENTREGADA", "CANCELADA"]);

function money(n: number): string {
  return `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function isSameMonth(dateStr: string | null | undefined, now: Date): boolean {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
}

type KpiGuide = Pick<ShippingGuide, "status" | "courierName" | "orderIds" | "quotedAmount" | "created_at" | "updated_at">;
type KpiOrder = Pick<
  OrderHeader,
  | "id"
  | "status"
  | "shalomStatus"
  | "evaStatus"
  | "aliclikDispatchStatus"
  | "externalTrackingNumber"
  | "carrierShippingCost"
  | "shippingCostReal"
  | "shippingCostSource"
>;

export interface GuideKpis {
  activas: number;
  totalGuias: number;
  /** Guías CREADA (todavía no se aprobaron). */
  sinAprobar: number;
  /** Guías APROBADA de un courier integrado con pedidos sin registrar (`guideProviderPending`). */
  sinRegistrar: number;
  entregadasMes: number;
  /** Suma del costo de envío de las guías creadas en el mes (real ?? estimado), sin canceladas. */
  costoMes: number;
  /** Pedidos de esas guías sin costo: no se suman como 0. */
  costoFaltan: number;
}

export function computeGuideKpis(guides: readonly KpiGuide[], orders: readonly KpiOrder[], now: Date = new Date()): GuideKpis {
  const ordersById = new Map(orders.map((order) => [order.id, order]));
  let costoMes = 0;
  let costoFaltan = 0;
  // Un pedido que está en dos guías del mes se cuenta una vez (con la primera). Si a una guía le sacamos pedidos ya
  // contados, su cotizado (que es de la guía entera) no sirve: se suman sus pedidos.
  const counted = new Set<string>();
  for (const guide of guides) {
    if (guide.status === "CANCELADA" || !isSameMonth(guide.created_at, now)) continue;
    const orderIds = (guide.orderIds ?? []).filter((id) => !counted.has(id));
    if (orderIds.length === 0) continue;
    const whole = orderIds.length === (guide.orderIds ?? []).length;
    orderIds.forEach((id) => counted.add(id));
    const cost = guideShippingCost({ quotedAmount: whole ? guide.quotedAmount : null, orderIds }, ordersById);
    costoMes += cost.amount ?? 0;
    costoFaltan += cost.missing;
  }
  return {
    activas: guides.filter((g) => !CLOSED_STATUSES.has(g.status)).length,
    totalGuias: guides.length,
    sinAprobar: guides.filter((g) => g.status === "CREADA").length,
    sinRegistrar: guides.filter((g) => guideProviderPending(g, ordersById).pending > 0).length,
    entregadasMes: guides.filter((g) => g.status === "ENTREGADA" && isSameMonth(g.updated_at, now)).length,
    costoMes: Math.round(costoMes * 100) / 100,
    costoFaltan,
  };
}

export default function GuiasKpiRow() {
  const orderQuery = useBusinessOrders();
  const guideQuery = useBusinessGuides<ShippingGuide>();
  const { orders } = orderQuery;
  const { guides } = guideQuery;
  const loading = orderQuery.loading || guideQuery.loading;
  const error = orderQuery.error || guideQuery.error;
  const retry = () => Promise.all([orderQuery.retry(), guideQuery.retry()]);

  const kpis = useMemo(() => computeGuideKpis(guides, orders), [guides, orders]);

  if (error) return <OperationsDataError retry={retry} message="No se pudieron cargar las estadísticas de guías." />;

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl border bg-muted/40" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Kpi icon={<ClipboardList className="h-4 w-4" />} color="teal" label="Guías activas" value={kpis.activas} sub={`${kpis.totalGuias} en total`} />
      <Kpi
        icon={<Clock3 className="h-4 w-4" />}
        color="amber"
        label="Sin enviar al courier"
        value={kpis.sinAprobar + kpis.sinRegistrar}
        sub={`${kpis.sinAprobar} sin aprobar · ${kpis.sinRegistrar} sin registrar`}
      />
      <Kpi icon={<CheckCircle2 className="h-4 w-4" />} color="green" label="Entregadas" value={kpis.entregadasMes} sub="Este mes" />
      <Kpi
        icon={<Wallet className="h-4 w-4" />}
        color="purple"
        label="Costo de envío"
        value={money(kpis.costoMes)}
        sub={`real + estimado${kpis.costoFaltan > 0 ? ` · faltan ${kpis.costoFaltan}` : ""}`}
        title="Guías creadas este mes: costo real (liquidado) o estimado por tarifa. Los pedidos sin costo no se suman."
      />
    </div>
  );
}

const COLOR: Record<string, string> = {
  teal: "border-l-teal-500 text-teal-600 dark:text-teal-400",
  amber: "border-l-amber-500 text-amber-600 dark:text-amber-400",
  green: "border-l-green-500 text-green-600 dark:text-green-400",
  purple: "border-l-primary text-primary",
};

function Kpi({
  icon,
  color,
  label,
  value,
  sub,
  title,
}: {
  icon: React.ReactNode;
  color: string;
  label: string;
  value: number | string;
  sub: string;
  title?: string;
}) {
  return (
    <div data-kpi title={title} className={`rounded-xl border border-l-4 bg-card p-4 shadow-sm ${COLOR[color]}`}>
      <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
        {icon}
        {label}
      </div>
      <div className="mt-2 text-2xl font-extrabold">{value}</div>
      <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>
    </div>
  );
}
