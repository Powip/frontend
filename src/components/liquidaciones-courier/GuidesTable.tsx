"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import type { GuideLiquidation } from "@/services/courierLiquidationsService";
import type { LiquidationFocus } from "./LiquidationModal";
import {
  CHARGE_TYPE_INFO,
  courierOwed,
  dayLabel,
  daysBadge,
  paymentDirection,
  SCORE_INFO,
  signedSoles,
  soles,
  STATUS_INFO,
  TONE_CLASS,
} from "./liquidationFormat";

// Tabla de 13 columnas de liqui.html (+ selección para el pago conjunto).
const COLUMNS = ["Nº Guía", "Courier", "Score", "Tipo", "Pedidos", "COD bruto", "Adelantos", "COD neto", "Costos", "Neto", "Estado", "Días", "Acciones"];
const CLOSED = new Set(["liquidado", "sin_cod", "incobrable"]);
// Con el menú abierto la tabla no entra en una laptop: «Acciones» queda fija a la derecha.
const STICKY = "lg:sticky lg:right-0 lg:z-[1] lg:bg-card lg:shadow-[-6px_0_8px_-6px_rgba(0,0,0,.12)]";
const BTN = "inline-flex items-center gap-1 whitespace-nowrap rounded-[5px] px-2.5 py-1 text-[11px] font-semibold";

function NetoCell({ g }: { g: GuideLiquidation }) {
  if (g.status === "liquidado") return <span className="font-bold text-[#15803d] dark:text-emerald-400">✓ {signedSoles(g.neto)}</span>;
  if (g.chargeType === "C") return <span className="text-muted-foreground">—</span>;
  if (paymentDirection(g) === "negocio")
    return (
      <span className="font-bold text-[#0369a1] dark:text-sky-300" title="El negocio le debe el flete al courier">
        Flete: {soles(Math.abs(g.saldo))}
      </span>
    );
  return <span className="font-bold text-[#d97706] dark:text-amber-400">{soles(Math.max(0, g.saldo))}</span>;
}

function OrdersCell({ g }: { g: GuideLiquidation }) {
  const c = g.counts;
  return (
    <span className="whitespace-nowrap font-semibold">
      {c.total}
      {c.en_agencia > 0 && <span className="ml-1 text-[10px] font-normal text-[#3b82f6]">({c.en_agencia}ag)</span>}
      {c.fallido > 0 && <span className="ml-1 text-[10px] font-normal text-[#d97706]">⚠{c.fallido}</span>}
      {c.reasignado > 0 && <span className="ml-1 text-[10px] font-normal text-[#7c3aed]">🔄{c.reasignado}</span>}
      {c.en_envio > 0 && <span className="ml-1 text-[10px] font-normal text-[#ea580c]">⚡{c.en_envio}</span>}
      {c.otra_guia > 0 && (
        <span className="ml-1 text-[10px] font-normal text-muted-foreground" title="Pedidos que se liquidan en otra guía">
          ↪{c.otra_guia}
        </span>
      )}
    </span>
  );
}

export function GuidesTable({
  guides,
  selected,
  onToggle,
  onToggleAll,
  onOpen,
  onCharge,
  onWhatsApp,
  dropsAtShalom,
}: {
  guides: GuideLiquidation[];
  selected: Set<string>;
  onToggle: (guideId: string) => void;
  onToggleAll: (checked: boolean) => void;
  onOpen: (guide: GuideLiquidation, focus?: LiquidationFocus) => void;
  /** «📲 Cobrar» de una guía vencida: WhatsApp de cobro al courier. */
  onCharge: (guide: GuideLiquidation) => void;
  /** Botón WA: recordatorio a los clientes si hay pedidos en agencia; si no, mensaje al courier. */
  onWhatsApp: (guide: GuideLiquidation) => void;
  /** FEAT-43 T3: couriers (courierKey) que dejan los paquetes en Shalom. */
  dropsAtShalom?: Set<string>;
}) {
  const selectable = guides.filter((g) => g.chargeType !== "C" && !CLOSED.has(g.status));
  // FEAT-43 T3: «Te deben tus clientes» solo con la versión 2.3.
  const v23 = guides.some((g) => g.clientesDeben !== undefined);
  const columns = v23 ? COLUMNS.flatMap((h) => (h === "Neto" ? [h, "Te deben tus clientes"] : [h])) : COLUMNS;
  const allSelected = selectable.length > 0 && selectable.every((g) => selected.has(g.guideId));
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr>
            <th className="w-8 border-b bg-muted/40 px-2 py-1.5">
              <Checkbox
                aria-label="Seleccionar todas las guías"
                checked={allSelected}
                disabled={!selectable.length}
                onCheckedChange={(value) => onToggleAll(value === true)}
              />
            </th>
            {columns.map((h) => (
              <th
                key={h}
                className={`whitespace-nowrap border-b bg-muted/40 px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[.04em] text-muted-foreground/70 ${
                  h === "Acciones" ? `${STICKY} text-right` : "text-left"
                }`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {guides.map((g) => {
            const status = STATUS_INFO[g.status];
            const days = daysBadge(g);
            const isA = g.chargeType === "A";
            // Vencida: se puede reclamar por WhatsApp o registrar lo que el courier ya pagó.
            const overdueDebt = g.status === "vencido" && courierOwed(g) > 0;
            const chargeable = overdueDebt && g.counts.en_agencia === 0;
            const registerPayment = overdueDebt && (
              <button
                type="button"
                className={`${BTN} bg-[#027778] text-white hover:bg-[#026263]`}
                aria-label={`Registrar pago de ${g.guideNumber}`}
                onClick={() => onOpen(g, "payment")}
              >
                💵 Registrar pago
              </button>
            );
            return (
              <tr key={g.guideId} className="cursor-pointer border-b border-border/50 last:border-b-0 hover:bg-muted/30" onClick={() => onOpen(g)}>
                <td className="px-2 py-[9px]" onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    aria-label={`Seleccionar ${g.guideNumber}`}
                    checked={selected.has(g.guideId)}
                    disabled={!selectable.includes(g)}
                    onCheckedChange={() => onToggle(g.guideId)}
                  />
                </td>
                <td className="px-2 py-[9px]">
                  <div className="whitespace-nowrap text-xs font-bold">{g.guideNumber}</div>
                  <div className="mt-px text-[10px] text-muted-foreground/70">{dayLabel(g.dispatchDate)}</div>
                </td>
                <td className="px-2 py-[9px] font-medium">
                  <span className="line-clamp-2 min-w-[90px] max-w-[130px]" title={g.courierName}>
                    {g.courierName}
                  </span>
                  {dropsAtShalom?.has(g.courierKey) && <span className="text-[10px] font-normal text-muted-foreground">deja en Shalom</span>}
                </td>
                <td className="px-2 py-[9px]">
                  {g.score ? (
                    <span className={`whitespace-nowrap rounded-full px-[7px] py-0.5 text-[10px] font-bold ${SCORE_INFO[g.score].badge}`}>
                      {SCORE_INFO[g.score].label}
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-2 py-[9px]">
                  <span className={`whitespace-nowrap rounded-[4px] px-[7px] py-0.5 text-[10px] font-semibold ${CHARGE_TYPE_INFO[g.chargeType].tag}`}>
                    {CHARGE_TYPE_INFO[g.chargeType].short}
                  </span>
                </td>
                <td className="px-2 py-[9px]">
                  <OrdersCell g={g} />
                </td>
                <td className="whitespace-nowrap px-2 py-[9px] font-semibold tabular-nums">{isA && g.codBruto ? soles(g.codBruto) : "—"}</td>
                <td className="whitespace-nowrap px-2 py-[9px] font-semibold tabular-nums text-[#15803d] dark:text-emerald-400">
                  {isA && g.adelantos ? `−${soles(g.adelantos)}` : "—"}
                </td>
                <td className="whitespace-nowrap px-2 py-[9px] font-bold tabular-nums">{isA && g.codNeto ? soles(g.codNeto) : "—"}</td>
                <td className="whitespace-nowrap px-2 py-[9px] font-semibold tabular-nums text-[#dc2626] dark:text-red-400">
                  {g.costs.total ? `−${soles(g.costs.total)}` : "—"}
                  {/* FEAT-39 T5 R7 */}
                  {g.costsStatus === "tarifa" && <div className="mt-px text-[10px] font-normal text-muted-foreground">según tarifa</div>}
                  {g.costsStatus === "faltan" && <div className="mt-px text-[10px] font-medium text-[#d97706] dark:text-amber-400">faltan tarifas</div>}
                  {g.costsStatus === "real" && <div className="mt-px text-[10px] font-medium text-[#15803d] dark:text-emerald-400">costos reales</div>}
                </td>
                <td className="whitespace-nowrap px-2 py-[9px] tabular-nums">
                  <NetoCell g={g} />
                </td>
                {v23 && (
                  <td className="whitespace-nowrap px-2 py-[9px] font-semibold tabular-nums text-[#a8480c] dark:text-amber-400">
                    {g.clientesDeben ? soles(g.clientesDeben) : <span className="font-normal text-muted-foreground">—</span>}
                  </td>
                )}
                <td className="px-2 py-[9px]">
                  <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ${status.pill}`}>
                    {status.label}
                    {g.sending && " ⚡"}
                  </span>
                  {g.pendingPayments !== 0 && <p className="mt-0.5 text-[10px] text-[#92400e] dark:text-amber-300">Pago por aprobar</p>}
                </td>
                <td className="px-2 py-[9px]">
                  <span className={`whitespace-nowrap rounded-[4px] px-1.5 py-0.5 text-[11px] font-bold ${TONE_CLASS[days.tone]}`}>{days.text}</span>
                </td>
                <td className={`${STICKY} px-2 py-[9px]`} onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-end gap-[3px]">
                    {CLOSED.has(g.status) ? (
                      <button type="button" className={`${BTN} border bg-background font-normal text-foreground/80`} onClick={() => onOpen(g)}>
                        Ver
                      </button>
                    ) : g.counts.en_agencia > 0 ? (
                      <>
                        <button
                          type="button"
                          className={`${BTN} border border-[#bfdbfe] bg-[#eff6ff] font-normal text-[#1d4ed8] dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300`}
                          onClick={() => onOpen(g, "agency")}
                          aria-label={`Agencia ${g.counts.en_agencia} de ${g.guideNumber}`}
                        >
                          🏪({g.counts.en_agencia})
                        </button>
                        {registerPayment}
                      </>
                    ) : chargeable ? (
                      <>
                        <button
                          type="button"
                          className={`${BTN} border border-[#fca5a5] bg-[#fee2e2] text-[#dc2626] hover:bg-[#dc2626] hover:text-white dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300`}
                          onClick={() => onCharge(g)}
                        >
                          📲 Cobrar
                        </button>
                        {registerPayment}
                      </>
                    ) : (
                      <button type="button" className={`${BTN} bg-[#f59e0b] text-white hover:bg-[#d97706]`} onClick={() => onOpen(g)}>
                        $ Gestionar
                      </button>
                    )}
                    {/* En una vencida «📲 Cobrar» ya es este mismo WhatsApp. */}
                    {!CLOSED.has(g.status) && !chargeable && (
                      <button
                        type="button"
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] border border-[#a5d6a7] bg-[#e8f5e9] text-[#27ae60] dark:border-emerald-500/30 dark:bg-emerald-500/10"
                        aria-label={`WhatsApp de ${g.guideNumber}`}
                        title={g.counts.en_agencia > 0 ? "Recordatorio a los clientes con pedidos en agencia" : `Escribir a ${g.courierName}`}
                        onClick={() => onWhatsApp(g)}
                      >
                        <WhatsAppIcon className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
          {!guides.length && (
            <tr>
              <td colSpan={columns.length + 1} className="py-12 text-center text-sm text-muted-foreground">
                No hay guías con esos filtros.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
