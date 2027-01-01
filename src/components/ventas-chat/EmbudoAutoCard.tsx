"use client";
import { useEffect, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { crmError } from "@/services/crmService";
import { useCrmMe } from "@/hooks/useCrmMe";
import { useAutoStages, useAutoStagesActions } from "@/hooks/useCrmSaleProduct";
import type { AutoStagesConfig } from "@/types/crmSaleProduct";
import ConfirmDialog from "./ConfirmDialog";

type StageKey = "interesado" | "cotizado" | "link" | "pensando";

/** 42: etapas que el sistema mueve solo (Venta / Entregado ya se mueven siempre). */
export const AUTO_STAGE_ROWS: Array<[StageKey, string, string]> = [
  ["interesado", "Interesado", "Se detecta el producto de la conversación o el cliente pregunta el precio"],
  ["cotizado", "Cotizado", "Se envía un mensaje con precio, se arma el pedido en el panel o sale un rompe visto"],
  ["link", "Link enviado", "Se crea el POWIP Link"],
  ["pensando", "Lo está pensando", "El cliente leyó y no responde en las horas de abajo. Aquí arranca el seguimiento del producto"],
];

/** Tarjeta arriba del Embudo: «El embudo se mueve solo» (CRM v19, cap. 42). */
export default function EmbudoAutoCard() {
  const { isAdmin } = useCrmMe();
  const q = useAutoStages();
  const a = useAutoStagesActions();
  const [hours, setHours] = useState("4");
  const [confirmStale, setConfirmStale] = useState(false);
  const cfg = q.data;
  useEffect(() => {
    if (cfg) setHours(String(cfg.pensando_hours));
  }, [cfg]);

  if (q.isLoading) return null;
  if (q.isError || !cfg) return null;

  const save = (patch: Partial<AutoStagesConfig>) =>
    a.save.mutate(patch, {
      onSuccess: () => toast.success("Guardado"),
      onError: (e) => toast.error(crmError(e).message),
    });
  const saveHours = () => {
    const n = Math.round(Number(hours));
    if (!Number.isFinite(n) || n < 1 || n > 48) {
      toast.error("Las horas van de 1 a 48");
      setHours(String(cfg.pensando_hours));
      return;
    }
    if (n !== cfg.pensando_hours) save({ pensando_hours: n });
  };
  const busy = a.save.isPending || a.reorder.isPending || a.stale.isPending || a.undo.isPending;
  const disabled = !isAdmin || busy;

  return (
    <section className="rounded-xl border bg-card p-4" data-testid="embudo-auto-card" aria-label="El embudo se mueve solo">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
          <div>
            <h2 className="text-sm font-semibold">El embudo se mueve solo</h2>
            <p className="text-xs text-muted-foreground">
              Nunca retrocede de etapa ni mueve chats en Perdido, Venta o Entregado. Cada movimiento queda en el historial del chat.
              {!isAdmin && " Lo cambia el administrador."}
            </p>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <Switch checked={cfg.on} disabled={disabled} onCheckedChange={(v) => save({ on: v })} aria-label="El embudo se mueve solo" />
          {cfg.on ? "Prendido" : "Apagado"}
        </label>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {AUTO_STAGE_ROWS.map(([k, label, when]) => (
          <label key={k} className="flex items-start gap-2 rounded-lg border p-2.5 text-sm">
            <Switch
              checked={cfg[k]}
              disabled={disabled || !cfg.on}
              onCheckedChange={(v) => save({ [k]: v } as Partial<AutoStagesConfig>)}
              aria-label={`Pasa a ${label}`}
            />
            <span className="min-w-0">
              <span className="font-medium">Pasa a {label}</span>
              <span className="block text-xs text-muted-foreground">{when}</span>
            </span>
          </label>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <label className="flex items-center gap-2">
          <span>«Lo está pensando» después de</span>
          <Input
            type="number"
            min={1}
            max={48}
            value={hours}
            disabled={disabled || !cfg.on || !cfg.pensando}
            onChange={(e) => setHours(e.target.value)}
            onBlur={saveHours}
            className="h-8 w-20"
            aria-label="Horas sin respuesta"
          />
          <span>horas</span>
        </label>
        <label className="flex items-center gap-2">
          <Checkbox
            checked={cfg.count_phone_messages}
            disabled={disabled || !cfg.on}
            onCheckedChange={(v) => save({ count_phone_messages: v === true })}
          />
          <span>También cuentan los mensajes enviados desde el celular (WhatsApp por QR o app)</span>
        </label>
      </div>

      {isAdmin && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !cfg.on}
            onClick={() =>
              a.reorder.mutate(undefined, {
                onSuccess: (r) => toast.success(r.moved ? `Se ordenaron ${r.moved} chats` : "No había chats para mover"),
                onError: (e) => toast.error(crmError(e).message),
              })
            }
          >
            {a.reorder.isPending && <Loader2 className="animate-spin" />}
            Ordenar los chats ahora
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirmStale(true)}>
            Chats viejos sin respuesta → Perdido
          </Button>
          {cfg.lastStale && (
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              Último: {cfg.lastStale.count} chats a Perdido.
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  a.undo.mutate(undefined, {
                    onSuccess: (r) => toast.success(`Se devolvieron ${r.restored} chats`),
                    onError: (e) => toast.error(crmError(e).message),
                  })
                }
              >
                Deshacer
              </Button>
            </span>
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirmStale}
        title="Chats viejos sin respuesta → Perdido"
        confirmLabel="Pasar a Perdido"
        description="Los chats sin respuesta del cliente por más de 7 días pasan a Perdido con el motivo «Sin respuesta». Se puede deshacer; y si el cliente vuelve a escribir, el chat vuelve a su etapa."
        onCancel={() => setConfirmStale(false)}
        onConfirm={() => {
          setConfirmStale(false);
          a.stale.mutate(undefined, {
            onSuccess: (r) => toast.success(r.moved ? `${r.moved} chats pasaron a Perdido` : "No había chats viejos"),
            onError: (e) => toast.error(crmError(e).message),
          });
        }}
      />
    </section>
  );
}
