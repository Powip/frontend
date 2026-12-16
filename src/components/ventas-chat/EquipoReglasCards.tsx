"use client";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { crmError } from "@/services/crmService";
import { useUpdateCrmSettings } from "@/hooks/useCrmTeam";
import type { AssignMode, AssignmentRules, CrmSettings, RescueRules } from "@/types/crmTeam";
import AjustesCard, { useDraft } from "./AjustesCard";
import { NATIVE_SELECT_CLASS } from "./format";

/** Mismos valores por defecto que ms-crm (rescue.rules.ts). */
export const DEFAULT_RESCUE_RULES: RescueRules = {
  precio: { on: true, min: 2 },
  leyo: { on: true, min: 2 },
  intentos: { on: true, n: 2 },
  pide: true,
  reclamo: true,
  nosabe: true,
  monto: { on: true, v: 600 },
  riesgo: true,
};

export const DEFAULT_ASSIGNMENT_RULES: AssignmentRules = {
  firstResponseMin: 2,
  onlyOnShift: true,
  nobodyOnline: "pau",
  redistribute: true,
};

export const NEED_PEOPLE =
  "Para repartir, elige primero quién recibe chats en Ajustes › Reparto de chats nuevos.";

function errMsg(m: ReturnType<typeof useUpdateCrmSettings>) {
  return m.isError ? crmError(m.error).message : null;
}

/** Número entero acotado; vacío o inválido vuelve al mínimo. */
export function clampInt(raw: string, min: number, max: number): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
  disabled,
  className = "w-16",
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  disabled?: boolean;
  className?: string;
}) {
  // Texto propio mientras se escribe: vacío o fuera de rango no salta al mínimo hasta salir del campo.
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <Input
      type="number"
      inputMode="numeric"
      aria-label={label}
      min={min}
      max={max}
      value={text}
      disabled={disabled}
      className={`h-8 px-2 text-center ${className}`}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== "" && Number.isFinite(n) && n >= min && n <= max) onChange(Math.round(n));
      }}
      onBlur={() => {
        const n = clampInt(text, min, max);
        setText(String(n));
        onChange(n);
      }}
    />
  );
}

function Row({ children, control }: { children: React.ReactNode; control: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t py-2 text-sm first:border-t-0">
      <span className="min-w-0 flex-1">{children}</span>
      <span className="flex shrink-0 items-center gap-2">{control}</span>
    </div>
  );
}

type RepartoDraft = { assignMode: AssignMode; rules: AssignmentRules };

const MODE_OPTIONS: Array<[AssignMode, string]> = [
  ["round_robin", "Por turnos"],
  ["least_load", "A la que tenga menos chats"],
  ["manual", "Libre · cada una toma el chat"],
];

/** Mockup v16 › Equipo y colas › «Reparto de leads». */
export function RepartoCard({ settings }: { settings: CrmSettings }) {
  const m = useUpdateCrmSettings();
  const server: RepartoDraft = {
    assignMode: settings.assignMode ?? "manual",
    rules: { ...DEFAULT_ASSIGNMENT_RULES, ...settings.assignmentRules },
  };
  const { draft, setDraft, dirty } = useDraft(server);
  const set = (patch: Partial<AssignmentRules>) => setDraft((c) => ({ ...c, rules: { ...c.rules, ...patch } }));
  const needsPeople = draft.assignMode !== "manual" && (settings.assignUsers ?? []).length === 0;
  const save = () =>
    m.mutate(
      draft.assignMode !== server.assignMode
        ? { assignMode: draft.assignMode, assignmentRules: draft.rules }
        : { assignmentRules: draft.rules },
    );
  return (
    <AjustesCard
      id="reparto"
      title="Reparto de leads"
      description="A quién le llega cada chat nuevo y qué pasa si no responde a tiempo."
      canSave={dirty && !needsPeople}
      saving={m.isPending}
      onSave={save}
      error={errMsg(m)}
      hint={needsPeople ? NEED_PEOPLE : null}
    >
      <div>
        <Row
          control={
            <select
              aria-label="Cómo se reparte"
              className={`${NATIVE_SELECT_CLASS} h-8 w-auto`}
              value={draft.assignMode}
              onChange={(e) => setDraft((c) => ({ ...c, assignMode: e.target.value as AssignMode }))}
            >
              {MODE_OPTIONS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          }
        >
          Cómo se reparte
        </Row>
        <Row
          control={
            <>
              <NumberField
                label="Minutos sin responder antes de reasignar"
                value={draft.rules.firstResponseMin}
                min={1}
                max={120}
                onChange={(n) => set({ firstResponseMin: n })}
              />
              <span className="text-xs text-muted-foreground">min</span>
            </>
          }
        >
          Si la vendedora no responde en
          <span className="block text-xs text-muted-foreground">El chat pasa a la siguiente (máximo 3 veces al día).</span>
        </Row>
        <Row
          control={
            <Switch
              aria-label="Solo entre las que están en turno y conectadas"
              checked={draft.rules.onlyOnShift}
              onCheckedChange={(v) => set({ onlyOnShift: v })}
            />
          }
        >
          Solo entre las que están en turno y conectadas
        </Row>
        <Row
          control={
            <select
              aria-label="Si no hay nadie conectado"
              className={`${NATIVE_SELECT_CLASS} h-8 w-auto max-w-[15rem]`}
              value={draft.rules.nobodyOnline}
              disabled={!draft.rules.onlyOnShift}
              onChange={(e) => set({ nobodyOnline: e.target.value === "espera" ? "espera" : "pau" })}
            >
              <option value="pau">Pau atiende y asigna a la primera que se conecte</option>
              <option value="espera">Queda sin asignar y avisa</option>
            </select>
          }
        >
          Si no hay nadie conectado
        </Row>
        <Row
          control={
            <Switch
              aria-label="Al conectarse más vendedoras, redistribuir"
              checked={draft.rules.redistribute}
              onCheckedChange={(v) => set({ redistribute: v })}
            />
          }
        >
          Al conectarse más vendedoras, redistribuir
          <span className="block text-xs text-muted-foreground">Reparte en partes iguales los chats que esperan.</span>
        </Row>
      </div>
    </AjustesCard>
  );
}

/** Mockup v16 › «Permisos en el chat». */
export function PermisosChatCard({ settings }: { settings: CrmSettings }) {
  const m = useUpdateCrmSettings();
  const { draft, setDraft, dirty } = useDraft({ canPause: settings.sellersCanPausePau ?? true });
  return (
    <AjustesCard
      id="permisos-chat"
      title="Permisos en el chat"
      description="Qué puede hacer la vendedora con Pau dentro de un chat."
      canSave={dirty}
      saving={m.isPending}
      onSave={() => m.mutate({ sellersCanPausePau: draft.canPause })}
      error={errMsg(m)}
    >
      <div>
        <Row
          control={
            <Switch
              aria-label="La vendedora puede pausar a Pau en el chat del cliente"
              checked={draft.canPause}
              onCheckedChange={(v) => setDraft({ canPause: v })}
            />
          }
        >
          La vendedora puede pausar a Pau en el chat del cliente
          <span className="block text-xs text-muted-foreground">Pau sigue activo en los demás chats.</span>
        </Row>
        <Row
          control={
            <span className="rounded-full border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              Administrador
            </span>
          }
        >
          Apagar a Pau en toda una tienda o número
          <span className="block text-xs text-muted-foreground">Se hace en Pau › Modo por número.</span>
        </Row>
      </div>
    </AjustesCard>
  );
}

type SwitchKey = "pide" | "reclamo" | "nosabe" | "riesgo";
type NumKey = "precio" | "leyo" | "intentos" | "monto";

const NUM_RULES: Array<{ key: NumKey; label: string; field: "min" | "n" | "v"; unit: string; max: number; prefix?: string }> = [
  { key: "precio", label: "Pau envió precio y no responde en", field: "min", unit: "min", max: 240 },
  { key: "leyo", label: "Leyó y no respondió en", field: "min", unit: "min", max: 240 },
  { key: "intentos", label: "Intentos sin avanzar", field: "n", unit: "", max: 10 },
  { key: "monto", label: "Pedido mayor a", field: "v", unit: "", max: 100000, prefix: "S/" },
];

const SWITCH_RULES: Array<{ key: SwitchKey; label: string; note?: string }> = [
  { key: "pide", label: "El cliente pide una persona" },
  { key: "reclamo", label: "Reclamo o enojo" },
  { key: "nosabe", label: "Pau no sabe la respuesta" },
  { key: "riesgo", label: "Cliente con riesgo COD alto", note: "Se guarda; se activa cuando el CRM reciba el riesgo COD." },
];

/** Mockup v16 › «Pau vende, tu equipo rescata». */
export function RescateCard({ settings }: { settings: CrmSettings }) {
  const m = useUpdateCrmSettings();
  const server: RescueRules = { ...DEFAULT_RESCUE_RULES, ...settings.rescueRules };
  const { draft, setDraft, dirty } = useDraft(server);
  return (
    <AjustesCard
      id="rescate"
      title="Pau vende, tu equipo rescata"
      description="Pau atiende la cola Ventas. Cuando pasa algo de esto, el chat se va a la cola Rescate para que lo tome una persona."
      canSave={dirty}
      saving={m.isPending}
      onSave={() => m.mutate({ rescueRules: draft })}
      error={errMsg(m)}
    >
      <div>
        {NUM_RULES.map((r) => {
          const rule = draft[r.key] as { on: boolean } & Record<string, number | boolean>;
          return (
            <Row
              key={r.key}
              control={
                <>
                  {r.prefix && <span className="text-xs text-muted-foreground">{r.prefix}</span>}
                  <NumberField
                    label={r.label}
                    value={Number(rule[r.field])}
                    min={1}
                    max={r.max}
                    disabled={!rule.on}
                    className={r.key === "monto" ? "w-20" : "w-16"}
                    onChange={(n) => setDraft((c) => ({ ...c, [r.key]: { ...c[r.key], [r.field]: n } }))}
                  />
                  {r.unit && <span className="text-xs text-muted-foreground">{r.unit}</span>}
                  <Switch
                    aria-label={`Activar: ${r.label}`}
                    checked={rule.on}
                    onCheckedChange={(v) => setDraft((c) => ({ ...c, [r.key]: { ...c[r.key], on: v } }))}
                  />
                </>
              }
            >
              {r.label}
            </Row>
          );
        })}
        {SWITCH_RULES.map((r) => (
          <Row
            key={r.key}
            control={
              <Switch
                aria-label={`Activar: ${r.label}`}
                checked={draft[r.key]}
                onCheckedChange={(v) => setDraft((c) => ({ ...c, [r.key]: v }))}
              />
            }
          >
            {r.label}
            {r.note && <span className="block text-xs text-muted-foreground">{r.note}</span>}
          </Row>
        ))}
      </div>
    </AjustesCard>
  );
}
