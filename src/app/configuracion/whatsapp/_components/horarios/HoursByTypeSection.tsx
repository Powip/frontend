"use client";

import { useEffect, useState } from "react";
import { WhatsAppResourceState } from "@/components/whatsapp/WhatsAppResourceState";
import { WaCard, WaCardHeader } from "@/components/whatsapp/ui/WaCard";
import { WaInput } from "@/components/whatsapp/ui/WaInput";
import {
  waButton,
  waTable,
  waTableWrap,
  waTd,
  waTh,
  waTr,
} from "@/components/whatsapp/ui/wa-classes";
import type {
  WhatsAppHoursDto,
  WhatsAppHoursInput,
  WhatsAppHoursKind,
} from "@/features/whatsapp/api/hours.api";
import type { WhatsAppResourceState as ResourceState } from "@/features/whatsapp/models/resource-state.model";
import { cn } from "@/lib/utils";
import {
  BROADCAST_WEEKLY_LIMIT,
  HOURS_DAYS,
  HOURS_KIND_LABELS,
  HOURS_KIND_ORDER,
  type HoursDraft,
  hoursDraftError,
  sameDraft,
  summarizeDays,
  toHoursDraft,
} from "./hours-rows";

/** Fila de solo lectura: el tipo se cambia en otra tarjeta de esta pestaña. */
export interface ReadOnlyHoursRow {
  key: string;
  label: string;
  days: string;
  from: string;
  to: string;
  limit: string;
  /** Dónde se cambia («Se cambia abajo, en …»). */
  editHint: string;
}

interface HoursByTypeSectionProps {
  readOnlyRows: ReadOnlyHoursRow[];
  hours: ResourceState<WhatsAppHoursDto[]>;
  canManage: boolean;
  onSave?: (
    kind: WhatsAppHoursKind,
    version: number,
    input: WhatsAppHoursInput,
  ) => Promise<boolean>;
  onRetry?: () => void;
}

export function HoursByTypeSection({
  readOnlyRows,
  hours,
  canManage,
  onSave,
  onRetry,
}: HoursByTypeSectionProps) {
  return (
    <WaCard aria-labelledby="wa-hours-by-type-title">
      <WaCardHeader
        titleId="wa-hours-by-type-title"
        title="Por tipo de mensaje"
        description="Antes estaban en tres pantallas. Cada tipo con su regla y en hora de Lima."
      />
      <div className={waTableWrap}>
        <table className={cn(waTable, "min-w-[760px]")}>
          <thead>
            <tr>
              <th scope="col" className={waTh}>
                Tipo de mensaje
              </th>
              <th scope="col" className={waTh}>
                Días
              </th>
              <th scope="col" className={waTh}>
                Desde
              </th>
              <th scope="col" className={waTh}>
                Hasta
              </th>
              <th scope="col" className={waTh}>
                Límite por cliente
              </th>
              <th scope="col" className={waTh}>
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {readOnlyRows.map((row) => (
              <tr key={row.key} className={waTr}>
                <td className={waTd}>
                  <b className="text-wa-fg">{row.label}</b>
                  <div className="text-xs text-wa-muted">{row.editHint}</div>
                </td>
                <td className={waTd}>{row.days}</td>
                <td className={cn(waTd, "font-wa-mono")}>{row.from}</td>
                <td className={cn(waTd, "font-wa-mono")}>{row.to}</td>
                <td className={cn(waTd, "text-xs")}>{row.limit}</td>
                <td className={waTd} />
              </tr>
            ))}
            {hours.kind === "ready" ? (
              HOURS_KIND_ORDER.map((kind) => {
                const row = hours.data.find((item) => item.kind === kind);
                return row ? (
                  <EditableHoursRow
                    key={kind}
                    row={row}
                    canManage={canManage && !!onSave}
                    onSave={onSave}
                  />
                ) : null;
              })
            ) : (
              <tr className={waTr}>
                <td colSpan={6} className={waTd}>
                  <WhatsAppResourceState
                    state={hours}
                    pendingTitle="Cobranza, postventa y difusiones"
                    loadingLabel="Cargando los horarios"
                    errorTitle="No se pudieron cargar los horarios"
                    onRetry={onRetry}
                  >
                    {() => null}
                  </WhatsAppResourceState>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-3 mb-0 text-xs text-wa-muted">
        Las conversaciones que inicia el cliente se responden siempre. Cobranza, postventa y
        difusiones salen solo en su horario: fuera de él esperan a la siguiente ventana. El aviso de saldo
        usa cobranza; «entregado» y la encuesta usan postventa; las difusiones respetan además el tope semanal.
      </p>
    </WaCard>
  );
}

function EditableHoursRow({
  row,
  canManage,
  onSave,
}: {
  row: WhatsAppHoursDto;
  canManage: boolean;
  onSave?: HoursByTypeSectionProps["onSave"];
}) {
  const server = toHoursDraft(row);
  const [draft, setDraft] = useState<HoursDraft>(server);
  const [saving, setSaving] = useState(false);
  // Si el servidor trae otra versión (guardado o cambio de otra persona), se reinicia el borrador.
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al cambiar la versión guardada.
  useEffect(() => setDraft(toHoursDraft(row)), [row.version, row.kind]);

  const label = HOURS_KIND_LABELS[row.kind];
  const dirty = !sameDraft(draft, server);
  const error = dirty ? hoursDraftError(row.kind, draft) : null;
  const disabled = !canManage || saving;

  const toggleDay = (day: number) =>
    setDraft((cur) => ({
      ...cur,
      days: cur.days.includes(day)
        ? cur.days.filter((d) => d !== day)
        : [...cur.days, day].sort((a, b) => a - b),
    }));

  const save = async () => {
    if (!onSave || error) return;
    setSaving(true);
    try {
      await onSave(row.kind, row.version, {
        days: draft.days,
        from: draft.from,
        to: draft.to,
        ...(row.kind === "broadcasts" ? { weeklyLimit: draft.weeklyLimit } : {}),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <tr className={waTr}>
      <td className={waTd}>
        <b className="text-wa-fg">{label}</b>
        <div className="text-xs text-wa-muted">
          {row.saved ? "Horario de la tienda" : "Horario sugerido"}
          {error && <span className="block text-wa-red">{error}</span>}
        </div>
      </td>
      <td className={waTd}>
        <fieldset className="m-0 border-0 p-0" disabled={disabled}>
          <legend className="sr-only">Días de {label.toLowerCase()}</legend>
          <div className="flex gap-1" title={summarizeDays(draft.days)}>
            {HOURS_DAYS.map((day) => {
              const selected = draft.days.includes(day.value);
              return (
                <button
                  key={day.value}
                  type="button"
                  aria-pressed={selected}
                  aria-label={`${day.label} (${label})`}
                  onClick={() => toggleDay(day.value)}
                  className={cn(
                    "size-7 cursor-pointer rounded-md border border-wa-border bg-wa-surface text-[11px] font-semibold text-wa-muted outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-wa-primary disabled:cursor-not-allowed disabled:opacity-50",
                    selected && "border-wa-teal bg-wa-teal-soft text-wa-teal",
                  )}
                >
                  {day.short}
                </button>
              );
            })}
          </div>
        </fieldset>
      </td>
      <td className={waTd}>
        <WaInput
          type="time"
          aria-label={`Desde (${label})`}
          className="wa-num w-[136px]"
          value={draft.from}
          disabled={disabled}
          onChange={(e) => setDraft((cur) => ({ ...cur, from: e.target.value }))}
        />
      </td>
      <td className={waTd}>
        <WaInput
          type="time"
          aria-label={`Hasta (${label})`}
          className="wa-num w-[136px]"
          value={draft.to}
          disabled={disabled}
          onChange={(e) => setDraft((cur) => ({ ...cur, to: e.target.value }))}
        />
      </td>
      <td className={cn(waTd, "text-xs")}>
        {row.kind === "broadcasts" ? (
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <WaInput
              type="number"
              min={BROADCAST_WEEKLY_LIMIT.min}
              max={BROADCAST_WEEKLY_LIMIT.max}
              aria-label="Difusiones por cliente a la semana"
              className="w-16"
              value={draft.weeklyLimit ?? ""}
              disabled={disabled}
              onChange={(e) =>
                setDraft((cur) => ({
                  ...cur,
                  weeklyLimit: e.target.value === "" ? null : Number(e.target.value),
                }))
              }
            />
            por semana
          </span>
        ) : (
          <span className="text-wa-muted">Lo define cada regla</span>
        )}
      </td>
      <td className={cn(waTd, "text-right")}>
        {canManage && dirty && (
          <span className="inline-flex gap-1.5">
            <button
              type="button"
              className={waButton({ variant: "ghost", size: "sm" })}
              disabled={saving}
              onClick={() => setDraft(server)}
            >
              Descartar
            </button>
            <button
              type="button"
              className={waButton({ variant: "primary", size: "sm" })}
              disabled={saving || !!error}
              onClick={() => void save()}
            >
              {saving ? "Guardando…" : "Guardar"}
            </button>
          </span>
        )}
      </td>
    </tr>
  );
}
