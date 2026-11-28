"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  getReassignCandidates,
  liquidationErrorMessage,
  reassignOrder,
  type CandidateItem,
  type LiquidationDetail,
  type LiquidationOrder,
  type ReassignCandidate,
} from "@/services/courierLiquidationsService";
import { dateTimeLabel, soles } from "./liquidationFormat";

function Items({ items }: { items: CandidateItem[] }) {
  if (!items.length) return <p className="text-xs text-muted-foreground">Sin productos.</p>;
  return (
    <ul className="space-y-1">
      {items.map((item, i) => (
        <li key={`${item.sku}-${i}`} className="flex justify-between gap-2 text-xs">
          <span>
            {item.quantity} × {item.name ?? "Producto"} {item.sku ? <span className="text-muted-foreground">({item.sku})</span> : null}
          </span>
          <span className="tabular-nums">{soles(item.price * item.quantity)}</span>
        </li>
      ))}
    </ul>
  );
}

const REASON_LABEL: Record<string, string> = {
  CUSTOMER_REJECTED: "Cliente rechazó",
  CUSTOMER_NOT_FOUND: "Cliente no ubicado",
  COURIER_RETURN: "Devuelto por el courier",
};

/** FEAT-36 v3 (spec §5.2, D9) — reemplaza un pedido rechazado por un pedido PREPARADO que viaja en la misma guía. */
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

  return (
    <Dialog open={open} onOpenChange={(value) => !value && close()}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="border-b p-5">
          <DialogTitle>🔄 Reasignar pedido rechazado — {order?.orderNumber}</DialogTitle>
          <DialogDescription>
            El pedido nuevo se agrega a la guía {guideNumber} y pasa a EN ENVÍO con el mismo courier.
          </DialogDescription>
        </DialogHeader>
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <section className="rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
            <p className="text-xs font-semibold uppercase text-amber-800 dark:text-amber-300">Pedido original</p>
            <div className="mt-1 flex flex-wrap items-start justify-between gap-2 text-sm">
              <div>
                <p className="font-semibold">
                  {order?.orderNumber} · {order?.customerName ?? "—"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {[order?.district, order?.province].filter(Boolean).join(", ") || "—"} · Motivo:{" "}
                  {REASON_LABEL[order?.cancellationReason ?? ""] ?? order?.cancellationReason ?? "Rechazado"}
                </p>
              </div>
              <div className="text-right">
                <p className="font-semibold tabular-nums">{soles(order?.total ?? 0)}</p>
                <p className="text-xs text-amber-800 dark:text-amber-300">Costo del fallo: {soles(order?.failedCost ?? 0)}</p>
              </div>
            </div>
            {original && (
              <div className="mt-2 border-t border-amber-200 pt-2 dark:border-amber-500/30">
                <Items items={original.items} />
              </div>
            )}
          </section>

          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar cliente, teléfono o n.º de pedido (pedidos PREPARADOS)"
              className="pl-9"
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
            <div className="space-y-2">
              {(query.data?.candidates ?? []).map((c) => {
                const isChosen = chosen?.orderId === c.orderId;
                return (
                  <div
                    key={c.orderId}
                    className={`rounded-lg border p-3 transition ${isChosen ? "border-[#027778] bg-teal-50/60 dark:bg-teal-500/10" : "hover:bg-muted/30"}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">
                          {c.orderNumber} · {c.customerName ?? "—"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {[c.district, c.province].filter(Boolean).join(", ") || "—"} · {dateTimeLabel(c.createdAt)}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {c.sameVariant ? (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">Misma variante</span>
                          ) : (
                            c.sameProduct && <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">Mismo producto</span>
                          )}
                          {c.sameCity && <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">Misma ciudad</span>}
                          {c.sameZone && <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">Misma zona</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold tabular-nums">{soles(c.total)}</span>
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setExpanded(expanded === c.orderId ? null : c.orderId)}>
                          <Eye className="mr-1 h-3.5 w-3.5" /> Ver pedido
                        </Button>
                        <Button
                          size="sm"
                          className={`h-7 px-3 text-xs ${isChosen ? "bg-[#027778] text-white hover:bg-[#026263]" : ""}`}
                          variant={isChosen ? "default" : "outline"}
                          onClick={() => setChosen(isChosen ? null : c)}
                        >
                          {isChosen ? "✓ Elegido" : "Elegir"}
                        </Button>
                      </div>
                    </div>
                    {expanded === c.orderId && (
                      <div className="mt-2 space-y-2 rounded-md bg-muted/40 p-2">
                        <Items items={c.items} />
                        <p className="text-xs">
                          📞 {c.customerPhone ?? "—"} · 📍 {c.address ?? "—"}
                        </p>
                        {c.notes && <p className="text-xs text-muted-foreground">Nota: {c.notes}</p>}
                        <p className="text-right text-xs font-semibold">Total del pedido: {soles(c.total)}</p>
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
            <section className="space-y-2 rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm dark:border-violet-500/30 dark:bg-violet-500/10">
              <p className="font-semibold text-violet-800 dark:text-violet-200">
                {order.orderNumber} → {chosen.orderNumber} en {guideNumber}
              </p>
              <ul className="list-disc space-y-0.5 pl-5 text-xs text-violet-900 dark:text-violet-200">
                <li>{order.orderNumber} queda como «🔄 Reasignado» (el costo del fallo se mantiene).</li>
                <li>
                  {chosen.orderNumber} ({chosen.customerName ?? "—"}) pasa a EN ENVÍO en esta guía; al entregarse su costo va como «Entrega reasignada».
                </li>
                <li>Stock: si {order.orderNumber} tiene una devolución por recibir en Inventario → Recepciones, recíbela como reingreso.</li>
              </ul>
              <Textarea
                placeholder="Nota (opcional)"
                maxLength={400}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                className="bg-background text-sm"
              />
            </section>
          )}
        </div>
        <DialogFooter className="border-t p-4">
          <Button variant="outline" onClick={close} disabled={saving}>
            Cancelar
          </Button>
          <Button className="bg-violet-600 text-white hover:bg-violet-700" disabled={!chosen || saving} onClick={confirm}>
            {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Confirmar reasignación
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
