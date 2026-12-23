"use client";

import { ArrowRight, Inbox } from "lucide-react";
import Link from "next/link";
import { WaCallout } from "@/components/whatsapp/ui/WaCallout";
import { waButton } from "@/components/whatsapp/ui/wa-classes";
import { useAuth } from "@/contexts/AuthContext";
import { useCrmAccess } from "@/hooks/useCrmPlan";

export const INBOX_ATTENTION_HREF = "/comercial/ventas-chat/bandeja?cola=atencion";

/**
 * CRM v16 · cap. 20: con Ventas por chat, las respuestas a los avisos llegan a la Bandeja.
 * Sin CRM no se muestra: el tablero de Conversaciones sigue como hoy.
 */
export function InboxBanner() {
  const { auth } = useAuth();
  const crmAccess = useCrmAccess(!!auth?.company?.id);
  if (!(crmAccess.isSuccess && crmAccess.data?.allowed === true)) return null;

  return (
    <WaCallout tone="primary" icon={Inbox}>
      <div className="flex flex-wrap items-center gap-3">
        <p className="m-0 min-w-0 flex-1 basis-[280px]">
          <b>¿Y «Conversaciones»?</b> Con Ventas por chat, las respuestas a los avisos llegan a la
          Bandeja, cola Atención al cliente, con su pedido al lado. Sin CRM, el tablero sigue como
          hoy.
        </p>
        <Link href={INBOX_ATTENTION_HREF} className={waButton({ variant: "default", size: "sm" })}>
          Ir a la Bandeja
          <ArrowRight aria-hidden="true" />
        </Link>
      </div>
    </WaCallout>
  );
}
