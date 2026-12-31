"use client";
import { SeguimientosSelector } from "./SeguimientosSelector";
import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Loader2, MessageCircle, Pause, Play, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { crmError } from "@/services/crmService";
import { useCrmMe } from "@/hooks/useCrmMe";
import { useTeamMembers } from "@/hooks/useCrmTeam";
import { useRemoveMyRvVersion, useRompeVistos, useRvActions, useRvConversation } from "@/hooks/useCrmRompeVisto";
import type { RvRow } from "@/types/crmRompeVisto";
import { CRM_UNREACHABLE } from "./ConversationList";
import { bandejaUrl } from "./format";
import { RvSendDialog } from "./RompeVistoSection";
import { RV_KIND_ICON, rvIsDue, rvPhaseText } from "./rompeVistoLib";

function Kpi({ label, value, hint, tone, testId }: { label: string; value: number; hint: string; tone?: string; testId: string }) {
  return (
    <div className="rounded-md border bg-card px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={cn("text-xl font-semibold tabular-nums", tone)} data-testid={testId}>
        {value}
      </p>
      <p className="text-[11px] text-muted-foreground">{hint}</p>
    </div>
  );
}

/** Carga el chat y abre la ventana de envío del descuento que toca. */
function SendFromList({ row, onClose }: { row: RvRow; onClose: () => void }) {
  const q = useRvConversation(row.conversationId);
  const chat = q.data?.chat;
  const gone = !q.isLoading && (!chat || chat.nextIndex === null);
  useEffect(() => {
    if (!gone) return;
    if (q.isError) toast.error(crmError(q.error).message);
    onClose();
  }, [gone, q.isError, q.error, onClose]);
  if (!chat || chat.nextIndex === null) return null;
  return <RvSendDialog chat={chat} customerName={row.customerName} conversationId={row.conversationId} onClose={onClose} />;
}

function Row({ row, showSeller, onSend }: { row: RvRow; showSeller: boolean; onSend: (r: RvRow) => void }) {
  const { pause } = useRvActions(row.conversationId);
  const due = rvIsDue(row.phase);
  const paused = row.phase === "paused";
  return (
    <tr className="border-b align-top last:border-0" data-testid="rv-row">
      <td className="p-2">
        <b>{row.customerName ?? "Sin nombre"}</b>
      </td>
      <td className="p-2 text-xs">{row.productName}</td>
      <td className="p-2 text-xs tabular-nums">
        {row.position} de {row.totalSteps}
      </td>
      <td className="p-2 text-xs">
        <b>{row.offer}</b>
      </td>
      <td className="p-2 text-xs">
        {row.material ? `${RV_KIND_ICON[row.material.kind] ?? "📎"} ${row.material.title}` : "—"}
        {row.mine && (
          <Badge variant="outline" className="ml-1">
            mi versión
          </Badge>
        )}
      </td>
      <td className={cn("p-2 text-xs", due && "font-medium text-red-600")}>{rvPhaseText(row.phase, row.dueAt, row.lateMinutes)}</td>
      {showSeller && <td className="p-2 text-xs">{row.assignedUserName ?? "Sin asignar"}</td>}
      <td className="p-2">
        <div className="flex flex-nowrap justify-end gap-1">
          <Button size="sm" variant={due ? "default" : "outline"} disabled={paused} onClick={() => onSend(row)}>
            <Send /> Enviar
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={pause.isPending}
            onClick={() => pause.mutateAsync(!paused).catch((e) => toast.error(crmError(e).message))}
          >
            {paused ? <Play /> : <Pause />} {paused ? "Reanudar" : "Pausar"}
          </Button>
          <Button size="sm" variant="ghost" asChild>
            <Link href={bandejaUrl(row.conversationId)} aria-label={`Abrir chat de ${row.customerName ?? "cliente"}`}>
              <MessageCircle /> Chat
            </Link>
          </Button>
        </div>
      </td>
    </tr>
  );
}

/** «Rompe vistos» (Hoy, v16 17.3): clientes que dejaron el precio en visto y el descuento que les toca. */
export default function RompeVistosView() {
  const { isSupervisor } = useCrmMe();
  const [assignee, setAssignee] = useState("");
  const q = useRompeVistos(isSupervisor ? assignee : "");
  const members = useTeamMembers();
  const removeVersion = useRemoveMyRvVersion();
  const [sending, setSending] = useState<RvRow | null>(null);
  const err = q.error ? crmError(q.error) : null;
  const data = q.data;
  const late = data?.rows.filter((r) => r.phase === "late") ?? [];

  return (
    <div className="min-w-0 space-y-4">
      <SeguimientosSelector current="hoy" />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Rompe vistos</h2>
          <p className="text-sm text-muted-foreground">
            Clientes que dejaron el precio en visto y el descuento que les toca.{" "}
            {isSupervisor ? "Todas las vendedoras." : "Solo tus chats."}
          </p>
        </div>
        {isSupervisor && (
          <select
            aria-label="Vendedora"
            className="h-8 w-full min-w-0 rounded-md border bg-background px-2 text-sm sm:w-64"
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
          >
            <option value="">Todas las vendedoras</option>
            {(members.data ?? []).map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.userName}
              </option>
            ))}
          </select>
        )}
      </div>

      {q.isLoading && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando rompe vistos…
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

      {data && (
        <>
          {isSupervisor && late.length > 0 && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                {late.length === 1 ? "1 rompe visto lleva" : `${late.length} rompe vistos llevan`} más de 30 min sin
                enviarse: {late.map((r) => `${r.customerName ?? "Sin nombre"} (${r.assignedUserName ?? "sin asignar"})`).join(", ")}.
              </span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi label="Por enviar ahora" value={data.kpis.dueNow} hint="ya les toca" tone={data.kpis.dueNow ? "text-red-600" : undefined} testId="rv-kpi-due" />
            <Kpi label="Programados" value={data.kpis.scheduled} hint="salen más tarde" testId="rv-kpi-scheduled" />
            <Kpi label="Enviados" value={data.kpis.sent} hint="últimos 7 días" testId="rv-kpi-sent" />
            <Kpi label="Respondieron" value={data.kpis.replied} hint="después de un descuento" testId="rv-kpi-replied" />
          </div>

          <div className="overflow-x-auto rounded-md border bg-card">
            {data.rows.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                No hay rompe vistos en marcha. Se inician desde el chat, en el panel del pedido, al enviar el precio.
              </p>
            ) : (
              <table className="w-full min-w-[52rem] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="p-2 font-medium">Cliente</th>
                    <th className="p-2 font-medium">Producto</th>
                    <th className="p-2 font-medium">Descuento</th>
                    <th className="p-2 font-medium">Oferta</th>
                    <th className="p-2 font-medium">Adjunto</th>
                    <th className="p-2 font-medium">Sale</th>
                    {isSupervisor && <th className="p-2 font-medium">Vendedora</th>}
                    <th className="p-2" />
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <Row key={r.conversationId} row={r} showSeller={isSupervisor} onSend={setSending} />
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <section className="space-y-2 rounded-md border bg-card p-3" aria-label="Mis versiones">
            <div>
              <h3 className="text-sm font-semibold">Mis versiones</h3>
              <p className="text-xs text-muted-foreground">Mensajes y adjuntos que guardaste para tus rompe vistos.</p>
            </div>
            {data.myVersions.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Aún no guardas ninguna. Al enviar, marca «Guardar como mi versión».
              </p>
            ) : (
              <ul className="divide-y">
                {data.myVersions.map((v) => (
                  <li key={`${v.storeProductId}-${v.position}`} className="flex items-center gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        {v.productName} · descuento {v.position}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {v.material ? `${RV_KIND_ICON[v.material.kind] ?? "📎"} ${v.material.title} · ` : ""}
                        {v.message.slice(0, 90)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={removeVersion.isPending}
                      onClick={() =>
                        removeVersion
                          .mutateAsync({ storeProductId: v.storeProductId, position: v.position })
                          .then(() => toast.success("Vuelves a la versión del negocio."))
                          .catch((e) => toast.error(crmError(e).message))
                      }
                    >
                      <Trash2 /> Volver a la del negocio
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      {sending && <SendFromList row={sending} onClose={() => setSending(null)} />}
    </div>
  );
}
