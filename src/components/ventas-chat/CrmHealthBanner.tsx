"use client";
import Link from "next/link";
import { useQueries, useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useCrmMe } from "@/hooks/useCrmMe";
import { getCrmHealth, type CrmHealthCheck } from "@/services/crmTeamService";
import { getWhatsAppNotificationNumber } from "@/features/whatsapp/api/notification-number.api";

/** Tope de tiendas que se revisan para el aviso de números (cada una es una consulta). */
const MAX_STORES = 20;

export const NO_NOTIFICATION_NUMBER: CrmHealthCheck = {
  key: "store_without_number",
  title: "Una tienda no tiene número para los avisos",
  text: "Sin número no salen avisos de envío ni plantillas fuera de 24 h. Se elige en Configuración › WhatsApp y canales.",
  fixHref: "/configuracion/whatsapp",
};

export function healthHeader(count: number): string {
  return count === 1 ? "1 cosa impide vender bien" : `${count} cosas impiden vender bien`;
}

/**
 * Lo que impide vender bien (CRM v19, cap. 45; mockup checks23). Junta lo que dice ms-crm
 * (reparto, COD, seguimientos) con las tiendas sin número para los avisos (ms-integrations).
 */
export function useCrmHealth(enabled = true) {
  const { stores } = useCrmMe(enabled);
  const health = useQuery({ queryKey: ["crm", "health"], queryFn: getCrmHealth, retry: false, enabled });
  const numbers = useQueries({
    queries: stores.slice(0, MAX_STORES).map((s) => ({
      queryKey: ["whatsapp", "notification-number", s.id],
      queryFn: () => getWhatsAppNotificationNumber(s.id),
      retry: false,
      enabled,
      staleTime: 5 * 60_000,
    })),
  });
  const missing = stores
    .slice(0, MAX_STORES)
    .filter((_s, i) => numbers[i]?.data && !numbers[i].data!.current)
    .map((s) => s.name);
  const items: CrmHealthCheck[] = [...(health.data?.items ?? [])];
  if (missing.length > 0) items.push({ ...NO_NOTIFICATION_NUMBER, stores: missing });
  return { items, isLoading: health.isLoading };
}

function CheckRow({ item, stacked = false }: { item: CrmHealthCheck; stacked?: boolean }) {
  return (
    <li
      className={cn(
        "flex flex-col gap-2 rounded-md border border-amber-200 bg-background px-3 py-2 dark:border-amber-900",
        !stacked && "sm:flex-row sm:items-center sm:justify-between",
      )}
      data-testid="crm-health-item"
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold">{item.title}</p>
        <p className="text-xs text-muted-foreground">{item.text}</p>
        {item.stores && item.stores.length > 0 && (
          <p className="text-xs text-muted-foreground">Tienda: {item.stores.join(", ")}</p>
        )}
      </div>
      <Button asChild size="sm" variant="outline" className={cn("shrink-0", stacked && "self-start")}>
        <Link href={item.fixHref}>Resolver</Link>
      </Button>
    </li>
  );
}

/**
 * `collapsed`: en la Bandeja, cerrado («N ajustes por revisar») arriba de la lista de chats (doc v19),
 * solo para la administradora. Las filas van apiladas porque la columna mide 300 px.
 * Abierto en Equipo y colas.
 */
export default function CrmHealthBanner({ collapsed = false }: { collapsed?: boolean }) {
  const { isAdmin } = useCrmMe();
  const { items } = useCrmHealth(collapsed ? isAdmin : true);
  if (items.length === 0) return null;
  if (collapsed && !isAdmin) return null;

  const list = (
    <ul className="space-y-2">
      {items.map((item) => (
        <CheckRow key={item.key} item={item} stacked={collapsed} />
      ))}
    </ul>
  );

  if (collapsed) {
    return (
      <details className="m-2 mb-0 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200" data-testid="crm-health">
        <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium">
          <AlertTriangle className="h-4 w-4" aria-hidden />
          {items.length === 1 ? "1 ajuste por revisar" : `${items.length} ajustes por revisar`}
        </summary>
        <div className="mt-2 max-h-[50vh] space-y-2 overflow-y-auto text-foreground">
          <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">{healthHeader(items.length)}</p>
          {list}
        </div>
      </details>
    );
  }

  return (
    <section
      className={cn("space-y-2 rounded-md border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950")}
      data-testid="crm-health"
      role="region"
      aria-label="Ajustes por revisar"
    >
      <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
        <AlertTriangle className="h-4 w-4" aria-hidden /> {healthHeader(items.length)}
      </h2>
      {list}
    </section>
  );
}
