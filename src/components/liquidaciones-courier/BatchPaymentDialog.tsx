"use client";

import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  createBatchPayment,
  liquidationErrorMessage,
  validateProof,
  type GuideLiquidation,
  type PaymentMethod,
} from "@/services/courierLiquidationsService";
import {
  amountText,
  BUSINESS_METHODS,
  COURIER_METHODS,
  dayLabel,
  limaToday,
  PAYMENT_METHOD_LABEL,
  payableAmount,
  paymentDirection,
  planNetBatch,
  soles,
} from "./liquidationFormat";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * FEAT-36 v3 (D12) — un depósito del courier (o un pago de flete) repartido en varias guías, de la más vieja a la más nueva.
 * Pago conjunto NETO: si entre las guías hay cobros (el courier rinde) y fletes (el negocio paga), se restan y se registra
 * un solo pago por el neto, con un método, una referencia y un comprobante; cada guía queda liquidada.
 */
export function BatchPaymentDialog({
  companyId,
  guides,
  canApprove,
  open,
  onClose,
  onDone,
}: {
  companyId: string;
  guides: GuideLiquidation[];
  canApprove: boolean;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const couriers = new Set(guides.map((g) => g.courierKey));
  const overview = useMemo(() => planNetBatch(0, guides), [guides]);
  const problem =
    couriers.size > 1
      ? "Elige guías de un solo courier."
      : !overview.allocations.length && !overview.collections && !overview.freight
        ? "Las guías elegidas no tienen saldo por registrar."
        : null;
  // Con neto 0 (cobros = fletes) no se mueve dinero: no hay total ni método que elegir.
  const compensated = overview.mixed && overview.direction === null;
  const methods = overview.direction === "courier" ? BUSINESS_METHODS : overview.direction === "negocio" ? COURIER_METHODS : [];
  const maxTotal = overview.maxTotal;

  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [total, setTotal] = useState("");
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const [reference, setReference] = useState("");
  const [paymentDate, setPaymentDate] = useState(limaToday());
  const [observations, setObservations] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setRequestId(crypto.randomUUID());
      setTotal(maxTotal ? amountText(maxTotal) : "");
      setMethod(methods[0] ?? "");
      setReference("");
      setObservations("");
      setFile(null);
      setPaymentDate(limaToday());
    }
  }
  const valid = /^\d{1,10}(\.\d{1,2})?$/.test(total.trim()) && Number(total) > 0;
  const plan = useMemo(() => planNetBatch(valid && !compensated ? Number(total) : 0, guides), [valid, compensated, total, guides]);
  const ready = compensated ? plan.allocations.length > 0 : valid && plan.allocations.length > 0;
  const needsMethod = !compensated && plan.cash > 0;

  const submit = async () => {
    if (problem || !ready || (needsMethod && !method)) return;
    if (plan.leftover > 0) {
      toast.error(`El total supera lo pendiente de las guías elegidas (${soles(maxTotal)}).`);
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
    setSaving(true);
    try {
      const result = await createBatchPayment(
        companyId,
        {
          requestId,
          method: needsMethod ? (method as PaymentMethod) : undefined,
          paymentDate,
          reference: reference.trim() || undefined,
          observations: observations.trim() || undefined,
          allocations: plan.allocations.map((a) => ({ guideId: a.guideId, amount: amountText(a.amount) })),
        },
        file,
      );
      toast.success(
        `${plan.mixed ? "Pago neto" : "Pago conjunto"} registrado en ${result.guides} guía(s)${canApprove ? "" : ": queda por aprobar por Finanzas"}.`,
      );
      onDone();
      onClose();
    } catch (error) {
      toast.error(liquidationErrorMessage(error, "No se pudo registrar el pago conjunto."));
    } finally {
      setSaving(false);
    }
  };
  const byId = new Map(guides.map((g) => [g.guideId, g]));
  const kindOf = (g: GuideLiquidation) => (payableAmount(g) > 0 ? (paymentDirection(g) === "negocio" ? "flete" : "cobro") : null);
  const collectionCount = guides.filter((g) => kindOf(g) === "cobro").length;
  const freightCount = guides.filter((g) => kindOf(g) === "flete").length;

  return (
    <Dialog open={open} onOpenChange={(value) => !value && !saving && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>💵 Pago conjunto — {guides[0]?.courierName ?? ""}</DialogTitle>
          <DialogDescription>
            {plan.mixed
              ? `Un solo pago neto para ${guides.length} guía(s): lo que el courier rinde menos los fletes que le debes. Mismo método, comprobante y n.º de operación.`
              : `Un solo depósito repartido entre ${guides.length} guía(s), de la más vieja a la más nueva. Mismo comprobante y n.º de operación.`}
          </DialogDescription>
        </DialogHeader>
        {problem ? (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{problem}</p>
        ) : (
          <div className="space-y-4">
            {plan.mixed && (
              <div className="rounded-lg border bg-muted/30 px-3 py-2.5 text-sm" aria-label="Resumen del pago neto">
                <div className="flex justify-between">
                  <span>Cobros del courier ({plural(collectionCount, "guía", "guías")})</span>
                  <span className="font-semibold tabular-nums text-emerald-700">{soles(overview.collections)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Menos fletes que le debes ({plural(freightCount, "guía", "guías")})</span>
                  <span className="font-semibold tabular-nums text-sky-700">− {soles(overview.freight)}</span>
                </div>
                <div className="mt-1.5 flex justify-between border-t pt-1.5 font-bold">
                  <span>
                    {overview.direction === "courier"
                      ? "Neto: el courier te debe"
                      : overview.direction === "negocio"
                        ? "Neto: le debes al courier"
                        : "Neto: queda compensado, sin dinero que mover"}
                  </span>
                  <span className="tabular-nums">{soles(Math.abs(overview.net))}</span>
                </div>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              {!compensated && (
                <>
                  <div className="space-y-1">
                    <Label htmlFor="batch-total">
                      {plan.mixed ? "Neto a pagar (S/)" : "Total del depósito (S/)"} · máx. {soles(maxTotal)}
                    </Label>
                    <Input id="batch-total" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label>Método</Label>
                    <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
                      <SelectTrigger aria-label="Método del pago conjunto">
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
                </>
              )}
              <div className="space-y-1">
                <Label htmlFor="batch-reference">Nº de operación</Label>
                <Input id="batch-reference" maxLength={100} value={reference} onChange={(e) => setReference(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="batch-date">Fecha</Label>
                <Input id="batch-date" type="date" max={limaToday()} value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="batch-proof">Comprobante (opcional)</Label>
                <Input id="batch-proof" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="batch-observations">Observaciones</Label>
                <Textarea id="batch-observations" maxLength={400} rows={2} value={observations} onChange={(e) => setObservations(e.target.value)} />
              </div>
            </div>
            <div className="rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Guía</th>
                    <th className="px-3 py-2">Fecha</th>
                    {plan.mixed && <th className="px-3 py-2">Concepto</th>}
                    <th className="px-3 py-2 text-right">Pendiente</th>
                    <th className="px-3 py-2 text-right">Se aplica</th>
                  </tr>
                </thead>
                <tbody>
                  {[...guides]
                    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
                    .map((g) => {
                      const row = plan.allocations.find((a) => a.guideId === g.guideId);
                      const applied = row?.amount ?? 0;
                      const kind = kindOf(g);
                      return (
                        <tr key={g.guideId} className="border-t">
                          <td className="px-3 py-2 font-semibold">{byId.get(g.guideId)?.guideNumber}</td>
                          <td className="px-3 py-2">{dayLabel(g.dispatchDate)}</td>
                          {plan.mixed && (
                            <td className="px-3 py-2">
                              {kind === "flete" ? (
                                <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-sky-700">Flete</span>
                              ) : kind === "cobro" ? (
                                <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">Cobro</span>
                              ) : (
                                "—"
                              )}
                            </td>
                          )}
                          <td className="px-3 py-2 text-right tabular-nums">{soles(payableAmount(g))}</td>
                          <td className={`px-3 py-2 text-right font-semibold tabular-nums ${applied ? "text-emerald-600" : "text-muted-foreground"}`}>{soles(applied)}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
              {plan.leftover > 0 && <p className="border-t px-3 py-2 text-xs text-red-600">Sobran {soles(plan.leftover)}: el total supera lo pendiente.</p>}
              {plan.mixed && !compensated && plan.leftover === 0 && plan.allocations.length > 0 && (
                <p className="border-t px-3 py-2 text-xs text-muted-foreground">
                  {plural(collectionCount, "guía de cobro", "guías de cobro")} y {plural(freightCount, "guía de flete", "guías de flete")}: el pago real es {soles(plan.cash)}
                  {plan.cash < maxTotal ? `; quedan ${soles(maxTotal - plan.cash)} pendientes.` : "; cada guía queda liquidada."}
                </p>
              )}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button className="bg-[#027778] text-white hover:bg-[#026263]" disabled={!!problem || !ready || (needsMethod && !method) || saving} onClick={submit}>
            {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} {compensated ? "Registrar compensación" : "Registrar pago conjunto"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
