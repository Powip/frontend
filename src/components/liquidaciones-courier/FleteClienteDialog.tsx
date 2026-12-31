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

/** Shalom no recibe quién paga el flete: el negocio lo cambia en la página de Shalom y lo confirma en Powip. */
export const AVISO_SHALOM_NO_RECIBE =
  "Shalom no recibe este dato: cámbialo en la página de Shalom como pago en destino. Hasta que lo confirmes, el pedido queda «Falta confirmar en Shalom» y su flete se sigue descontando.";

export type FleteClienteModo = "corregir" | "deshacer" | "confirmar" | "cobrado";

export interface FleteClienteConfig {
  /** Pedidos que se pueden cambiar; empiezan todos marcados. */
  orders: LiquidationOrder[];
  /** `confirmado`: al corregir, el negocio marcó que ya lo dejó como pago en destino en la página de Shalom. */
  onConfirm: (orderIds: string[], motivo: string, confirmado: boolean) => Promise<void>;
  /**
   * «corregir» (por defecto): pasa a «lo paga el cliente». «deshacer»: vuelve a «paga el negocio» lo corregido aquí.
   * «confirmar»: en la página de Shalom quedó como pago en destino. «cobrado»: Shalom le cobró el flete al negocio.
   */
  modo?: FleteClienteModo;
}

const TITULO: Record<FleteClienteModo, [uno: string, varios: string]> = {
  corregir: [": el cliente pagó el flete", "El cliente pagó el flete en la agencia"],
  deshacer: [": volver a «el flete lo paga el negocio»", "Volver a «el flete lo paga el negocio»"],
  confirmar: [": confirmar en Shalom", "Confirmar en Shalom"],
  cobrado: [": Shalom me cobró el flete", "Shalom me cobró el flete"],
};
const DESCRIPCION: Record<FleteClienteModo, string> = {
  corregir: "Corrige pedidos ya registrados en Shalom. Queda guardado quién lo cambió y por qué.",
  deshacer:
    "Deshace la corrección hecha en esta liquidación. El flete vuelve a restarse del dinero de la prenda. Queda guardado quién lo cambió y por qué.",
  confirmar:
    "Confirma que en la página de Shalom el envío quedó como pago en destino. Desde ahí su flete ya no se descuenta. Queda quién y cuándo en el historial.",
  cobrado: "Shalom te cobró el flete. El pedido vuelve a «el flete lo paga el negocio» y su flete se descuenta. Queda en el historial.",
};
const pedidos = (n: number) => `${n} pedido${n === 1 ? "" : "s"}`;
const BOTON: Record<FleteClienteModo, [uno: string, varios: (n: number) => string]> = {
  corregir: ["Corregir", (n) => `Corregir ${pedidos(n)}`],
  deshacer: ["Deshacer", (n) => `Deshacer ${pedidos(n)}`],
  confirmar: ["Confirmar", (n) => `Confirmar ${pedidos(n)}`],
  cobrado: ["Volver a paga el negocio", (n) => `Volver a paga el negocio (${pedidos(n)})`],
};

/**
 * Caso Dealer: pedidos ya registrados en Shalom con «paga el negocio» (o sin dato) cuyo cliente pagó el flete en la
 * agencia. Corregirlo deja de descontar ese flete de la liquidación; a Shalom no se le avisa nada (no recibe quién paga).
 */
export function FleteClienteDialog({ config, onClose }: { config: FleteClienteConfig | null; onClose: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [enShalom, setEnShalom] = useState(false);
  const [current, setCurrent] = useState<FleteClienteConfig | null>(null);
  if (config !== current) {
    setCurrent(config);
    setMotivo("");
    setEnShalom(false);
    setPicked(new Set(config?.orders.map((o) => o.orderId) ?? []));
  }
  const orders = config?.orders ?? [];
  const modo: FleteClienteModo = config?.modo ?? "corregir";
  const undo = modo === "deshacer";
  const corregir = modo === "corregir";
  // Confirmar y «Shalom me cobró» no piden motivo (en «Shalom me cobró» es opcional).
  const pideMotivo = corregir || undo;
  const many = orders.length > 1;
  const chosen = orders.filter((o) => picked.has(o.orderId));
  // El flete deja de descontarse solo cuando queda confirmado en Shalom. Deshaciendo o con «Shalom me cobró», el costo
  // que vuelve recién se ve en el detalle recalculado.
  const ahorro = modo === "confirmar" || (corregir && enShalom) ? chosen.reduce((sum, o) => sum + (o.deliveryCost ?? 0), 0) : 0;
  const tooShort = pideMotivo && motivo.trim().length < FLETE_MOTIVO_MIN;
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
        corregir && enShalom,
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
          <DialogTitle>{many ? TITULO[modo][1] : `${orders[0]?.orderNumber ?? ""}${TITULO[modo][0]}`}</DialogTitle>
          <DialogDescription>{DESCRIPCION[modo]}</DialogDescription>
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
                      aria-label={`${BOTON[modo][0]} ${o.orderNumber}`}
                    />
                    <span className="w-[78px] shrink-0 font-semibold">{o.orderNumber}</span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{o.customerName ?? "—"}</span>
                    {o.deliveryCost ? <span className="shrink-0 tabular-nums text-[#dc2626]">−{soles(o.deliveryCost)}</span> : null}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {corregir && (
            <div className="space-y-2 rounded-md border border-[#fde68a] bg-[#fffbeb] px-2.5 py-2 text-[12px] text-[#92400e] dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <p>{AVISO_SHALOM_NO_RECIBE}</p>
              <label className="flex cursor-pointer items-start gap-2 font-medium">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-[#027778]"
                  checked={enShalom}
                  onChange={(e) => setEnShalom(e.target.checked)}
                />
                Ya lo dejé como pago en destino en la página de Shalom
              </label>
            </div>
          )}
          {ahorro > 0 && (
            <p className="rounded-md border border-[#bbf7d0] bg-[#f0fdf4] px-2.5 py-1.5 text-[12px] text-[#15803d] dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
              Deja de descontarse: <strong>{soles(ahorro)}</strong>
            </p>
          )}
          {modo !== "confirmar" && (
          <div className="space-y-1">
            <Label htmlFor="flete-cliente-motivo">{pideMotivo ? `Motivo (mínimo ${FLETE_MOTIVO_MIN} caracteres)` : "Motivo (opcional)"}</Label>
            <Textarea
              id="flete-cliente-motivo"
              maxLength={FLETE_MOTIVO_MAX}
              rows={3}
              placeholder={
                undo
                  ? "Ej.: me equivoqué de pedido, el flete lo paga la tienda"
                  : modo === "cobrado"
                    ? "Ej.: en Shalom quedó como pago en origen"
                    : "Ej.: el cliente pagó el flete al recoger en Shalom"
              }
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
            <p className="text-right text-[11px] text-muted-foreground">
              {motivo.length}/{FLETE_MOTIVO_MAX}
            </p>
          </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={submit} disabled={tooShort || !chosen.length || saving} className="bg-[#027778] text-white hover:bg-[#026263]">
            {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
            {many ? BOTON[modo][1](chosen.length) : BOTON[modo][0]}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
