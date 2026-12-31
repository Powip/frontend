"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { LiquidationOrder } from "@/services/courierLiquidationsService";
import { soles } from "./liquidationFormat";

export const FLETE_MOTIVO_MIN = 3;
export const FLETE_MOTIVO_MAX = 200;

export interface FleteClienteConfig {
  /** Pedidos que se pueden corregir; empiezan todos marcados. */
  orders: LiquidationOrder[];
  onConfirm: (orderIds: string[], motivo: string) => Promise<void>;
  /** «deshacer»: vuelve a «paga el negocio» lo corregido aquí; por defecto corrige a «lo paga el cliente». */
  modo?: "corregir" | "deshacer";
}

/**
 * Caso Dealer: pedidos ya registrados en Shalom con «paga el negocio» (o sin dato) cuyo cliente pagó el flete en la
 * agencia. Corregirlo deja de descontar ese flete de la liquidación; a Shalom no se le avisa nada (no recibe quién paga).
 */
export function FleteClienteDialog({ config, onClose }: { config: FleteClienteConfig | null; onClose: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [current, setCurrent] = useState<FleteClienteConfig | null>(null);
  if (config !== current) {
    setCurrent(config);
    setMotivo("");
    setPicked(new Set(config?.orders.map((o) => o.orderId) ?? []));
  }
  const orders = config?.orders ?? [];
  const undo = config?.modo === "deshacer";
  const many = orders.length > 1;
  const chosen = orders.filter((o) => picked.has(o.orderId));
  // Deshaciendo, el costo de esos pedidos hoy es 0: el que vuelve recién se ve en el detalle recalculado.
  const ahorro = undo ? 0 : chosen.reduce((sum, o) => sum + (o.deliveryCost ?? 0), 0);
  const tooShort = motivo.trim().length < FLETE_MOTIVO_MIN;
  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const submit = async () => {
    if (!config || tooShort || !chosen.length) return;
    setSaving(true);
    try {
      await config.onConfirm(
        chosen.map((o) => o.orderId),
        motivo.trim(),
      );
      onClose();
    } catch {
      // El llamador ya mostró el error; el diálogo queda abierto para corregir.
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open={!!config} onOpenChange={(value) => !value && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {undo
              ? `${many ? "Volver" : `${orders[0]?.orderNumber ?? ""}: volver`} a «el flete lo paga el negocio»`
              : many
                ? "El cliente pagó el flete en la agencia"
                : `${orders[0]?.orderNumber ?? ""}: el cliente pagó el flete`}
          </DialogTitle>
          <DialogDescription>
            {undo
              ? "Deshace la corrección hecha en esta liquidación. El flete vuelve a restarse del dinero de la prenda. Queda guardado quién lo cambió y por qué."
              : "Corrige pedidos ya registrados en Shalom. Su flete deja de restarse del dinero de la prenda en esta liquidación. Queda guardado quién lo cambió y por qué."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {many && (
            <fieldset className="space-y-1">
              <legend className="mb-1 text-[12px] font-medium">Pedidos ({chosen.length} de {orders.length})</legend>
              <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-border p-1.5">
                {orders.map((o) => (
                  <label key={o.orderId} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[12px] hover:bg-muted">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[#027778]"
                      checked={picked.has(o.orderId)}
                      onChange={() => toggle(o.orderId)}
                      aria-label={`${undo ? "Deshacer" : "Corregir"} ${o.orderNumber}`}
                    />
                    <span className="w-[78px] shrink-0 font-semibold">{o.orderNumber}</span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{o.customerName ?? "—"}</span>
                    {o.deliveryCost ? <span className="shrink-0 tabular-nums text-[#dc2626]">−{soles(o.deliveryCost)}</span> : null}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {ahorro > 0 && (
            <p className="rounded-md border border-[#bbf7d0] bg-[#f0fdf4] px-2.5 py-1.5 text-[12px] text-[#15803d] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
              Deja de descontarse: <strong>{soles(ahorro)}</strong>
            </p>
          )}
          <div className="space-y-1">
            <Label htmlFor="flete-cliente-motivo">Motivo (mínimo {FLETE_MOTIVO_MIN} caracteres)</Label>
            <Textarea
              id="flete-cliente-motivo"
              maxLength={FLETE_MOTIVO_MAX}
              rows={3}
              placeholder={undo ? "Ej.: me equivoqué de pedido, el flete lo paga la tienda" : "Ej.: el cliente pagó el flete al recoger en Shalom"}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
            <p className="text-right text-[11px] text-muted-foreground">
              {motivo.length}/{FLETE_MOTIVO_MAX}
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={submit} disabled={tooShort || !chosen.length || saving} className="bg-[#027778] text-white hover:bg-[#026263]">
            {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
            {many ? `${undo ? "Deshacer" : "Corregir"} ${chosen.length} pedido${chosen.length === 1 ? "" : "s"}` : undo ? "Deshacer" : "Corregir"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
