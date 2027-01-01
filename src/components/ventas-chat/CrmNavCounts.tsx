"use client";

import { useInboxSummary } from "@/hooks/useCrmChat";
import { useRompeVistos } from "@/hooks/useCrmRompeVisto";
import { cn } from "@/lib/utils";

/**
 * Contadores del menú del CRM (cap. 5.1): Bandeja con los chats sin responder del alcance de la
 * persona y Rompe vistos con los que toca enviar ahora (rojo). Solo se montan dentro del módulo
 * CRM del menú, que ya exige acceso confirmado por ms-crm.
 */
function NavCount({ value, tone, label }: { value: number; tone: "primary" | "danger"; label: string }) {
  if (!value || value <= 0) return null;
  return (
    <span
      aria-label={`${value} ${label}`}
      title={`${value} ${label}`}
      className={cn(
        "ml-auto shrink-0 min-w-[18px] rounded-full px-1.5 py-px text-center text-[10px] font-bold leading-4 text-white",
        tone === "danger" ? "bg-red-600" : "bg-primary",
      )}
    >
      {value > 99 ? "99+" : value}
    </span>
  );
}

export function BandejaNavCount() {
  const summary = useInboxSummary();
  return <NavCount value={summary.data?.unanswered ?? 0} tone="primary" label="sin responder" />;
}

export function RompeVistosNavCount() {
  const rv = useRompeVistos("");
  return <NavCount value={rv.data?.kpis?.dueNow ?? 0} tone="danger" label="toca enviar ahora" />;
}

/** Contador del ítem del menú según su ruta (null si la pantalla no lleva contador). */
export function CrmNavCount({ href }: { href: string }) {
  if (href === "/comercial/ventas-chat/bandeja") return <BandejaNavCount />;
  if (href === "/comercial/ventas-chat/rompe-vistos") return <RompeVistosNavCount />;
  return null;
}
