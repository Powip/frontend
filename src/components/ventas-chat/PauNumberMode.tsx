"use client";
import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useCrmMe } from "@/hooks/useCrmMe";
import { usePauSettings, useUpdatePauSettings } from "@/hooks/useCrmPau";
import type { PauMode } from "@/types/crm";
import ConfirmDialog from "./ConfirmDialog";
import { NATIVE_SELECT_CLASS } from "./format";
import { PAU_MODE_LABEL, PAU_MODE_OPTIONS, storeMode } from "./pau";

/** Valor del selector cuando el número no tiene modo propio y usa el de su tienda. */
const INHERIT = "";

/**
 * Modo de Pau de un número (cuenta del canal). Cada número tiene un solo modo, aunque lo
 * compartan varias vendedoras. Sin modo propio usa el de su tienda y, si no, el general.
 * Lo cambia solo el administrador; el resto ve el modo que aplica.
 */
export function PauNumberMode({
  accountId,
  label,
  storeId,
  storeName,
  className,
}: {
  /** `accountId` de la cuenta del canal: el mismo `channelAccountId` que llevan sus chats. */
  accountId: string;
  /** Cómo se ve el número (nombre o el id de la cuenta). */
  label: string;
  storeId: string | null;
  storeName?: string | null;
  className?: string;
}) {
  const settings = usePauSettings();
  const update = useUpdatePauSettings();
  const { isAdmin } = useCrmMe();
  const [confirmAuto, setConfirmAuto] = useState(false);
  const s = settings.data;
  if (!s) return null;

  const own = s.channelModes?.[accountId];
  const inherited = storeMode(s, storeId);
  const applied = own ?? inherited;
  const from = storeId ? `la tienda${storeName ? ` ${storeName}` : ""}` : "el modo general";
  const selectId = `pau-number-mode-${accountId}`;

  const save = (mode: PauMode | null) =>
    update.mutate(
      { channelModes: { [accountId]: mode } },
      {
        onSuccess: () =>
          toast.success(
            mode === null
              ? `${label} vuelve a usar el modo de ${from}`
              : `Pau en ${label}: ${PAU_MODE_LABEL[mode]}`,
          ),
      },
    );

  const choose = (value: string) => {
    if (update.isPending) return;
    const mode = value === INHERIT ? null : (value as PauMode);
    if (mode === (own ?? null)) return;
    if (mode === "auto") {
      setConfirmAuto(true);
      return;
    }
    save(mode);
  };

  return (
    <div className={cn("space-y-1", className)} data-testid={`pau-number-mode-${accountId}`}>
      <label htmlFor={selectId} className="text-xs text-muted-foreground">
        Pau en este número
      </label>
      {isAdmin ? (
        <select
          id={selectId}
          aria-label={`Modo de Pau en ${label}`}
          value={own ?? INHERIT}
          disabled={update.isPending}
          onChange={(e) => choose(e.target.value)}
          className={cn(NATIVE_SELECT_CLASS, "w-auto min-w-56")}
        >
          <option value={INHERIT}>
            {`Igual que ${from} (${PAU_MODE_LABEL[inherited]})`}
          </option>
          {PAU_MODE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value} disabled={o.value !== "off" && !s.hasProvider}>
              {o.title}
            </option>
          ))}
        </select>
      ) : (
        <p className="text-sm font-medium">{PAU_MODE_LABEL[applied]}</p>
      )}
      <p className="text-xs text-muted-foreground">
        Aplica solo a los chats que entran por {label}.
        {own ? "" : ` Sin modo propio, usa el de ${from}.`}
      </p>
      <ConfirmDialog
        open={confirmAuto}
        title={`¿Dejar que Pau venda y cobre sola en ${label}?`}
        description={`Pau escribirá sola a los clientes que entran por ${label}, sin que nadie apruebe cada mensaje. Los demás números siguen con su propio modo. Puedes tomar cualquier chat o cambiar el modo cuando quieras.`}
        confirmLabel="Sí, que venda sola"
        onCancel={() => setConfirmAuto(false)}
        onConfirm={() => {
          setConfirmAuto(false);
          save("auto");
        }}
      />
    </div>
  );
}

export default PauNumberMode;
