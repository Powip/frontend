"use client";

import { Label } from "@/components/ui/label";
import { MoneyField, Section, selectClass } from "./fields";
import type { TariffDraft } from "./tariffDraft";

/** FEAT-39 — «Cargos»: lo que el courier suma a su tarifa. Vacío = sin cargo. Se guarda con la tarifa. */
export default function CourierChargesFields({
  draft,
  onDraft,
  disabled,
}: {
  draft: TariffDraft;
  onDraft: (draft: TariffDraft) => void;
  disabled: boolean;
}) {
  const set = <K extends keyof TariffDraft>(key: K, value: TariffDraft[K]) => onDraft({ ...draft, [key]: value });
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Cargos que el courier suma a su tarifa. POWIP los usa en el desglose de la liquidación. Vacío = sin cargo.
      </p>
      <Section title="Comisión por cobro contra entrega" hint="Solo en guías Tipo A (el courier cobra al cliente).">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="charges-cod-mode">Tipo de comisión</Label>
            <select
              id="charges-cod-mode"
              className={selectClass}
              value={draft.codMode}
              disabled={disabled}
              onChange={(event) => set("codMode", event.target.value as TariffDraft["codMode"])}
            >
              <option value="NONE">Sin comisión</option>
              <option value="PCT">% de lo que cobra al cliente</option>
              <option value="FIXED">Monto fijo por pedido cobrado</option>
            </select>
          </div>
          {draft.codMode !== "NONE" && (
            <MoneyField
              id="charges-cod-value"
              label={draft.codMode === "PCT" ? "Comisión (%)" : "Comisión (S/)"}
              value={draft.codValue}
              onChange={(v) => set("codValue", v)}
              disabled={disabled}
            />
          )}
        </div>
      </Section>
      <div className="grid gap-3 sm:grid-cols-3">
        <MoneyField id="charges-failed" label="Entrega fallida (S/)" value={draft.failed} onChange={(v) => set("failed", v)} disabled={disabled} placeholder="Sin cargo" />
        <MoneyField id="charges-return" label="Retorno / devolución (S/)" value={draft.return} onChange={(v) => set("return", v)} disabled={disabled} placeholder="Sin cargo" />
        <MoneyField
          id="charges-pickup"
          label="Recojo en tu almacén (S/)"
          value={draft.pickup}
          onChange={(v) => set("pickup", v)}
          disabled={disabled}
          placeholder="Sin cargo"
          hint="Una vez por salida (guía)."
        />
      </div>
    </div>
  );
}
