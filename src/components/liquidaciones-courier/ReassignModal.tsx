"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  getReassignCandidates,
  liquidationErrorMessage,
  reassignOrder,
  type LiquidationDetail,
  type LiquidationOrder,
  type ReassignCandidate,
} from "@/services/courierLiquidationsService";
import { itemsLabel, limaToday, soles } from "./liquidationFormat";

const REASON_LABEL: Record<string, string> = {
  CUSTOMER_REJECTED: "Cliente rechazó",
  CLIENT_REJECTED: "Cliente rechazó",
  CUSTOMER_NOT_FOUND: "Destinatario ausente",
  DELIVERY_ISSUE: "Problema en la entrega",
  COURIER_RETURN: "Devuelto por el courier",
};
const city = (o: { district: string | null; province: string | null }) => o.province || o.district || "—";

/** «Hoy», «Ayer», «Hace 3d» (día de Lima). */
export function relativeDay(iso: string, today = limaToday()): string {
  const day = new Date(new Date(iso).getTime() - 5 * 3600_000).toISOString().slice(0, 10);
  const diff = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86400000);
  if (diff <= 0) return "Hoy";
  if (diff === 1) return "Ayer";
  return `Hace ${diff}d`;
}

/** FEAT-36 v3 (spec §5.2, D9) — modal de liqui.html: reemplaza un pedido rechazado por un pedido PREPARADO en la misma guía. */
export function ReassignModal({
  companyId,
  guideId,
  guideNumber,
  order,
  onClose,
  onDone,
}: {
  companyId: string;
  guideId: string;
  guideNumber: string;
  order: LiquidationOrder | null;
  onClose: () => void;
  onDone: (detail: LiquidationDetail) => void;
}) {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [chosen, setChosen] = useState<ReassignCandidate | null>(null);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(id);
  }, [search]);
  const open = !!order;
  const query = useQuery({
    queryKey: ["courier-liquidations", companyId, "candidates", guideId, order?.orderId, debounced],
    queryFn: ({ signal }) => getReassignCandidates(companyId, guideId, order!.orderId, debounced, signal),
    enabled: open,
  });
  const close = () => {
    setSearch("");
    setChosen(null);
    setNotes("");
    setExpanded(null);
    onClose();
  };
  const confirm = async () => {
    if (!order || !chosen) return;
    setSaving(true);
    try {
      const result = await reassignOrder(companyId, guideId, order.orderId, { newOrderId: chosen.orderId, notes: notes.trim() || undefined });
      toast.success(result.mensaje);
      onDone(result.detail);
      close();
    } catch (error) {
      toast.error(liquidationErrorMessage(error, "No se pudo reasignar el pedido."));
    } finally {
      setSaving(false);
    }
  };
  const original = query.data?.original;
  const reason = order?.cancellationReason ? (REASON_LABEL[order.cancellationReason] ?? order.cancellationReason) : "Sin especificar";

  return (
    <Dialog open={open} onOpenChange={(value) => !value && close()}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden rounded-xl p-0 sm:max-w-[640px]">
        <div className="border-b border-border/60 bg-[#fffbeb] px-5 py-[13px] pr-12 dark:bg-amber-500/10">
          <DialogTitle className="text-sm font-bold">🔄 Reasignar pedido rechazado</DialogTitle>
          <DialogDescription className="sr-only">
            El pedido nuevo se agrega a la guía {guideNumber} y pasa a EN ENVÍO con el mismo courier.
          </DialogDescription>
        </div>
        <div className="relative min-h-0 flex-1 overflow-y-auto px-5 py-3.5">
          <p className="mb-[7px] text-[10px] font-semibold uppercase tracking-[.05em] text-[#dc2626]">Pedido rechazado — producto actualmente con el courier</p>
          <div className="mb-2.5 space-y-0.5 rounded-lg border border-[#fca5a5] bg-[#fff5f5] px-3 py-[9px] text-xs dark:border-red-500/30 dark:bg-red-500/10">
            {[
              ["Orden", order?.orderNumber ?? "—"],
              ["Cliente original", `${order?.customerName ?? "—"} · ${order ? city(order) : "—"}`],
              ["Producto", original ? itemsLabel(original.items) || "—" : "…"],
              ["Valor", soles(order?.total ?? 0)],
              ["Motivo", reason],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3">
                <span className="text-muted-foreground">{label}</span>
                <span className="text-right font-semibold">{value}</span>
              </div>
            ))}
          </div>
          <div className="mb-[11px] flex items-start gap-1.5 rounded-[7px] border border-[#fde68a] bg-[#fffbeb] px-[11px] py-[7px] text-[11px] leading-normal text-[#92400e] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            ⚠️
            <div>
              <strong>Costos que se suman a la liquidación:</strong>
              <br />
              1. El intento fallido: <strong>{soles(order?.failedCost ?? 0)}</strong> — ya registrado.
              <br />
              2. La entrega al nuevo cliente: se sumará cuando se confirme como ENTREGADO (tarifa de su ciudad).
              <br />
              El pedido reasignado vive en la misma guía {guideNumber}: el operador lo ve en Operaciones y en esta liquidación.
            </div>
          </div>

          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[.04em] text-muted-foreground">
            Seleccionar nuevo cliente — mismo producto, misma zona o ciudad
          </p>
          <div className="mb-[9px] flex items-center gap-1.5 rounded-[7px] border border-border bg-muted/40 px-[11px] py-[7px]">
            <Search className="h-3 w-3 shrink-0 text-muted-foreground/60" />
            <input
              className="flex-1 bg-transparent text-xs outline-none"
              placeholder="Buscar por nombre, teléfono o ORD-..."
              aria-label="Buscar pedido preparado"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {query.isLoading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Buscando pedidos preparados…
            </p>
          ) : query.isError ? (
            <p className="text-sm text-red-600">{liquidationErrorMessage(query.error, "No se pudieron cargar los candidatos.")}</p>
          ) : (
            <div className="flex max-h-[280px] flex-col gap-[5px] overflow-y-auto">
              {(query.data?.candidates ?? []).map((c) => {
                const isChosen = chosen?.orderId === c.orderId;
                const isOpen = expanded === c.orderId;
                return (
                  <div
                    key={c.orderId}
                    className={`shrink-0 overflow-hidden rounded-[9px] border-[1.5px] bg-card transition-colors ${isChosen ? "border-[#027778]" : "border-border hover:border-muted-foreground/40"}`}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      aria-pressed={isChosen}
                      aria-label={`Elegir ${c.orderNumber}`}
                      className="flex cursor-pointer items-center gap-2 px-3 py-[9px]"
                      onClick={() => setChosen(isChosen ? null : c)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setChosen(isChosen ? null : c);
                        }
                      }}
                    >
                      <span className="w-20 shrink-0 text-[11px] font-bold">{c.orderNumber}</span>
                      <span className="min-w-0 flex-1 text-[11px] text-muted-foreground">
                        {c.customerName ?? "—"}
                        {c.notes && <span className="ml-1 text-[9px] font-semibold text-[#7c3aed]">{c.notes.slice(0, 40)}</span>}
                        <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
                          {c.sameVariant ? (
                            <span className="rounded bg-[#dcfce7] px-1 text-[9px] font-semibold text-[#15803d]">Misma variante</span>
                          ) : (
                            c.sameProduct && <span className="rounded bg-[#dcfce7] px-1 text-[9px] font-semibold text-[#15803d]">Mismo producto</span>
                          )}
                          {c.sameZone && !c.sameCity && <span className="rounded bg-[#ede9fe] px-1 text-[9px] font-semibold text-[#6d28d9]">Misma zona</span>}
                        </span>
                      </span>
                      <span className="shrink-0 rounded bg-[#f0fdf4] px-1.5 py-0.5 text-[10px] font-semibold text-[#15803d] dark:bg-emerald-500/10 dark:text-emerald-300">
                        {city(c)}
                      </span>
                      <span className="shrink-0 text-[10px] text-muted-foreground/70">{relativeDay(c.createdAt)}</span>
                      <button
                        type="button"
                        className="ml-1 shrink-0 whitespace-nowrap rounded-[5px] border border-[#ddd6fe] bg-[#f5f3ff] px-[9px] py-[3px] text-[10px] font-semibold text-[#6d28d9] dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-300"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpanded(isOpen ? null : c.orderId);
                        }}
                      >
                        {isOpen ? "▴ Cerrar" : "👁 Ver pedido"}
                      </button>
                    </div>
                    {isOpen && (
                      <div className="border-t border-dashed border-border bg-muted/30 px-[13px] py-[11px]">
                        <p className="mb-[7px] text-[10px] font-semibold uppercase tracking-[.04em] text-muted-foreground">Detalle del pedido — {c.orderNumber}</p>
                        <div className="mb-[9px] flex flex-col gap-1">
                          {c.items.map((item, i) => (
                            <div key={`${item.sku}-${i}`} className="flex items-center gap-2 rounded-md border border-border bg-card px-[9px] py-1.5">
                              {item.imageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={item.imageUrl} alt="" className="h-[30px] w-[30px] shrink-0 rounded-[5px] object-cover" />
                              ) : (
                                <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[5px] bg-[#f0fdf4] text-[15px]">📦</span>
                              )}
                              <span className="flex-1 text-xs font-medium">{item.name ?? "Producto"}</span>
                              <span className="whitespace-nowrap text-[11px] font-bold text-[#027778]">×{item.quantity}</span>
                              <span className="whitespace-nowrap text-xs font-bold tabular-nums">{soles(item.price * item.quantity)}</span>
                            </div>
                          ))}
                          {!c.items.length && <p className="text-xs text-muted-foreground">Sin productos.</p>}
                        </div>
                        <div className="mb-1.5 grid grid-cols-2 gap-[5px]">
                          <div className="rounded-[5px] border border-border bg-card px-2 py-[5px]">
                            <div className="text-[9px] uppercase tracking-[.04em] text-muted-foreground/70">Teléfono</div>
                            <div className="mt-px text-[11px] font-semibold">📱 {c.customerPhone ?? "—"}</div>
                          </div>
                          <div className="rounded-[5px] border border-border bg-card px-2 py-[5px]">
                            <div className="text-[9px] uppercase tracking-[.04em] text-muted-foreground/70">Ciudad</div>
                            <div className="mt-px text-[11px] font-semibold">📍 {[c.district, c.province].filter(Boolean).join(", ") || "—"}</div>
                          </div>
                        </div>
                        <div className="mb-1.5 rounded-[5px] border border-border bg-card px-2 py-[5px]">
                          <div className="text-[9px] uppercase tracking-[.04em] text-muted-foreground/70">Dirección exacta</div>
                          <div className="mt-0.5 text-[11px] font-semibold">🏠 {c.address ?? "—"}</div>
                        </div>
                        {c.notes && <p className="mb-1.5 text-[11px] text-muted-foreground">Nota: {c.notes}</p>}
                        <div className="flex items-center justify-between rounded-md border border-[#bbf7d0] bg-[#f0fdf4] px-2.5 py-1.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                          <span className="text-[11px] font-semibold text-[#15803d] dark:text-emerald-300">Total del pedido</span>
                          <span className="text-sm font-extrabold tabular-nums text-[#15803d] dark:text-emerald-300">{soles(c.total)}</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              {!query.data?.candidates.length && (
                <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                  No hay pedidos PREPARADOS fuera de otras guías{debounced ? " con esa búsqueda" : ""}.
                </p>
              )}
            </div>
          )}

          {chosen && order && (
            <div className="mt-[11px] space-y-2 rounded-lg border border-[#bbf7d0] bg-[#f0fdf4] px-3 py-[9px] text-[11px] leading-relaxed text-[#15803d] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
              <p>
                <strong>Confirmar reasignación:</strong>
                <br />
                <strong>{order.orderNumber}</strong> ({order.customerName ?? "—"}) queda como 🔄 Reasignado (el costo del fallo se mantiene) ·{" "}
                <strong>
                  {chosen.orderNumber} ({chosen.customerName ?? "—"})
                </strong>{" "}
                pasará a EN ENVÍO y se agregará a la guía <strong>{guideNumber}</strong> · El courier va directo hacia {city(chosen)}
                {chosen.items.length ? ` · Productos: ${itemsLabel(chosen.items)}` : ""} · El costo de la entrega se sumará al desglose de esta guía.
                <br />
                Stock: si {order.orderNumber} tiene una devolución por recibir en Inventario → Recepciones, recíbela como reingreso.
              </p>
              <textarea
                placeholder="Nota (opcional)"
                aria-label="Nota de la reasignación"
                maxLength={400}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                className="w-full rounded-md border border-[#bbf7d0] bg-card px-2.5 py-1.5 text-xs text-foreground outline-none focus:border-[#027778] dark:border-emerald-500/30"
              />
            </div>
          )}
        </div>
        <div className="flex justify-end gap-[7px] border-t border-border/60 px-5 py-[11px]">
          <button
            type="button"
            className="rounded-[7px] border border-border bg-card px-3.5 py-[7px] text-xs text-muted-foreground hover:text-foreground"
            onClick={close}
            disabled={saving}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-[7px] bg-[#027778] px-4 py-[7px] text-xs font-semibold text-white disabled:opacity-45"
            disabled={!chosen || saving}
            onClick={confirm}
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Confirmar reasignación
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
