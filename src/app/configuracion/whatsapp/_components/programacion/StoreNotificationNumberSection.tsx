"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { waButton } from "@/components/whatsapp/ui/wa-classes";
import {
  getWhatsAppNotificationNumber,
  saveWhatsAppNotificationNumber,
} from "@/features/whatsapp/api/notification-number.api";

interface Props {
  storeId: string;
  storeName?: string;
  canManage: boolean;
  /** Se llama tras guardar, para que la pantalla vuelva a pedir estado y números. */
  onSaved?: () => void;
}

/**
 * Número de los avisos de una tienda sin número propio. El negocio lo elige: si no elige,
 * la tienda no manda avisos. Sin número propio no se usa solo el de la empresa.
 */
export function StoreNotificationNumberSection({ storeId, storeName, canManage, onSaved }: Props) {
  const queryClient = useQueryClient();
  const key = ["whatsapp", "notification-number", storeId] as const;
  const query = useQuery({ queryKey: key, queryFn: () => getWhatsAppNotificationNumber(storeId) });
  const [picked, setPicked] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const data = query.data;
  // Tienda con número propio: no hay nada que elegir.
  if (!data || data.hasOwnNumber) return null;

  const selected = picked ?? data.chosenId ?? "";
  const changed = selected !== (data.chosenId ?? "");

  const save = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const saved = await saveWhatsAppNotificationNumber(storeId, selected);
      queryClient.setQueryData(key, saved);
      setPicked(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["whatsapp", "rules", storeId] }),
        queryClient.invalidateQueries({ queryKey: ["whatsapp", "accounts"] }),
      ]);
      onSaved?.();
      toast.success("Número de los avisos guardado");
    } catch {
      toast.error("No se pudo guardar el número. Intenta de nuevo.");
    } finally {
      setSaving(false);
    }
  };

  const hasNumber = !!data.current;
  return (
    <section
      aria-label="Número de los avisos"
      className="rounded-xl border border-wa-border bg-wa-surface p-4 text-[13px] text-wa-fg"
    >
      <p className="m-0 font-semibold">
        {hasNumber
          ? `Los avisos de ${storeName ?? "esta tienda"} salen por ${data.current?.phone}`
          : "Esta tienda no tiene número para los avisos"}
      </p>
      <p className="mb-3 mt-1 text-wa-muted">
        {hasNumber
          ? "Es el número que elegiste para esta tienda. Puedes cambiarlo."
          : "Mientras no elijas uno, esta tienda no envía avisos. Elige uno de los números conectados de tu empresa."}
      </p>
      {data.options.length === 0 ? (
        <p className="m-0 text-wa-muted">
          Tu empresa no tiene números conectados. Conecta uno en la pestaña Conexión.
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="sr-only" htmlFor="wa-notification-number">
            Número para los avisos
          </label>
          <select
            id="wa-notification-number"
            className="h-9 min-w-[220px] rounded-lg border border-wa-border bg-white px-2.5 text-[13px]"
            value={selected}
            disabled={!canManage || saving}
            onChange={(event) => setPicked(event.target.value)}
          >
            <option value="">Elige un número…</option>
            {data.options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.phone}
              </option>
            ))}
          </select>
          <Button
            type="button"
            className={waButton({ variant: "whatsapp", size: "sm" })}
            disabled={!canManage || saving || !selected || !changed}
            onClick={() => void save()}
          >
            {saving ? "Guardando…" : "Guardar"}
          </Button>
          {!canManage && (
            <span className="text-wa-muted">No tienes permiso para cambiarlo.</span>
          )}
        </div>
      )}
    </section>
  );
}
