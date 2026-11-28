"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { WhatsAppIcon } from "@/components/shared/WhatsAppIcon";
import type { GuideLiquidation } from "@/services/courierLiquidationsService";
import {
  CHARGE_TYPE_INFO,
  dayLabel,
  daysBadge,
  negSoles,
  SCORE_INFO,
  signedSoles,
  soles,
  paymentDirection,
  STATUS_INFO,
  TONE_CLASS,
} from "./liquidationFormat";

function NetoCell({ g }: { g: GuideLiquidation }) {
  if (g.status === "liquidado") return <span className="font-bold text-emerald-600 dark:text-emerald-400">✓ {signedSoles(g.neto)}</span>;
  if (g.chargeType === "C") return <span className="text-muted-foreground">—</span>;
  if (g.chargeType === "B" || g.neto < 0)
    return (
      <span className="font-bold text-blue-600 dark:text-blue-400" title="El negocio le debe el flete al courier">
        Flete: {soles(Math.abs(g.saldo))}
      </span>
    );
  return <span className="font-bold text-amber-600 dark:text-amber-400">{soles(g.saldo)}</span>;
}

function OrdersCell({ g }: { g: GuideLiquidation }) {
  const c = g.counts;
  return (
    <span className="whitespace-nowrap">
      <span className="font-semibold">{c.total}</span>
      {c.en_agencia > 0 && <span className="ml-1 text-xs font-semibold text-blue-600">({c.en_agencia}ag)</span>}
      {c.fallido > 0 && <span className="ml-1 text-xs font-semibold text-amber-600">⚠{c.fallido}</span>}
      {c.reasignado > 0 && <span className="ml-1 text-xs font-semibold text-violet-600">🔄{c.reasignado}</span>}
      {c.en_envio > 0 && <span className="ml-1 text-xs font-semibold text-orange-600">⚡{c.en_envio}</span>}
    </span>
  );
}

export function GuidesTable({
  guides,
  selected,
  onToggle,
  onToggleAll,
  onOpen,
  onWhatsApp,
}: {
  guides: GuideLiquidation[];
  selected: Set<string>;
  onToggle: (guideId: string) => void;
  onToggleAll: (checked: boolean) => void;
  onOpen: (guide: GuideLiquidation, focus?: "agency" | "payment") => void;
  onWhatsApp: (guide: GuideLiquidation) => void;
}) {
  const selectable = guides.filter((g) => g.chargeType !== "C" && g.status !== "incobrable" && g.status !== "liquidado");
  const allSelected = selectable.length > 0 && selectable.every((g) => selected.has(g.guideId));
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/30">
            <TableHead className="w-8">
              <Checkbox
                aria-label="Seleccionar todas las guías"
                checked={allSelected}
                disabled={!selectable.length}
                onCheckedChange={(value) => onToggleAll(value === true)}
              />
            </TableHead>
            {["Nº Guía", "Courier", "Score", "Tipo cobro", "Pedidos", "COD bruto", "Adelantos", "COD neto courier", "Costos", "Neto", "Estado", "Días"].map(
              (h) => (
                <TableHead key={h} className="whitespace-nowrap text-xs font-semibold uppercase tracking-wider">
                  {h}
                </TableHead>
              ),
            )}
            <TableHead className="text-right text-xs font-semibold uppercase tracking-wider">Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {guides.map((g) => {
            const status = STATUS_INFO[g.status];
            const days = daysBadge(g);
            const canSelect = selectable.includes(g);
            const isA = g.chargeType === "A";
            return (
              <TableRow key={g.guideId} className="cursor-pointer hover:bg-muted/20" onClick={() => onOpen(g)}>
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    aria-label={`Seleccionar ${g.guideNumber}`}
                    checked={selected.has(g.guideId)}
                    disabled={!canSelect}
                    onCheckedChange={() => onToggle(g.guideId)}
                  />
                </TableCell>
                <TableCell>
                  <p className="font-bold">{g.guideNumber}</p>
                  <p className="text-xs text-muted-foreground">{dayLabel(g.dispatchDate)}</p>
                </TableCell>
                <TableCell className="whitespace-nowrap">{g.courierName}</TableCell>
                <TableCell>
                  {g.score ? (
                    <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ${SCORE_INFO[g.score].badge}`}>
                      {SCORE_INFO[g.score].label}
                    </span>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell>
                  <span className={`whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold ${CHARGE_TYPE_INFO[g.chargeType].tag}`}>
                    {CHARGE_TYPE_INFO[g.chargeType].short}
                  </span>
                </TableCell>
                <TableCell>
                  <OrdersCell g={g} />
                </TableCell>
                <TableCell className="whitespace-nowrap tabular-nums">{isA && g.codBruto ? soles(g.codBruto) : "—"}</TableCell>
                <TableCell className="whitespace-nowrap tabular-nums text-emerald-600 dark:text-emerald-400">
                  {isA && g.adelantos ? negSoles(g.adelantos) : "—"}
                </TableCell>
                <TableCell className="whitespace-nowrap font-semibold tabular-nums">{isA ? soles(g.codNeto) : "—"}</TableCell>
                <TableCell className="whitespace-nowrap tabular-nums text-red-600 dark:text-red-400">{g.costs.total ? negSoles(g.costs.total) : "—"}</TableCell>
                <TableCell className="whitespace-nowrap tabular-nums">
                  <NetoCell g={g} />
                </TableCell>
                <TableCell>
                  <span className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${status.pill}`}>
                    {status.label}
                    {g.sending && " ⚡"}
                  </span>
                  {g.pendingPayments !== 0 && <p className="mt-0.5 text-[10px] text-amber-700">Pago por aprobar</p>}
                </TableCell>
                <TableCell>
                  <span className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-semibold ${TONE_CLASS[days.tone]}`}>{days.text}</span>
                </TableCell>
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-end gap-1">
                    {g.counts.en_agencia > 0 && (
                      <Button size="sm" variant="outline" className="h-7 border-blue-200 px-2 text-xs text-blue-700" onClick={() => onOpen(g, "agency")}>
                        Agencia {g.counts.en_agencia}
                      </Button>
                    )}
                    {g.status === "liquidado" || g.status === "sin_cod" || g.status === "incobrable" ? (
                      <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => onOpen(g)}>
                        Ver
                      </Button>
                    ) : g.status === "vencido" ? (
                      <Button size="sm" className="h-7 bg-red-600 px-2 text-xs text-white hover:bg-red-700" onClick={() => onOpen(g, "payment")}>
                        Cobrar
                      </Button>
                    ) : (
                      <Button size="sm" className="h-7 bg-amber-500 px-2 text-xs text-white hover:bg-amber-600" onClick={() => onOpen(g, "payment")}>
                        Gestionar
                      </Button>
                    )}
                    {/* El mensaje de cobro solo tiene sentido cuando el courier le debe al negocio. */}
                    {paymentDirection(g) === "courier" && g.saldo > 0 && g.status !== "incobrable" && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-emerald-600"
                        aria-label={`WhatsApp al courier de ${g.guideNumber}`}
                        onClick={() => onWhatsApp(g)}
                      >
                        <WhatsAppIcon className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
          {!guides.length && (
            <TableRow>
              <TableCell colSpan={14} className="py-12 text-center text-muted-foreground">
                No hay guías con esos filtros.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
