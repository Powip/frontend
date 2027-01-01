"use client";
import { Loader2 } from "lucide-react";
import { usePersonLabel } from "@/hooks/useCrmPeople";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { crmError } from "@/services/crmService";
import { useCrmMe } from "@/hooks/useCrmMe";
import { useCrmSettings, useUpdateCrmSettings } from "@/hooks/useCrmTeam";
import { queueKeys, useSetUserScope, useTeamScope } from "@/hooks/useCrmQueues";
import { crmKeys } from "@/lib/crmSse";
import { CHAT_QUEUES, QUEUE_LABELS, type ChatQueue, type TeamScopeMember } from "@/types/crmQueues";
import { CRM_UNREACHABLE } from "./ConversationList";
import EquipoAdminGate from "./EquipoAdminGate";
import CrmHealthBanner from "./CrmHealthBanner";
import PermisosVentaCard from "./PermisosVentaCard";
import { StoreDot } from "./QueueBar";
import {
  AgenciasCard,
  AtencionCard,
  CodCard,
  NumerosCard,
  PermisosChatCard,
  RepartoCard,
  RescateCard,
  ZonaCard,
} from "./EquipoReglasCards";

export const NEED_ONE_STORE = "Cada persona necesita al menos una tienda.";
export const NEED_ONE_QUEUE = "Elige al menos una cola para esta persona.";

/** Siguiente juego de tiendas al marcar o desmarcar una. Todas marcadas = sin límite (vacío). */
export function toggleStore(current: string[], allIds: string[], storeId: string, on: boolean): string[] | null {
  const cur = current.length === 0 ? allIds : current;
  const next = on ? [...new Set([...cur, storeId])] : cur.filter((x) => x !== storeId);
  const kept = allIds.filter((x) => next.includes(x));
  if (kept.length === 0) return null;
  return kept.length === allIds.length ? [] : kept;
}

export function toggleQueue(current: ChatQueue[], queue: ChatQueue, on: boolean): ChatQueue[] | null {
  const next = on ? [...new Set([...current, queue])] : current.filter((q) => q !== queue);
  const ordered = CHAT_QUEUES.filter((q) => next.includes(q));
  return ordered.length === 0 ? null : ordered;
}

function QueuesSwitch() {
  const settings = useCrmSettings();
  const update = useUpdateCrmSettings();
  const qc = useQueryClient();
  const on = !!settings.data?.queuesEnabled;
  return (
    <section className="space-y-2 rounded-md border bg-card p-4" data-testid="card-queues-switch">
      <div className="flex items-start gap-3">
        <Switch
          id="queues-enabled"
          checked={on}
          disabled={!settings.data || update.isPending}
          onCheckedChange={(v) =>
            update.mutate(
              { queuesEnabled: v },
              {
                onSuccess: () => {
                  qc.invalidateQueries({ queryKey: crmKeys.summary });
                  qc.invalidateQueries({ queryKey: crmKeys.conversations });
                  qc.invalidateQueries({ queryKey: queueKeys.teamScope });
                },
              },
            )
          }
        />
        <div className="space-y-1">
          <Label htmlFor="queues-enabled" className="text-sm font-semibold">
            Bandeja por colas
          </Label>
          <p className="text-xs text-muted-foreground">
            Separa los chats en Ventas, Rescate, Atención al cliente y Confirmación COD. Cada persona ve solo sus
            tiendas y sus colas. Apagado, la Bandeja sigue como hoy.
          </p>
        </div>
      </div>
    </section>
  );
}

function MemberRow({
  member,
  stores,
  canEdit,
}: {
  member: TeamScopeMember;
  stores: Array<{ id: string; name: string }>;
  canEdit: boolean;
}) {
  const save = useSetUserScope();
  const personLabel = usePersonLabel();
  const allIds = stores.map((s) => s.id);
  const storeIds = member.storeIds.length === 0 ? allIds : member.storeIds;
  const send = (input: { storeIds: string[]; queues: ChatQueue[] }) =>
    save.mutate(
      { userId: member.userId, input },
      { onError: (err) => toast.error(crmError(err).message) },
    );
  const name = personLabel(member.userId, member.userName) || "Sin nombre";
  return (
    <tr className="border-t" data-testid="scope-row">
      <td className="py-1.5 pr-3">
        <b className="text-sm">{name}</b>
        {!member.configured && <div className="text-[11px] text-muted-foreground">Colas por defecto</div>}
      </td>
      {stores.map((s) => (
        <td key={s.id} className="px-2 py-1.5 text-center">
          <Checkbox
            checked={storeIds.includes(s.id)}
            disabled={!canEdit || save.isPending}
            aria-label={`${name} atiende ${s.name}`}
            onCheckedChange={(v) => {
              const next = toggleStore(member.storeIds, allIds, s.id, v === true);
              if (!next) return void toast.error(NEED_ONE_STORE);
              send({ storeIds: next, queues: member.queues });
            }}
          />
        </td>
      ))}
      {CHAT_QUEUES.map((q) => (
        <td key={q} className="px-2 py-1.5 text-center">
          <Checkbox
            checked={member.queues.includes(q)}
            disabled={!canEdit || save.isPending}
            aria-label={`${name} ve la cola ${QUEUE_LABELS[q].name}`}
            onCheckedChange={(v) => {
              const next = toggleQueue(member.queues, q, v === true);
              if (!next) return void toast.error(NEED_ONE_QUEUE);
              send({ storeIds: member.storeIds, queues: next });
            }}
          />
        </td>
      ))}
    </tr>
  );
}

function ScopeMatrix() {
  const { isAdmin } = useCrmMe();
  const q = useTeamScope();
  const err = q.isError ? crmError(q.error) : null;
  return (
    <section className="space-y-3 rounded-md border bg-card p-4" data-testid="card-team-scope">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold">Quién atiende qué</h2>
        <p className="text-xs text-muted-foreground">
          Cada persona ve solo sus tiendas y sus colas. La cola Confirmación COD solo la ve quien tenga el permiso
          {q.data ? ` (máximo ${q.data.codMax} personas)` : ""}. Tú, como administrador, ves todo.
        </p>
      </div>
      {q.isLoading && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando equipo…
        </p>
      )}
      {err && (
        <div role="alert" className="space-y-2 text-sm">
          <p className="font-medium text-destructive">{err.unreachable ? CRM_UNREACHABLE : err.message}</p>
          <Button size="sm" variant="outline" onClick={() => q.refetch()}>
            Reintentar
          </Button>
        </div>
      )}
      {q.data && q.data.members.length === 0 && (
        <p className="text-xs text-muted-foreground">Todavía no hay personas con actividad en el CRM.</p>
      )}
      {q.data && q.data.members.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1 pr-3 font-medium">Persona</th>
                {q.data.stores.map((s) => (
                  <th key={s.id} className="px-2 py-1 text-center font-medium">
                    <StoreDot name={s.name} />
                  </th>
                ))}
                {CHAT_QUEUES.map((k) => (
                  <th key={k} className="px-2 py-1 text-center font-medium" title={QUEUE_LABELS[k].hint}>
                    {QUEUE_LABELS[k].name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.data.members.map((m) => (
                <MemberRow key={m.userId} member={m} stores={q.data.stores} canEdit={isAdmin} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!isAdmin && <p className="text-xs text-muted-foreground">Solo el administrador cambia esta tabla.</p>}
    </section>
  );
}

/** Reparto, permisos y rescate (capítulo 7): solo con los ajustes ya cargados. */
function RulesCards() {
  const settings = useCrmSettings();
  if (!settings.data) return null;
  return (
    <div className="grid gap-4 lg:grid-cols-2" data-testid="team-rules">
      <RepartoCard settings={settings.data} />
      <PermisosChatCard settings={settings.data} />
      <NumerosCard settings={settings.data} />
      <CodCard settings={settings.data} />
      <div className="lg:col-span-2">
        <RescateCard settings={settings.data} />
      </div>
      <AtencionCard settings={settings.data} />
      <ZonaCard settings={settings.data} />
      <div className="lg:col-span-2">
        <AgenciasCard settings={settings.data} />
      </div>
    </div>
  );
}

/** «Equipo y colas» (CRM v16, capítulos 6-7): colas, matriz persona × tiendas × colas, reparto y rescate. */
export default function EquipoColasView() {
  return (
    <EquipoAdminGate>
      <div className="w-full space-y-4">
        <h1 className="text-lg font-semibold">Equipo y colas</h1>
        <CrmHealthBanner />
        <QueuesSwitch />
        <ScopeMatrix />
        <RulesCards />
        <PermisosVentaCard />
      </div>
    </EquipoAdminGate>
  );
}
