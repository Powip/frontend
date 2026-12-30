"use client";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { crmError } from "@/services/crmService";
import { useUpdateCrmSettings } from "@/hooks/useCrmTeam";
import type { AssignMode, AssignmentRules, CrmSettings, RescueRules } from "@/types/crmTeam";
import type { ContextRules } from "@/types/crmContext";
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

/** Mismos valores por defecto que ms-crm (context.rules.ts). */
export const DEFAULT_CONTEXT_RULES: ContextRules = {
  atencion: { estado: true, reclamo: true, aviso: true },
  zona: { anuncio: true, cliente: true, hist: true },
  agencias: { sugerir: true, shalom: true, olva: true, n: 3 },
  numeros: { propio: "ella", min: 2 },
  cod: { pau: false, horas: 2, duda: true },
};
export const AGENCIES_MAX = 10;

export function contextRulesFrom(settings: CrmSettings): ContextRules {
  const s = settings.contextRules;
  const d = DEFAULT_CONTEXT_RULES;
  return {
    atencion: { ...d.atencion, ...s?.atencion },
    zona: { ...d.zona, ...s?.zona },
    agencias: { ...d.agencias, ...s?.agencias },
    numeros: { ...d.numeros, ...s?.numeros },
    cod: { ...d.cod, ...s?.cod },
  };
}

type Group = keyof ContextRules;

function useContextCard<G extends Group>(settings: CrmSettings, group: G) {
  const m = useUpdateCrmSettings();
  const server = contextRulesFrom(settings)[group];
  const { draft, setDraft, dirty } = useDraft(server);
  const set = (k: keyof ContextRules[G], v: ContextRules[G][keyof ContextRules[G]]) =>
    setDraft((c) => ({ ...c, [k]: v }));
  // Solo se manda el grupo de esta tarjeta; ms-crm junta con lo guardado.
  const save = () => m.mutate({ contextRules: { [group]: draft } as unknown as ContextRules });
  return { m, draft, set, dirty, save };
}

function SwitchRow({
  label,
  note,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  note?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Row control={<Switch aria-label={`Activar: ${label}`} checked={checked} disabled={disabled} onCheckedChange={onChange} />}>
      {label}
      {note && <span className="block text-xs text-muted-foreground">{note}</span>}
    </Row>
  );
}

/** Mockup v16 › Ajustes › «Atención al cliente». */
export function AtencionCard({ settings }: { settings: CrmSettings }) {
  const { m, draft, set, dirty, save } = useContextCard(settings, "atencion");
  return (
    <AjustesCard
      id="atencion"
      title="Atención al cliente"
      description="Qué hace el CRM cuando el que escribe ya compró."
      canSave={dirty}
      saving={m.isPending}
      onSave={save}
      error={errMsg(m)}
    >
      <div>
        <SwitchRow
          label="Si pregunta por su pedido, Pau responde el estado con el rastreo"
          note="Lee el pedido abierto por teléfono, de cualquier tienda"
          checked={draft.estado}
          onChange={(v) => set("estado", v)}
        />
        <SwitchRow
          label="Reclamo, cambio o devolución → cola Atención"
          checked={draft.reclamo}
          onChange={(v) => set("reclamo", v)}
        />
        <SwitchRow
          label="Respuestas a los avisos de envío → cola Atención"
          note="Las que hoy caen en Configuración › WhatsApp › Conversaciones"
          checked={draft.aviso}
          onChange={(v) => set("aviso", v)}
        />
      </div>
    </AjustesCard>
  );
}

/** Mockup v16 › Ajustes › «Lima o provincia». */
export function ZonaCard({ settings }: { settings: CrmSettings }) {
  const { m, draft, set, dirty, save } = useContextCard(settings, "zona");
  return (
    <AjustesCard
      id="zona"
      title="Lima o provincia"
      description="Se muestra en cada chat con su fuente."
      canSave={dirty}
      saving={m.isPending}
      onSave={save}
      error={errMsg(m)}
    >
      <div>
        <SwitchRow
          label="Por la ubicación del anuncio (Publicidad)"
          note="Ej.: anuncio dirigido solo a Lima"
          checked={draft.anuncio}
          onChange={(v) => set("anuncio", v)}
        />
        <SwitchRow
          label="Por lo que dice el cliente (Pau lo pregunta en el paso 2)"
          checked={draft.cliente}
          onChange={(v) => set("cliente", v)}
        />
        <SwitchRow label="Por su historial de pedidos" checked={draft.hist} onChange={(v) => set("hist", v)} />
      </div>
      <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="zona-meta-note">
        En los chats que llegan de un anuncio a WhatsApp, Meta envía el anuncio pero no la ciudad del cliente. La
        ciudad sí llega en formularios de Meta.
      </p>
    </AjustesCard>
  );
}

const PENDING_NOTE = "rounded-md border border-[#027778]/30 bg-[#C0DDDE]/40 px-3 py-2 text-xs text-[#156588]";

/** Mockup v19 › Equipo y colas › «Números propios de vendedora». */
export function NumerosCard({ settings }: { settings: CrmSettings }) {
  const { m, draft, set, dirty, save } = useContextCard(settings, "numeros");
  return (
    <AjustesCard
      id="numeros"
      title="Números propios de vendedora"
      description="En WhatsApp y canales cada número puede tener vendedora"
      canSave={dirty}
      saving={m.isPending}
      onSave={save}
      error={errMsg(m)}
    >
      <div>
        <Row
          control={
            <select
              aria-label="Los chats que llegan al número de una vendedora"
              className={NATIVE_SELECT_CLASS}
              value={draft.propio}
              onChange={(e) => set("propio", e.target.value === "reparto" ? "reparto" : "ella")}
            >
              <option value="ella">Van a ella; si no responde, entran al reparto</option>
              <option value="reparto">Entran al reparto como los de la tienda</option>
            </select>
          }
        >
          Los chats que llegan al número de una vendedora
        </Row>
        <Row
          control={
            <>
              <NumberField label="Si no responde en" value={draft.min} min={1} max={120} onChange={(n) => set("min", n)} />
              <span className="text-xs text-muted-foreground">min</span>
            </>
          }
        >
          Si no responde en
        </Row>
        <Row control={<span className="rounded-full bg-muted px-2 py-0.5 text-xs">Igual que la tienda</span>}>
          Pau en esos números
          <span className="block text-xs text-muted-foreground">Según «Quién vende» de la tienda; ella lo puede pausar por chat</span>
        </Row>
      </div>
      <p className={`mt-2 ${PENDING_NOTE}`} data-testid="numeros-note">
        Con «Solo ella», los chats de su número los ve solo ella y el administrador. Con «Si no responde → reparto», si
        no contesta en esos minutos el chat pasa a la siguiente vendedora del reparto (no se envía nada al cliente) y
        ella lo sigue viendo.
      </p>
    </AjustesCard>
  );
}

/** Mockup v19 › Equipo y colas › «Confirmación COD (Shopify)». */
export function CodCard({ settings }: { settings: CrmSettings }) {
  const { m, draft, set, dirty, save } = useContextCard(settings, "cod");
  return (
    <AjustesCard
      id="cod"
      title="Confirmación COD (Shopify)"
      description="Gestión CC sigue como lista de pedidos; la conversación vive aquí"
      canSave={dirty}
      saving={m.isPending}
      onSave={save}
      error={errMsg(m)}
    >
      <div>
        <SwitchRow
          label="Pau pide el adelanto por WhatsApp según la política de la tienda"
          checked={draft.pau}
          onChange={(v) => set("pau", v)}
        />
        <Row
          control={
            <>
              <NumberField label="Si no paga en" value={draft.horas} min={1} max={72} onChange={(n) => set("horas", n)} />
              <span className="text-xs text-muted-foreground">h</span>
            </>
          }
        >
          Si no paga en
          <span className="block text-xs text-muted-foreground">Pasa a una persona con permiso COD</span>
        </Row>
        <SwitchRow
          label="Si tiene dudas o pide hablar, pasa a persona"
          checked={draft.duda}
          onChange={(v) => set("duda", v)}
        />
      </div>
      <p className={`mt-2 ${PENDING_NOTE}`} data-testid="cod-note">
        Apagado por defecto. Prendido, Pau pide el adelanto en los chats de la cola COD (son mensajes reales al cliente) y
        no inventa montos: sigue la política de la tienda. Si no paga en esas horas, o tiene dudas, deja de responder y
        el chat pasa a una persona con permiso COD.
      </p>
    </AjustesCard>
  );
}

/** Mockup v16 › Ajustes › «Agencias Shalom y Olva». */
export function AgenciasCard({ settings }: { settings: CrmSettings }) {
  const { m, draft, set, dirty, save } = useContextCard(settings, "agencias");
  const off = !draft.sugerir;
  return (
    <AjustesCard
      id="agencias"
      title="Agencias Shalom y Olva"
      description="APIs conectadas en Configuración › Couriers."
      canSave={dirty}
      saving={m.isPending}
      onSave={save}
      error={errMsg(m)}
    >
      <div>
        <SwitchRow
          label="Pau y la vendedora sugieren agencias cuando el cliente es de provincia"
          note="Al elegir, la agencia queda en el pedido"
          checked={draft.sugerir}
          onChange={(v) => set("sugerir", v)}
        />
        <SwitchRow label="Shalom" checked={draft.shalom} disabled={off} onChange={(v) => set("shalom", v)} />
        <SwitchRow label="Olva" checked={draft.olva} disabled={off} onChange={(v) => set("olva", v)} />
        <Row
          control={
            <NumberField
              label="Cuántas agencias mostrar"
              value={draft.n}
              min={1}
              max={AGENCIES_MAX}
              disabled={off}
              onChange={(n) => set("n", n)}
            />
          }
        >
          Cuántas agencias mostrar
        </Row>
      </div>
    </AjustesCard>
  );
}
