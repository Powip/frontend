"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { History, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { getShippingCostHistory } from "@/api/Ventas";
import { parseSoles } from "@/components/modals/guideCostForm";
import { useAuth } from "@/contexts/AuthContext";
import { listCompanyUsers } from "@/services/userService";
import type { ChargeType, LiquidationOrder, OrderBucket } from "@/services/courierLiquidationsService";
import {
  amountText,
  COST_ORIGIN_LABEL,
  costHistoryGroups,
  COURIER_COST_KIND_INFO,
  dateTimeLabel,
  failedAttemptsLabel,
  isRejectedOrder,
  signedSoles,
  soles,
  toCents,
} from "./liquidationFormat";

// FEAT-39 T5 (R4, R5, R6, R8; mockup `liq`) — por pedido: lo que cobra el courier, el envío cobrado al cliente, el costo
// del courier (editable) y el margen, más los intentos fallidos. Lo que no mandó ms-courier no se muestra.

/** Máximo de intentos sumados a mano por pedido (CHECK de `courier_failed_attempts`). */
const MAX_EXTRA_ATTEMPTS = 10;
/** Pedidos que salieron con la guía: los únicos que aceptan intentos extra (EXTRA_ATTEMPT_BUCKETS de ms-courier). */
const ATTEMPT_BUCKETS: ReadonlySet<OrderBucket> = new Set(["entregado", "en_envio", "en_agencia", "fallido", "reasignado", "retorno"]);
const TH = "whitespace-nowrap border-b border-border px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[.04em] text-muted-foreground/70";
const TD = "border-b border-border/40 px-2 py-1.5 align-top";
const ATTEMPT_BTN =
  "inline-flex items-center rounded-[5px] border border-[#fde68a] bg-card px-1.5 py-px text-[10px] font-semibold text-[#92400e] disabled:opacity-40 dark:border-amber-500/30 dark:text-amber-300";

/** La guía trae las columnas nuevas de T5 (un ms-courier anterior no las manda). */
export function hasShippingColumns(orders: LiquidationOrder[]): boolean {
  return orders.some((o) => o.shippingCharged !== undefined || o.failedAttempts !== undefined || o.courierCost !== undefined || o.flete !== undefined);
}

/** FEAT-43 T3: de dónde salió el costo; sin ese dato, la etiqueta de siempre. */
function costTag(o: LiquidationOrder): { label: string; tag: string } | null {
  const base = o.courierCostKind ? COURIER_COST_KIND_INFO[o.courierCostKind] : null;
  const tag = "bg-muted text-muted-foreground";
  if (o.courierCostKind === "real") return base;
  if (o.costoOrigen === "API" || o.costoOrigen === "COURIER") return { label: "API", tag };
  if (o.costoOrigen === "MANUAL") return { label: "escrito a mano", tag };
  if (o.clave?.estado === "falta_registrar" && o.courierCost == null) return { label: "al registrar", tag };
  return base;
}

export interface ShippingCostsTableProps {
  companyId: string;
  orders: LiquidationOrder[];
  chargeType: ChargeType;
  courierName: string;
  courierId: string | null;
  /** Ver costo, margen e historial: Finanzas o VIEW_SHIPPING_COSTS. */
  canSeeCosts: boolean;
  /** Editar el costo: permiso de liquidaciones y guía abierta. */
  canEdit: boolean;
  /** «+1 intento» / «−1»: además, guía creada desde la fecha de corte de T5 (si no, ms-courier responde 409). */
  attemptsEditable: boolean;
  /** Guía creada desde la fecha de corte de T5: solo ahí ms-courier acepta un costo 0. */
  zeroCostAllowed: boolean;
  busy: string | null;
  onSaveCost: (order: LiquidationOrder, cost: number | null) => Promise<void>;
  onAttempt: (order: LiquidationOrder, delta: 1 | -1) => void;
  /** FEAT-43 T3: «Ya pagué» el flete de un pedido con el saldo validado. */
  onPayFreight?: (order: LiquidationOrder) => void;
}

export function ShippingCostsTable({
  companyId,
  orders,
  chargeType,
  courierName,
  courierId,
  canSeeCosts,
  canEdit,
  attemptsEditable,
  zeroCostAllowed,
  busy,
  onSaveCost,
  onAttempt,
  onPayFreight,
}: ShippingCostsTableProps) {
  // Los pedidos que se liquidan en otra guía no suman acá.
  const rows = orders.filter((o) => o.bucket !== "otra_guia");
  const showCost = canSeeCosts && rows.some((o) => o.courierCost !== undefined);
  const showMargin = canSeeCosts && rows.some((o) => o.shippingMargin !== undefined);
  const missingRate = showCost && rows.some((o) => o.courierCostKind === "sin_tarifa");
  const missingRateEditable = canEdit && rows.some((o) => o.courierCostKind === "sin_tarifa" && o.costEditable === true);
  const showPayer = rows.some((o) => o.flete !== undefined);
  const byClient = rows.filter((o) => o.flete?.paga === "cliente").length;
  if (!rows.length) return null;
  return (
    <div className="border-b border-border/60 px-5 py-2.5">
      <p className="mb-1.5 text-[11px] font-semibold">Envío por pedido</p>
      {missingRate && (
        <p className="mb-1.5 rounded-lg border border-[#fde68a] bg-[#fffbeb] px-3 py-1.5 text-[11px] text-[#92400e] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          Hay pedidos sin tarifa del courier. Cárgala en{" "}
          <a
            className="font-medium underline-offset-2 hover:underline"
            href={`/operaciones/guias?tab=config${courierId ? `&courier=${encodeURIComponent(courierId)}` : ""}`}
          >
            Couriers & Tarifas ({courierName})
          </a>
          {missingRateEditable ? " o escribe el costo abajo." : "."}
        </p>
      )}
      {showPayer && chargeType !== "A" && byClient > 0 && byClient < rows.length && (
        <p className="mb-1.5 text-[11px] text-muted-foreground">
          Viene de cada pedido: en {byClient} {courierName} cobra solo el envío y en {rows.length - byClient} no cobra nada.
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr>
              <th className={`${TH} text-left`}>Pedido</th>
              <th className={`${TH} text-right`}>Por cobrar</th>
              <th className={`${TH} text-right`}>Cobrado al cliente (envío)</th>
              {showCost && <th className={`${TH} text-right`}>Costo courier</th>}
              {showMargin && <th className={`${TH} text-right`}>Margen</th>}
              {showPayer && <th className={`${TH} text-left`}>¿Quién paga el flete?</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <ShippingRow
                key={o.orderId}
                companyId={companyId}
                o={o}
                chargeType={chargeType}
                showCost={showCost}
                showMargin={showMargin}
                showPayer={showPayer}
                canEdit={canEdit}
                attemptsEditable={attemptsEditable && ATTEMPT_BUCKETS.has(o.bucket)}
                zeroCostAllowed={zeroCostAllowed}
                busy={busy}
                onSaveCost={onSaveCost}
                onAttempt={onAttempt}
                onPayFreight={onPayFreight}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ShippingRow({
  companyId,
  o,
  chargeType,
  showCost,
  showMargin,
  canEdit,
  attemptsEditable,
  zeroCostAllowed,
  busy,
  onSaveCost,
  onAttempt,
  onPayFreight,
  showPayer,
}: Omit<ShippingCostsTableProps, "orders" | "courierName" | "courierId" | "canSeeCosts"> & { o: LiquidationOrder; showCost: boolean; showMargin: boolean; showPayer: boolean }) {
  const rejected = isRejectedOrder(o);
  const extra = o.extraFailedAttempts ?? 0;
  const attemptBusy = busy === `attempt:${o.orderId}`;
  const kind = costTag(o);
  // Se escribe solo la entrega (la ida, si fue rechazado); el total lo arma ms-courier. Sin `costEditable`, no se edita.
  const costEditable = canEdit && o.costEditable === true;
  const total = o.courierCost === null || o.courierCost === undefined ? "—" : soles(o.courierCost);
  return (
    <tr>
      <td className={TD}>
        <span className="font-bold">{o.orderNumber}</span>
        {rejected && <span className="ml-1 rounded-[4px] bg-[#fee2e2] px-1 py-px text-[9px] font-semibold text-[#dc2626] dark:bg-red-500/15 dark:text-red-300">Rechazado</span>}
        <div className="text-[10px] text-muted-foreground">{o.customerName ?? "—"}</div>
        {o.failedAttempts !== undefined && (o.failedAttempts > 0 || attemptsEditable) && (
          <div className="mt-0.5 flex flex-wrap items-center gap-1">
            {o.failedAttempts > 0 && (
              <span className="rounded-[4px] bg-[#fef3c7] px-1.5 py-px text-[10px] font-semibold text-[#92400e] dark:bg-amber-500/15 dark:text-amber-300">
                {failedAttemptsLabel(o.failedAttempts)}
              </span>
            )}
            {attemptsEditable && (
              <>
                <button
                  type="button"
                  className={ATTEMPT_BTN}
                  aria-label={`Sumar un intento fallido a ${o.orderNumber}`}
                  disabled={attemptBusy || extra >= MAX_EXTRA_ATTEMPTS}
                  onClick={() => onAttempt(o, 1)}
                >
                  +1 intento
                </button>
                <button
                  type="button"
                  className={ATTEMPT_BTN}
                  aria-label={`Quitar un intento fallido a ${o.orderNumber}`}
                  title={extra > 0 ? undefined : "Solo se quitan los intentos sumados a mano"}
                  disabled={attemptBusy || extra <= 0}
                  onClick={() => onAttempt(o, -1)}
                >
                  −1
                </button>
              </>
            )}
          </div>
        )}
      </td>
      <td className={`${TD} text-right tabular-nums`}>
        {o.debeCliente ? (
          soles(o.debeCliente)
        ) : chargeType !== "A" ? (
          <span className="text-muted-foreground">—</span>
        ) : rejected ? (
          <span className="text-[10px] text-muted-foreground">no cobró</span>
        ) : (
          soles(o.cobrar + o.porCobrar)
        )}
      </td>
      <td className={`${TD} text-right tabular-nums`}>
        {o.shippingCharged === undefined ? "—" : soles(o.shippingCharged)}
        {rejected && o.shippingCharged !== undefined && <div className="text-[10px] text-muted-foreground">(rechazó)</div>}
      </td>
      {showCost && (
        <td className={`${TD} text-right`}>
          <div className="flex items-center justify-end gap-1">
            {costEditable ? (
              <label className="flex items-center gap-1 text-[10px] text-muted-foreground">
                {rejected ? "Ida" : "Entrega"}
                <CostInput
                  key={`${o.orderId}:${o.deliveryCost ?? "null"}`}
                  o={o}
                  label={`Costo de ${rejected ? "ida" : "entrega"} de ${o.orderNumber}`}
                  disabled={busy === `cost:${o.orderId}`}
                  zeroAllowed={zeroCostAllowed}
                  onSave={(cost) => onSaveCost(o, cost)}
                />
              </label>
            ) : (
              <span className="font-semibold tabular-nums">{total}</span>
            )}
            <CostHistoryButton companyId={companyId} o={o} />
          </div>
          {costEditable && <div className="mt-0.5 text-[10px] font-semibold tabular-nums text-foreground/80">Total {total}</div>}
          {kind && <span className={`mt-0.5 inline-block rounded-[4px] px-1.5 py-px text-[9px] font-semibold ${kind.tag}`}>{kind.label}</span>}
        </td>
      )}
      {showMargin && (
        <td
          className={`${TD} text-right font-semibold tabular-nums ${
            o.shippingMargin === null || o.shippingMargin === undefined
              ? "text-muted-foreground"
              : o.shippingMargin < 0
                ? "text-[#dc2626] dark:text-red-400"
                : "text-[#15803d] dark:text-emerald-400"
          }`}
        >
          {o.shippingMargin === null || o.shippingMargin === undefined ? "—" : signedSoles(o.shippingMargin)}
        </td>
      )}
      {showPayer && (
        <td className={`${TD} min-w-[140px]`}>
          <p>{o.flete?.texto ?? "—"}</p>
          {o.flete?.listo && onPayFreight ? (
            <button
              type="button"
              className="mt-0.5 rounded-[5px] bg-[#027778] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#026263] disabled:opacity-50"
              aria-label={`Ya pagué el flete de ${o.orderNumber}`}
              disabled={busy === "freight"}
              onClick={() => onPayFreight(o)}
            >
              Ya pagué
            </button>
          ) : (
            o.flete?.detalle && <p className="text-[10px] text-muted-foreground">{o.flete.detalle}</p>
          )}
        </td>
      )}
    </tr>
  );
}

/** Costo de la entrega (o la ida) en línea: se guarda al salir del campo o con Enter. Vacío = borra lo escrito a mano. */
function CostInput({
  o,
  label,
  disabled,
  zeroAllowed,
  onSave,
}: {
  o: LiquidationOrder;
  label: string;
  disabled: boolean;
  zeroAllowed: boolean;
  onSave: (cost: number | null) => Promise<void>;
}) {
  const current = o.deliveryCost ?? null;
  const initial = current === null ? "" : amountText(current);
  const [text, setText] = useState(initial);
  const commit = async () => {
    const parsed = parseSoles(text);
    if (parsed === "invalid") {
      toast.error("El costo debe ser un monto de 0 o más, con hasta 2 decimales.");
      setText(initial);
      return;
    }
    // Mismo texto que el 409 de ms-courier: con la regla anterior un 0 se ignora.
    if (parsed !== null && !zeroAllowed && toCents(parsed) === 0) {
      toast.error("En las guías anteriores al cambio un costo 0 no se aplica: escribe un monto o déjalo vacío para usar la tarifa");
      setText(initial);
      return;
    }
    if (parsed === null ? current === null : current !== null && toCents(parsed) === toCents(current)) {
      setText(initial);
      return;
    }
    // Con otro costo en la respuesta el campo se vuelve a montar (key); si no cambió, queda el valor del servidor.
    await onSave(parsed).catch(() => undefined);
    setText(initial);
  };
  return (
    <input
      aria-label={label}
      title="Vacío = borra lo escrito a mano y vuelve a la tarifa"
      inputMode="decimal"
      placeholder="—"
      disabled={disabled}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      className="h-7 w-[76px] rounded-[6px] border border-border bg-card px-1.5 text-right text-[11px] tabular-nums outline-none focus:border-[#027778] disabled:opacity-50"
    />
  );
}

function CostHistoryButton({ companyId, o }: { companyId: string; o: LiquidationOrder }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Historial del costo de ${o.orderNumber}`}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <History className="h-3 w-3" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-3 text-[11px]">
        <p className="mb-1.5 text-xs font-semibold">Historial del costo · {o.orderNumber}</p>
        {open && <CostHistory companyId={companyId} orderId={o.orderId} />}
      </PopoverContent>
    </Popover>
  );
}

function CostHistory({ companyId, orderId }: { companyId: string; orderId: string }) {
  const { auth } = useAuth();
  const me = auth?.user;
  const history = useQuery({
    queryKey: ["shipping-cost-history", orderId],
    queryFn: ({ signal }) => getShippingCostHistory(orderId, signal),
    retry: false,
  });
  const entries = history.data ?? [];
  const needsUsers = entries.some((e) => e.actorId && e.actorId !== me?.id);
  // Si la lista de usuarios no se puede leer, se muestra «un usuario».
  const users = useQuery({
    queryKey: ["company-users", companyId],
    queryFn: ({ signal }) => listCompanyUsers(companyId, signal),
    enabled: needsUsers,
    retry: false,
    staleTime: 5 * 60_000,
  });
  const nameOf = (actorId: string | null) => {
    if (!actorId) return "un usuario";
    const person = actorId === me?.id ? me : users.data?.find((u) => u.id === actorId);
    return [person?.name, person?.surname].filter(Boolean).join(" ") || "un usuario";
  };
  if (history.isLoading)
    return (
      <p className="flex items-center gap-1.5 text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" /> Cargando…
      </p>
    );
  if (history.isError) return <p className="text-[#dc2626]">No se pudo cargar el historial.</p>;
  if (!entries.length) return <p className="text-muted-foreground">Sin ediciones registradas.</p>;
  return (
    <ul className="max-h-60 space-y-1.5 overflow-y-auto">
      {costHistoryGroups(entries).map((group) => (
        <li key={group.key} className="border-b border-border/40 pb-1.5 last:border-b-0 last:pb-0">
          <p>
            Editado por <strong>{nameOf(group.actorId)}</strong> el {dateTimeLabel(group.createdAt)}
            {COST_ORIGIN_LABEL[group.origin] ? ` ${COST_ORIGIN_LABEL[group.origin]}` : ""}
          </p>
          {group.lines.map((line) => (
            <p key={line} className="text-muted-foreground">
              {line}
            </p>
          ))}
        </li>
      ))}
    </ul>
  );
}
