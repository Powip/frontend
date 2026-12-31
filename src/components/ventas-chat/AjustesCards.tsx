"use client";
import Link from "next/link";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { crmError } from "@/services/crmService";
import { useTeamMembers, useUpdateCrmSettings } from "@/hooks/useCrmTeam";
import type { AbsentTaskMode, CrmSettings, TeamPerson } from "@/types/crmTeam";
import type { AssignModeE, CrmSettingsE } from "@/types/crmAjustesE";
import AjustesCard, { useDraft } from "./AjustesCard";

export const MAX_MESSAGE = 600;
const DAY_LABELS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
/** Lunes primero. */
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function errMsg(m: ReturnType<typeof useUpdateCrmSettings>) {
  return m.isError ? crmError(m.error).message : null;
}

function MessageField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        rows={3}
        maxLength={MAX_MESSAGE}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <p className="text-[11px] text-muted-foreground">
        {value.length}/{MAX_MESSAGE} · Puedes usar {"{nombre}"} para el nombre del contacto.
      </p>
    </div>
  );
}

export function SlaCard({ settings }: { settings: CrmSettings }) {
  const m = useUpdateCrmSettings();
  const { draft, setDraft, dirty } = useDraft(settings.slaMinutes);
  const valid = Number.isInteger(draft) && draft >= 1 && draft <= 720;
  return (
    <AjustesCard
      id="sla"
      title="Tiempo de respuesta (SLA)"
      description="Minutos sin respuesta para marcar un chat como «esperando» en la pestaña Equipo. No envía nada ni cambia a nadie de chat: solo sirve para detectar chats desatendidos."
      canSave={dirty && valid}
      saving={m.isPending}
      onSave={() => m.mutate({ slaMinutes: draft })}
      error={errMsg(m)}
      hint={valid ? null : "Elige un número entero entre 1 y 720."}
    >
      <div className="flex items-center gap-2">
        <Label htmlFor="sla-minutes">Minutos</Label>
        <Input
          id="sla-minutes"
          type="number"
          min={1}
          max={720}
          className="w-28"
          value={Number.isFinite(draft) ? draft : ""}
          onChange={(e) => setDraft(e.target.value === "" ? NaN : Number(e.target.value))}
        />
      </div>
    </AjustesCard>
  );
}

type AwayDraft = Pick<CrmSettings, "hours" | "awayEnabled" | "awayMessage">;

export function HoursCard({ settings }: { settings: CrmSettings }) {
  const m = useUpdateCrmSettings();
  const server: AwayDraft = {
    hours: settings.hours,
    awayEnabled: settings.awayEnabled,
    awayMessage: settings.awayMessage,
  };
  const { draft, setDraft, dirty } = useDraft(server);
  const toggleDay = (d: number, on: boolean) =>
    setDraft((cur) => ({
      ...cur,
      hours: {
        ...cur.hours,
        days: on
          ? [...cur.hours.days.filter((x) => x !== d), d].sort((a, b) => a - b)
          : cur.hours.days.filter((x) => x !== d),
      },
    }));
  const emptyMessage = draft.awayEnabled && !draft.awayMessage.trim();
  return (
    <AjustesCard
      id="hours"
      title="Horario de atención y respuesta fuera de horario"
      description="Cuando un cliente escribe fuera de este horario, se le responde solo con el mensaje de abajo (máximo una vez cada 12 horas por chat). No se envía si Pau está en modo «responde solo», porque Pau ya contesta."
      canSave={dirty && !emptyMessage}
      saving={m.isPending}
      onSave={() =>
        m.mutate({
          hours: draft.hours,
          awayEnabled: draft.awayEnabled,
          awayMessage: draft.awayMessage,
        })
      }
      error={errMsg(m)}
      hint={emptyMessage ? "Escribe el mensaje para poder activarlo." : null}
    >
      <fieldset className="space-y-2">
        <legend className="text-xs font-medium">Días de atención</legend>
        <div className="flex flex-wrap gap-3">
          {DAY_ORDER.map((d) => (
            <label key={d} className="flex items-center gap-1.5 text-sm">
              <Checkbox
                checked={draft.hours.days.includes(d)}
                onCheckedChange={(v) => toggleDay(d, v === true)}
                aria-label={DAY_LABELS[d]}
              />
              {DAY_LABELS[d]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Label htmlFor="hours-start">Desde</Label>
          <Input
            id="hours-start"
            type="time"
            className="w-28"
            value={draft.hours.start}
            onChange={(e) =>
              setDraft((c) => ({ ...c, hours: { ...c.hours, start: e.target.value } }))
            }
          />
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="hours-end">Hasta</Label>
          <Input
            id="hours-end"
            type="time"
            className="w-28"
            value={draft.hours.end}
            onChange={(e) =>
              setDraft((c) => ({ ...c, hours: { ...c.hours, end: e.target.value } }))
            }
          />
        </div>
        <span className="text-xs text-muted-foreground">Hora de Lima</span>
      </div>
      <div className="flex items-center gap-2">
        <Switch
          id="away-enabled"
          checked={draft.awayEnabled}
          onCheckedChange={(v) => setDraft((c) => ({ ...c, awayEnabled: v }))}
        />
        <Label htmlFor="away-enabled">Responder automáticamente fuera de horario</Label>
      </div>
      <MessageField
        id="away-message"
        label="Mensaje fuera de horario"
        value={draft.awayMessage}
        onChange={(v) => setDraft((c) => ({ ...c, awayMessage: v }))}
      />
    </AjustesCard>
  );
}

type WelcomeDraft = Pick<CrmSettings, "welcomeEnabled" | "welcomeMessage">;

export function WelcomeCard({ settings }: { settings: CrmSettings }) {
  const m = useUpdateCrmSettings();
  const server: WelcomeDraft = {
    welcomeEnabled: settings.welcomeEnabled,
    welcomeMessage: settings.welcomeMessage,
  };
  const { draft, setDraft, dirty } = useDraft(server);
  const emptyMessage = draft.welcomeEnabled && !draft.welcomeMessage.trim();
  const preview = draft.welcomeMessage.replace(/\{nombre\}/g, "María");
  return (
    <AjustesCard
      id="welcome"
      title="Bienvenida"
      description="Se envía sola al primer mensaje de un contacto nuevo. No se envía si Pau está en modo «responde solo», porque Pau ya contesta."
      canSave={dirty && !emptyMessage}
      saving={m.isPending}
      onSave={() =>
        m.mutate({ welcomeEnabled: draft.welcomeEnabled, welcomeMessage: draft.welcomeMessage })
      }
      error={errMsg(m)}
      hint={emptyMessage ? "Escribe el mensaje para poder activarlo." : null}
    >
      <div className="flex items-center gap-2">
        <Switch
          id="welcome-enabled"
          checked={draft.welcomeEnabled}
          onCheckedChange={(v) => setDraft((c) => ({ ...c, welcomeEnabled: v }))}
        />
        <Label htmlFor="welcome-enabled">Enviar mensaje de bienvenida</Label>
      </div>
      <MessageField
        id="welcome-message"
        label="Mensaje de bienvenida"
        value={draft.welcomeMessage}
        onChange={(v) => setDraft((c) => ({ ...c, welcomeMessage: v }))}
      />
      <div className="rounded-md border bg-muted/30 p-3" data-testid="welcome-preview">
        <p className="text-[11px] font-medium text-muted-foreground">Vista previa (contacto: María)</p>
        <p className="whitespace-pre-wrap text-sm">{preview || "—"}</p>
      </div>
    </AjustesCard>
  );
}

type AssignDraft = {
  assignMode: AssignModeE;
  assignUsers: TeamPerson[];
  stickySeller: boolean;
  showPresence: boolean;
  sellersSeeCompanyNumber: boolean;
  autoEnrollSellers: boolean;
};

/** Mockup 152 › Cómo se reparten los chats. */
const ASSIGN_OPTIONS: Array<[AssignModeE, string, string]> = [
  ["least_load", "A la que tenga menos chats abiertos", "Recomendado"],
  ["round_robin", "Por turnos", ""],
  ["manual", "Libre", "Cada una toma el chat"],
];

export function AssignCard({ settings }: { settings: CrmSettings }) {
  const m = useUpdateCrmSettings();
  const members = useTeamMembers();
  const s = settings as unknown as CrmSettingsE;
  const server: AssignDraft = {
    assignMode: s.assignMode,
    assignUsers: s.assignUsers,
    stickySeller: s.stickySeller ?? true,
    showPresence: s.showPresence ?? true,
    sellersSeeCompanyNumber: s.sellersSeeCompanyNumber ?? true,
    autoEnrollSellers: s.autoEnrollSellers ?? false,
  };
  const { draft, setDraft, dirty } = useDraft(server);
  const selected = new Set(draft.assignUsers.map((u) => u.userId));
  // Personas ya elegidas que ya no aparecen en la lista siguen visibles para poder quitarlas.
  const people = [
    ...(members.data ?? []),
    ...draft.assignUsers.filter((u) => !(members.data ?? []).some((p) => p.userId === u.userId)),
  ];
  const toggle = (p: TeamPerson, on: boolean) =>
    setDraft((c) => ({
      ...c,
      assignUsers: on
        ? [...c.assignUsers.filter((u) => u.userId !== p.userId), p]
        : c.assignUsers.filter((u) => u.userId !== p.userId),
    }));
  const needsPeople = draft.assignMode !== "manual" && draft.assignUsers.length === 0;
  const save = () => {
    const input: Record<string, unknown> = { assignMode: draft.assignMode, assignUsers: draft.assignUsers };
    if (draft.stickySeller !== server.stickySeller) input.stickySeller = draft.stickySeller;
    if (draft.showPresence !== server.showPresence) input.showPresence = draft.showPresence;
    if (draft.sellersSeeCompanyNumber !== server.sellersSeeCompanyNumber) {
      input.sellersSeeCompanyNumber = draft.sellersSeeCompanyNumber;
    }
    if (draft.autoEnrollSellers !== server.autoEnrollSellers) input.autoEnrollSellers = draft.autoEnrollSellers;
    m.mutate(input as Parameters<typeof m.mutate>[0]);
  };
  return (
    <AjustesCard
      id="assign"
      title="Reparto de chats nuevos"
      description="Menos carga: el chat nuevo va a quien tenga menos chats abiertos. Por turnos: uno a cada persona elegida. Libre: queda sin asignar y alguien lo toma."
      canSave={dirty && !needsPeople}
      saving={m.isPending}
      onSave={save}
      error={errMsg(m)}
      hint={needsPeople ? "Elige al menos una persona para repartir los chats." : null}
    >
      <div role="radiogroup" aria-label="Modo de reparto" className="flex flex-wrap gap-4 text-sm">
        {ASSIGN_OPTIONS.map(([value, label, note]) => (
          <label key={value} className="flex items-center gap-1.5">
            <input
              type="radio"
              name="assign-mode"
              value={value}
              aria-label={label}
              checked={draft.assignMode === value}
              onChange={() => setDraft((c) => ({ ...c, assignMode: value }))}
            />
            {label}
            {note && <span className="text-xs text-muted-foreground">· {note}</span>}
          </label>
        ))}
      </div>
      {members.isLoading && <p className="text-xs text-muted-foreground">Cargando personas…</p>}
      {members.isError && (
        <p role="alert" className="text-xs text-destructive">
          No se pudo cargar la lista de personas: {crmError(members.error).message}
        </p>
      )}
      {members.data && people.length === 0 && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800">
          Todavía no hay personas con actividad en el CRM. Aparecerán aquí cuando atiendan chats o
          reciban tareas.
        </p>
      )}
      {people.length > 0 && (
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-medium">Personas que reciben chats</legend>
          <div className="flex flex-wrap gap-3">
            {people.map((p) => (
              <label key={p.userId} className="flex items-center gap-1.5 text-sm">
                <Checkbox
                  checked={selected.has(p.userId)}
                  onCheckedChange={(v) => toggle(p, v === true)}
                  aria-label={p.userName}
                />
                {p.userName}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="space-y-2 border-t pt-3">
        <label className="flex items-start justify-between gap-3 text-sm">
          <span>
            Sumar al reparto a cada Asesora nueva
            <span className="block text-xs text-muted-foreground">
              Entra sola la primera vez que abre el CRM: a todas las tiendas y solo a la cola de Venta (Rescate,
              Atención y COD se los das tú en «Equipo y colas»). Si la quitas de la lista, no vuelve a entrar.
            </span>
          </span>
          <Switch
            aria-label="Sumar al reparto a cada Asesora nueva"
            checked={draft.autoEnrollSellers}
            onCheckedChange={(v) => setDraft((c) => ({ ...c, autoEnrollSellers: v }))}
          />
        </label>
        <label className="flex items-start justify-between gap-3 text-sm">
          <span>
            Mantener al cliente con su vendedora
            <span className="block text-xs text-muted-foreground">
              Si vuelve a escribir dentro de 30 días, le toca la misma persona (si sigue en el reparto).
            </span>
          </span>
          <Switch
            aria-label="Mantener al cliente con su vendedora"
            checked={draft.stickySeller}
            onCheckedChange={(v) => setDraft((c) => ({ ...c, stickySeller: v }))}
          />
        </label>
        <label className="flex items-start justify-between gap-3 text-sm">
          <span>
            Mostrar quién está viendo cada chat
            <span className="block text-xs text-muted-foreground">
              Evita que dos personas respondan al mismo cliente a la vez.
            </span>
          </span>
          <Switch
            aria-label="Mostrar quién está viendo cada chat"
            checked={draft.showPresence}
            onCheckedChange={(v) => setDraft((c) => ({ ...c, showPresence: v }))}
          />
        </label>
        <label className="flex items-start justify-between gap-3 text-sm">
          <span>
            Las vendedoras con número propio también ven y pueden tomar los leads del número de la empresa
            <span className="block text-xs text-muted-foreground">
              Apagado, ven solo su número. El administrador siempre ve todo.
            </span>
          </span>
          <Switch
            aria-label="Vendedoras con número propio ven los leads del número de la empresa"
            checked={draft.sellersSeeCompanyNumber}
            onCheckedChange={(v) => setDraft((c) => ({ ...c, sellersSeeCompanyNumber: v }))}
          />
        </label>
        <p className="text-xs text-muted-foreground">
          El tiempo máximo para responder se fija en la tarjeta «Tiempo de respuesta (SLA)».
        </p>
      </div>
    </AjustesCard>
  );
}

const WHERE: Array<{ label: string; href: string; text: string }> = [
  { label: "Pau", href: "/comercial/ventas-chat/pau", text: "Agente de IA: modo, proveedor, instrucciones y uso." },
  { label: "Seguimientos", href: "/comercial/ventas-chat/seguimientos", text: "Reglas que escriben solas cuando el cliente o el equipo se quedan callados." },
  { label: "Difusiones", href: "/comercial/ventas-chat/difusiones", text: "Mensajes masivos con plantilla a un público elegido." },
  { label: "Embudo", href: "/comercial/ventas-chat/embudo", text: "Etapas del proceso de venta y motivos de pérdida." },
  { label: "Guion y material", href: "/comercial/ventas-chat/guion", text: "Guion de venta, fichas de producto y material para el equipo." },
  { label: "Objeciones y respuestas", href: "/comercial/ventas-chat/objeciones", text: "Respuestas preparadas a las dudas más comunes." },
];

export function WhereCard() {
  return (
    <section aria-labelledby="where-title" className="space-y-2 rounded-md border bg-card p-4">
      <h2 id="where-title" className="text-sm font-semibold">
        Dónde se configura cada cosa
      </h2>
      <ul className="divide-y text-sm">
        {WHERE.map((w) => (
          <li key={w.href} className="flex flex-wrap items-baseline gap-x-3 py-1.5">
            <Link href={w.href} className="font-medium text-primary hover:underline">
              {w.label}
            </Link>
            <span className="text-xs text-muted-foreground">{w.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

type LimitsDraft = Pick<CrmSettings, "followupWeeklyMax" | "followupSendStart" | "followupSendEnd">;

/** Límites de los seguimientos automáticos (se muestra en Seguimientos). */
export function FollowupLimitsCard({ settings }: { settings: CrmSettings }) {
  const m = useUpdateCrmSettings();
  const server: LimitsDraft = {
    followupWeeklyMax: settings.followupWeeklyMax,
    followupSendStart: settings.followupSendStart,
    followupSendEnd: settings.followupSendEnd,
  };
  const { draft, setDraft, dirty } = useDraft(server);
  const maxOk =
    Number.isInteger(draft.followupWeeklyMax) &&
    draft.followupWeeklyMax >= 1 &&
    draft.followupWeeklyMax <= 20;
  const hoursOk =
    /^\d{2}:\d{2}$/.test(draft.followupSendStart) &&
    /^\d{2}:\d{2}$/.test(draft.followupSendEnd) &&
    draft.followupSendStart < draft.followupSendEnd;
  return (
    <AjustesCard
      id="followup-limits"
      title="Límites"
      description="Para no cansar al cliente: tope de mensajes automáticos por cliente en 7 días (sumando todas las reglas) y horario en que se envían (hora de Lima). Si el cliente responde, el seguimiento pendiente se cancela solo."
      canSave={dirty && maxOk && hoursOk}
      saving={m.isPending}
      onSave={() => m.mutate(draft)}
      error={errMsg(m)}
      hint={
        !maxOk
          ? "El tope semanal va de 1 a 20 mensajes."
          : !hoursOk
            ? "El horario de envío debe empezar antes de terminar."
            : null
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Label htmlFor="limits-weekly">Máximo por semana</Label>
          <Input
            id="limits-weekly"
            type="number"
            min={1}
            max={20}
            className="w-20"
            value={Number.isFinite(draft.followupWeeklyMax) ? draft.followupWeeklyMax : ""}
            onChange={(e) =>
              setDraft((cur) => ({
                ...cur,
                followupWeeklyMax: e.target.value === "" ? NaN : Number(e.target.value),
              }))
            }
          />
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="limits-start">Enviar desde</Label>
          <Input
            id="limits-start"
            type="time"
            className="w-28"
            value={draft.followupSendStart}
            onChange={(e) => setDraft((cur) => ({ ...cur, followupSendStart: e.target.value }))}
          />
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="limits-end">hasta</Label>
          <Input
            id="limits-end"
            type="time"
            className="w-28"
            value={draft.followupSendEnd}
            onChange={(e) => setDraft((cur) => ({ ...cur, followupSendEnd: e.target.value }))}
          />
        </div>
      </div>
    </AjustesCard>
  );
}

export function MaskPhoneCard({ settings }: { settings: CrmSettings }) {
  const m = useUpdateCrmSettings();
  const { draft, setDraft, dirty } = useDraft({
    maskPhone: settings.maskPhone,
    absentTaskMode: settings.absentTaskMode ?? "wait",
  });
  return (
    <AjustesCard
      id="mask-phone"
      title="Privacidad del cliente"
      description="Las vendedoras ven el teléfono del cliente como «951 *** 245». Llaman y escriben desde POWIP, sin copiar el número. Los administradores siempre ven el número completo."
      canSave={dirty}
      saving={m.isPending}
      onSave={() => m.mutate({ maskPhone: draft.maskPhone, absentTaskMode: draft.absentTaskMode })}
      error={errMsg(m)}
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Switch
            id="mask-phone-enabled"
            checked={draft.maskPhone}
            onCheckedChange={(v) => setDraft((cur) => ({ ...cur, maskPhone: v }))}
          />
          <Label htmlFor="mask-phone-enabled">Ocultar el teléfono completo a las vendedoras</Label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Label htmlFor="absent-task-mode">Si la vendedora no trabaja el día de su seguimiento</Label>
            <p className="text-[11px] text-muted-foreground">
              Qué pasa con las tareas de su agenda. «Conectada» = tiene la Bandeja abierta.
            </p>
          </div>
          <select
            id="absent-task-mode"
            aria-label="Regla de agenda"
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            value={draft.absentTaskMode}
            onChange={(e) =>
              setDraft((cur) => ({ ...cur, absentTaskMode: e.target.value as AbsentTaskMode }))
            }
          >
            <option value="wait">Esperar su próximo turno</option>
            <option value="reassign">Pasar a quien esté conectada</option>
          </select>
        </div>
      </div>
    </AjustesCard>
  );
}

export const MAX_COMMENT_REPLY = 300;

/** Palabras separadas por coma: «precio, talla, envío». */
export function parseKeywords(text: string): string[] {
  return [...new Set(text.split(",").map((k) => k.trim()).filter(Boolean))];
}

export function CommentsCard({ settings }: { settings: CrmSettings }) {
  const m = useUpdateCrmSettings();
  const { draft, setDraft, dirty } = useDraft({
    commentAutoReply: settings.commentAutoReply ?? false,
    commentReplyText: settings.commentReplyText ?? "",
    keywords: (settings.commentKeywords ?? []).join(", "),
    commentHideFlagged: settings.commentHideFlagged ?? false,
  });
  const missingText = draft.commentAutoReply && !draft.commentReplyText.trim();
  return (
    <AjustesCard
      id="comments"
      title="Comentarios en posts y anuncios"
      description="Comentarios públicos de Facebook e Instagram. Pau no responde comentarios: solo la vendedora. Tampoco se manda bienvenida ni aviso de horario a quien comenta."
      canSave={dirty && !missingText}
      saving={m.isPending}
      onSave={() =>
        m.mutate({
          commentAutoReply: draft.commentAutoReply,
          commentReplyText: draft.commentReplyText.trim(),
          commentKeywords: parseKeywords(draft.keywords),
          commentHideFlagged: draft.commentHideFlagged,
        })
      }
      error={errMsg(m)}
      hint={missingText ? "Escribe la respuesta pública antes de activarla." : null}
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Switch
            id="comment-auto-reply"
            checked={draft.commentAutoReply}
            onCheckedChange={(v) => setDraft((cur) => ({ ...cur, commentAutoReply: v }))}
          />
          <Label htmlFor="comment-auto-reply">Responder en público y seguir por privado</Label>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="comment-reply-text">Respuesta pública</Label>
          <Input
            id="comment-reply-text"
            maxLength={MAX_COMMENT_REPLY}
            placeholder="Te escribimos por DM 💌"
            value={draft.commentReplyText}
            onChange={(e) => setDraft((cur) => ({ ...cur, commentReplyText: e.target.value }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="comment-keywords">Comentarios que contienen</Label>
          <Input
            id="comment-keywords"
            placeholder="precio, talla, envío"
            value={draft.keywords}
            onChange={(e) => setDraft((cur) => ({ ...cur, keywords: e.target.value }))}
          />
          <p className="text-[11px] text-muted-foreground">
            Separa con comas. Un comentario nuevo crea chat solo si pregunta por compra. Vacío = todos.
          </p>
        </div>
        <div className="flex items-start gap-2">
          <Switch
            id="comment-hide-flagged"
            checked={draft.commentHideFlagged}
            onCheckedChange={(v) => setDraft((cur) => ({ ...cur, commentHideFlagged: v }))}
          />
          <div>
            <Label htmlFor="comment-hide-flagged">Ocultar comentarios con teléfonos o insultos</Label>
            <p className="text-[11px] text-muted-foreground">Se ocultan para el público, no se borran.</p>
          </div>
        </div>
      </div>
    </AjustesCard>
  );
}

export function CallsCard({ settings }: { settings: CrmSettings }) {
  const m = useUpdateCrmSettings();
  const { draft, setDraft, dirty } = useDraft({
    callRecording: settings.callRecording ?? false,
    callHoursStart: settings.callHoursStart ?? "09:00",
    callHoursEnd: settings.callHoursEnd ?? "20:00",
    callLiveAi: settings.callLiveAi ?? false,
  });
  const badHours = draft.callHoursStart >= draft.callHoursEnd;
  return (
    <AjustesCard
      id="calls"
      title="Llamadas"
      description="Llamadas de WhatsApp desde la Bandeja. Meta avisa al cliente cuando la llamada se graba."
      canSave={dirty && !badHours}
      saving={m.isPending}
      onSave={() => m.mutate({ ...draft })}
      error={errMsg(m)}
      hint={badHours ? "El horario para llamar debe empezar antes de terminar." : null}
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Switch
            id="call-recording"
            checked={draft.callRecording}
            onCheckedChange={(v) => setDraft((cur) => ({ ...cur, callRecording: v }))}
          />
          <Label htmlFor="call-recording">Grabar llamadas</Label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Label htmlFor="call-hours-start">Horario para llamar</Label>
            <p className="text-[11px] text-muted-foreground">Fuera de este horario el botón Llamar se desactiva.</p>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <Input
              id="call-hours-start"
              type="time"
              aria-label="Llamar desde"
              className="w-28"
              value={draft.callHoursStart}
              onChange={(e) => setDraft((cur) => ({ ...cur, callHoursStart: e.target.value }))}
            />
            a
            <Input
              id="call-hours-end"
              type="time"
              aria-label="Llamar hasta"
              className="w-28"
              value={draft.callHoursEnd}
              onChange={(e) => setDraft((cur) => ({ ...cur, callHoursEnd: e.target.value }))}
            />
          </div>
        </div>
        <div className="flex items-start gap-2">
          <Switch
            id="call-live-ai"
            checked={draft.callLiveAi}
            onCheckedChange={(v) => setDraft((cur) => ({ ...cur, callLiveAi: v }))}
          />
          <div>
            <Label htmlFor="call-live-ai">La IA escucha y sugiere en vivo</Label>
            <p className="text-[11px] text-muted-foreground">
              Transcribe la llamada, marca los pasos del guion y sugiere qué responder a cada objeción.
            </p>
          </div>
        </div>
      </div>
    </AjustesCard>
  );
}
