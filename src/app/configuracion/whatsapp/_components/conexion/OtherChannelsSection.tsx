"use client";

import { ArrowRight, Loader2 } from "lucide-react";
import Link from "next/link";
import { WaCardHeader } from "@/components/whatsapp/ui/WaCard";
import { WaPill } from "@/components/whatsapp/ui/WaPill";
import { waButton } from "@/components/whatsapp/ui/wa-classes";
import { useAuth } from "@/contexts/AuthContext";
import { useChannelAccounts, useCrmAccess } from "@/hooks/useCrmPlan";

export const CRM_CHANNELS_HREF = "/comercial/ventas-chat/ajustes#meta";

const CHANNEL_LABEL: Record<string, string> = { instagram: "Instagram", messenger: "Messenger" };

/**
 * CRM v16 · 20.2: Instagram, Messenger y comentarios se listan con sus cuentas (las mismas de
 * Ajustes del CRM, donde se conectan). TikTok: «Próximamente».
 */
export function OtherChannelsSection() {
  const { auth } = useAuth();
  const crmAccess = useCrmAccess(!!auth?.company?.id);
  const hasCrm = crmAccess.isSuccess && crmAccess.data?.allowed === true;

  return (
    <section
      aria-labelledby="other-channels-title"
      className="mt-5 min-w-0 border-t border-wa-border pt-5"
    >
      <WaCardHeader
        level={3}
        titleId="other-channels-title"
        title="Instagram, Messenger y comentarios"
        description="Los mensajes y comentarios de tus páginas llegan a la Bandeja de Ventas por chat. Se conectan con Facebook en Ajustes del CRM."
        actions={
          hasCrm && (
            <Link href={CRM_CHANNELS_HREF} className={waButton({ variant: "default", size: "sm" })}>
              Conectar o editar
              <ArrowRight aria-hidden="true" />
            </Link>
          )
        }
      />
      {hasCrm ? (
        <MetaAccounts />
      ) : (
        <p className="m-0 text-[13px] text-wa-muted">
          {crmAccess.isLoading ? "Revisando Ventas por chat…" : "Necesita Ventas por chat."}
        </p>
      )}
      <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-dashed border-wa-border-strong px-3.5 py-2.5 text-[13px]">
        <b>TikTok</b>
        <WaPill tone="neutral">Próximamente</WaPill>
      </div>
    </section>
  );
}

function MetaAccounts() {
  const accounts = useChannelAccounts();
  const { auth } = useAuth();
  const storeNames = new Map((auth?.company?.stores ?? []).map((s) => [s.id, s.name]));
  const rows = (accounts.data ?? []).filter((a) => a.channel in CHANNEL_LABEL);

  if (accounts.isLoading) {
    return (
      <p role="status" className="m-0 flex items-center gap-2 text-[13px] text-wa-muted">
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> Cargando cuentas…
      </p>
    );
  }
  if (accounts.isError) {
    return (
      <p role="alert" className="m-0 text-[13px] text-wa-red">
        No se pudieron cargar las cuentas de Instagram y Messenger.
      </p>
    );
  }
  if (rows.length === 0) {
    return (
      <p className="m-0 text-[13px] text-wa-muted">
        Todavía no hay páginas de Instagram ni Messenger conectadas.
      </p>
    );
  }
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {rows.map((a) => (
        <li
          key={a.id}
          className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-wa-border px-3.5 py-2.5 text-[13px]"
        >
          <WaPill tone="info">{CHANNEL_LABEL[a.channel]}</WaPill>
          <b className="min-w-0 truncate">{a.name ?? a.accountId}</b>
          <span className="text-wa-muted">
            {a.storeId ? (storeNames.get(a.storeId) ?? "Tienda") : "Sin tienda"}
          </span>
          <WaPill tone={a.isActive ? "ok" : "neutral"} className="ml-auto">
            {a.isActive ? "Activa" : "Apagada"}
          </WaPill>
        </li>
      ))}
    </ul>
  );
}
