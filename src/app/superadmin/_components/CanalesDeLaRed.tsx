"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { useSuperadminCompanies } from "@/hooks/useSuperadminData";
import { canalesDeLaRed, oportunidadDe } from "@/lib/superadmin/panel";
import { FranjaFuente, Tarjeta } from "./ui";

const negociosTexto = (n: number): string => `${n} ${n === 1 ? "negocio" : "negocios"}`;

/**
 * FEAT-37 T6-2a — «Canales de venta de la red» (`channelsWidget` del mockup): por dónde venden los negocios según el
 * cuestionario de registro (`onboarding_sales_channels` de ms-company) y qué integración pide cada canal. Los números son
 * conteos de empresas; el ancho de cada barra es solo visual (contra el canal con más negocios) y no se muestra.
 */
export function CanalesDeLaRed() {
  const companies = useSuperadminCompanies();

  if (companies.isError) {
    return (
      <FranjaFuente
        nombre="empresas"
        error={companies.error}
        onReintentar={() => void companies.refetch()}
        reintentando={companies.isFetching}
      />
    );
  }
  if (!companies.data) {
    return (
      <div role="status" aria-label="Cargando canales de venta" className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Skeleton className="h-40 w-full rounded-[14px]" />
        <Skeleton className="h-40 w-full rounded-[14px]" />
      </div>
    );
  }

  const { canales, respondieron } = canalesDeLaRed(companies.data);
  if (canales.length === 0) {
    return (
      <p className="rounded-[14px] border border-pc-border bg-pc-card px-[17px] py-[15px] text-[12.5px] text-pc-text-muted">
        Ningún negocio respondió todavía por dónde vende.
      </p>
    );
  }

  const mayor = canales[0].negocios;
  const top = canales[0];
  return (
    <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <Tarjeta
        titulo="Dónde venden tus negocios"
        herramientas={<span className="text-[11px] font-semibold text-pc-text-muted">{negociosTexto(respondieron)}</span>}
      >
        <ul className="space-y-2.5">
          {canales.map(({ canal, negocios }) => (
            <li key={canal} className="flex items-center gap-3 text-[12px]">
              <span className="w-40 shrink-0 truncate font-semibold text-pc-text" title={canal}>
                {canal}
              </span>
              <span aria-hidden="true" className="h-2 flex-1 overflow-hidden rounded-full bg-pc-border-soft">
                <span className="block h-full rounded-full bg-pc-primary" style={{ width: `${(negocios / mayor) * 100}%` }} />
              </span>
              <span className="w-8 shrink-0 text-right font-bold tabular-nums text-pc-text">{negocios}</span>
            </li>
          ))}
        </ul>
      </Tarjeta>
      <Tarjeta titulo="Oportunidad de producto">
        <dl className="divide-y divide-pc-border-soft text-[12px]">
          {canales.slice(0, 4).map(({ canal, negocios }) => (
            <div key={canal} className="flex items-center justify-between gap-3 py-2">
              <dt className="text-pc-text-muted">{`${negocios} ${negocios === 1 ? "vende" : "venden"} en ${canal}`}</dt>
              <dd className="text-right font-semibold text-pc-primary">{oportunidadDe(canal)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2.5 rounded-[10px] bg-pc-primary-soft px-3 py-2.5 text-[11.5px] text-pc-text">
          Prioriza la integración de <b>{top.canal}</b> — es donde más venden ({negociosTexto(top.negocios)}).
        </p>
      </Tarjeta>
    </div>
  );
}
