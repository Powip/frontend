"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  getLiveWarehouses,
  liveAdminError,
  updateLiveConfig,
} from "./liveService";
import { LiveErrorBanner } from "./LiveShared";
import type { LiveWarehouses } from "./types";

/**
 * «Almacén del live»: de qué almacén salen los pedidos de esta tienda, como en Registrar venta.
 * Lista los almacenes activos de la empresa (los vinculados a la tienda primero). Sin elección,
 * el live usa el almacén por defecto de la tienda.
 */
export default function LiveWarehousePicker({
  storeId,
  onChanged,
  fallbackMessage,
}: {
  storeId: string;
  /** Se llama después de guardar, para que la pantalla recargue stock y productos. */
  onChanged: () => void;
  /** Texto que explica por qué hoy no hay almacén, si el servidor no lo trae. */
  fallbackMessage?: string;
}) {
  const selectId = useId();
  const [data, setData] = useState<LiveWarehouses | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [choice, setChoice] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    getLiveWarehouses(storeId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result);
        setChoice(result.chosenId ?? result.effective?.id ?? "");
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setError(liveAdminError(cause));
      });
    return () => controller.abort();
  }, [storeId, attempt]);

  async function save(warehouseId: string | null) {
    setSaving(true);
    setError(null);
    try {
      await updateLiveConfig(storeId, { warehouseId });
      toast.success(
        warehouseId
          ? "✓ Almacén del live actualizado"
          : "✓ El live usa el almacén por defecto de la tienda",
      );
      onChanged();
    } catch (cause) {
      setError(liveAdminError(cause));
    } finally {
      setSaving(false);
    }
  }

  if (!data)
    return error ? (
      <LiveErrorBanner
        message={error}
        onRetry={() => setAttempt((n) => n + 1)}
      />
    ) : (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Cargando almacenes…
      </p>
    );

  const why = data.message ?? fallbackMessage;
  const unchanged = choice === (data.chosenId ?? data.effective?.id ?? "");
  return (
    <div className="space-y-3 text-sm">
      {!data.effective && why ? (
        <p role="status" className="text-amber-900">
          {why}
        </p>
      ) : null}
      {data.options.length ? (
        <div className="grid gap-1.5">
          <label htmlFor={selectId} className="font-medium">
            Almacén del live
          </label>
          <select
            id={selectId}
            className="h-9 rounded-lg border bg-background px-3 text-sm"
            value={choice}
            disabled={saving}
            onChange={(event) => setChoice(event.target.value)}
          >
            {!choice ? <option value="">Elige un almacén…</option> : null}
            {data.options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
                {option.isDefault
                  ? " · por defecto de la tienda"
                  : option.linked
                    ? " · vinculado a la tienda"
                    : ""}
              </option>
            ))}
          </select>
          <span className="text-xs text-muted-foreground">
            De este almacén sale el stock y los pedidos del live. Si no eliges
            uno, se usa el por defecto de la tienda.
          </span>
        </div>
      ) : (
        <p className="text-muted-foreground">
          No hay almacenes activos en tu empresa para elegir.
        </p>
      )}
      {data.inactive.length ? (
        <p className="text-xs text-muted-foreground">
          Inactivos (actívalos en Inventario para usarlos):{" "}
          {data.inactive.map((row) => row.name).join(", ")}.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {data.options.length ? (
          <Button
            type="button"
            size="sm"
            disabled={saving || !choice || unchanged}
            onClick={() => save(choice)}
          >
            {saving ? "Guardando…" : "Usar este almacén"}
          </Button>
        ) : null}
        {data.chosenId ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={saving}
            onClick={() => save(null)}
          >
            Usar el de la tienda
          </Button>
        ) : null}
        <Button asChild size="sm" variant="outline">
          <a href="/inventario">Ir a Inventario</a>
        </Button>
      </div>
    </div>
  );
}
