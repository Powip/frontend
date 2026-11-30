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
import { amountText, dayLabel, distributeBatch, limaToday, methodsFor, PAYMENT_METHOD_LABEL, payableAmount, paymentDirection, soles } from "./liquidationFormat";

/** FEAT-36 v3 (D12) — un depósito del courier (o un pago de flete) repartido en varias guías, de la más vieja a la más nueva. */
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
  const directions = new Set(guides.map((g) => paymentDirection(g)));
  const problem =
    couriers.size > 1
      ? "Elige guías de un solo courier."
      : directions.size > 1 || directions.has(null)
        ? "Las guías elegidas no van en la misma dirección (cobro al courier vs. pago de flete)."
        : null;
  const methods = guides[0] && !problem ? methodsFor(guides[0]) : [];
  const maxTotal = guides.reduce((s, g) => s + payableAmount(g), 0);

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
  const plan = useMemo(() => (valid ? distributeBatch(Number(total), guides) : { allocations: [], leftover: 0 }), [valid, total, guides]);

  const submit = async () => {
    if (problem || !method || !plan.allocations.length) return;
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
          method,
          paymentDate,
          reference: reference.trim() || undefined,
          observations: observations.trim() || undefined,
          allocations: plan.allocations.map((a) => ({ guideId: a.guideId, amount: amountText(a.amount) })),
        },
        file,
      );
      toast.success(`Pago conjunto registrado en ${result.guides} guía(s)${canApprove ? "" : ": queda por aprobar por Finanzas"}.`);
      onDone();
      onClose();
    } catch (error) {
      toast.error(liquidationErrorMessage(error, "No se pudo registrar el pago conjunto."));
    } finally {
      setSaving(false);
    }
  };
  const byId = new Map(guides.map((g) => [g.guideId, g]));

  return (
    <Dialog open={open} onOpenChange={(value) => !value && !saving && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>💵 Pago conjunto — {guides[0]?.courierName ?? ""}</DialogTitle>
          <DialogDescription>
            Un solo depósito repartido entre {guides.length} guía(s), de la más vieja a la más nueva. Mismo comprobante y n.º de operación.
          </DialogDescription>
        </DialogHeader>
        {problem ? (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{problem}</p>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="batch-total">Total del depósito (S/) · máx. {soles(maxTotal)}</Label>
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
                    <th className="px-3 py-2 text-right">Pendiente</th>
                    <th className="px-3 py-2 text-right">Se aplica</th>
                  </tr>
                </thead>
                <tbody>
                  {[...guides]
                    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
                    .map((g) => {
                      const applied = plan.allocations.find((a) => a.guideId === g.guideId)?.amount ?? 0;
                      return (
                        <tr key={g.guideId} className="border-t">
                          <td className="px-3 py-2 font-semibold">{byId.get(g.guideId)?.guideNumber}</td>
                          <td className="px-3 py-2">{dayLabel(g.dispatchDate)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{soles(payableAmount(g))}</td>
                          <td className={`px-3 py-2 text-right font-semibold tabular-nums ${applied ? "text-emerald-600" : "text-muted-foreground"}`}>{soles(applied)}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
              {plan.leftover > 0 && <p className="border-t px-3 py-2 text-xs text-red-600">Sobran {soles(plan.leftover)}: el total supera lo pendiente.</p>}
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button className="bg-[#027778] text-white hover:bg-[#026263]" disabled={!!problem || !method || !plan.allocations.length || saving} onClick={submit}>
            {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Registrar pago conjunto
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
