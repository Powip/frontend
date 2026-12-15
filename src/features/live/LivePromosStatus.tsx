"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getLivePromos, liveAdminError } from "./liveService";
import type { LivePromoOverview, LivePromoState } from "./types";

const STATE_TEXT: Record<LivePromoState, { label: string; hint: string; tone: string }> = {
  IN_LIVE: {
    label: "Activa en el live",
    hint: "Se aplica a los pedidos de este live.",
    tone: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  MISSING_CHANNEL: {
    label: "No está en el live",
    hint: "Edítala en Packs y promos y marca el canal «Live Powip».",
    tone: "bg-amber-50 text-amber-800 border-amber-200",
  },
  EXPIRED: {
    label: "Vencida",
    hint: "Ya pasó su fecha de fin. Cambia las fechas en Packs y promos.",
    tone: "bg-red-50 text-red-800 border-red-200",
  },
  SCHEDULED: {
    label: "Programada",
    hint: "Todavía no empieza.",
    tone: "bg-sky-50 text-sky-800 border-sky-200",
  },
  CAMPAIGN: {
    label: "No aplica al live",
    hint: "Las campañas no se aplican en el live.",
    tone: "bg-muted text-muted-foreground border-border",
  },
};

const dateFormat = new Intl.DateTimeFormat("es-PE", { day: "2-digit", month: "short", year: "numeric" });
const formatDate = (value: string | null) => (value ? dateFormat.format(new Date(value)) : null);

function range(promo: LivePromoOverview) {
  const from = formatDate(promo.startsAt);
  const to = formatDate(promo.endsAt);
  if (from && to) return `${from} – ${to}`;
  if (to) return `hasta ${to}`;
  if (from) return `desde ${from}`;
  return null;
}

/**
 * Explica por qué una promoción entra o no al live. Un pack se agrega como producto (arriba);
 * una promoción se aplica sola, pero solo si tiene el canal «Live Powip» y está vigente.
 */
export default function LivePromosStatus({ storeId }: { storeId: string }) {
  const [promos, setPromos] = useState<LivePromoOverview[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    getLivePromos(storeId, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setPromos(list);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(liveAdminError(cause));
      });
    return () => controller.abort();
  }, [storeId]);

  if (error) return <p className="text-xs text-muted-foreground">{error}</p>;
  if (!promos || !promos.length) return null;
  return (
    <section aria-label="Promociones y el live" className="space-y-2 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Promociones y el live</h3>
        <Link href="/packs-promos" className="text-xs font-medium text-primary underline-offset-2 hover:underline">
          Ir a Packs y promos
        </Link>
      </div>
      <ul className="divide-y">
        {promos.map((promo) => {
          const text = STATE_TEXT[promo.state];
          const dates = range(promo);
          return (
            <li key={promo.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-2 text-sm">
              <span className="min-w-40 flex-1 font-medium">
                {promo.name}
                {dates ? <span className="ml-2 text-xs font-normal text-muted-foreground">{dates}</span> : null}
              </span>
              <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${text.tone}`}>{text.label}</span>
              <span className="basis-full text-xs text-muted-foreground sm:basis-auto sm:max-w-xs">{text.hint}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
