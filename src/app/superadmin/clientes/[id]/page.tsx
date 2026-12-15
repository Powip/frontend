"use client";

import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { PanelSkeleton } from "@/components/panel-control/PanelStates";
import { useAdminClients, useSuperadminCompanies } from "@/hooks/useSuperadminData";
import { useClienteFicha } from "@/hooks/useSuperadminListas";
import { claveDeRuta, empresasDelDueñoDe, esPestaña, fichaDesdeFilas, hrefPerfil } from "@/lib/superadmin/perfil";
import type { AdminInsights, AdminInsightsFicha } from "@/lib/superadmin/types";
import { PerfilEmpresa, PerfilSinFila } from "../../_components/PerfilEmpresa";

// FEAT-37 T6-2a — el Perfil 360 de una empresa en página propia. La clave de la fila (`c1`, `user:u9`) llega escapada en
// la ruta y la pestaña en `?pestana=`. Suspense: la página lee la URL (useSearchParams).

/** Las listas de Clientes que ya se leyeron (páginas, la lista entera): las que traen filas. */
function listasEnCache(queryClient: QueryClient): AdminInsights[] {
  return queryClient
    .getQueriesData<AdminInsights>({ queryKey: ["superadmin", "insights"] })
    .map(([, datos]) => datos)
    .filter((datos): datos is AdminInsights => Array.isArray(datos?.rows));
}

function PerfilDeLaRuta() {
  const key = claveDeRuta(useParams<{ id: string }>().id);
  const q = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [now] = useState(() => new Date());

  // Con la fila en una lista que ya se leyó, se pinta en el acto (con las empresas del dueño de esa lista) mientras llega
  // la del servidor.
  const listas = useMemo(() => listasEnCache(queryClient), [queryClient]);
  const fichaDesdeCache = useMemo<AdminInsightsFicha | undefined>(() => {
    for (const datos of listas) {
      const ficha = fichaDesdeFilas(datos, key);
      if (ficha) return ficha;
    }
    return undefined;
  }, [listas, key]);
  const ficha = useClienteFicha(key, fichaDesdeCache);
  const clients = useAdminClients();
  const companies = useSuperadminCompanies();

  const row = ficha.data?.row ?? null;
  const filas = useMemo(() => listas.flatMap((datos) => datos.rows), [listas]);
  const empresasDelDueño = useMemo(
    () => empresasDelDueñoDe(row, ficha.data?.ownerCompanies, filas),
    [row, ficha.data?.ownerCompanies, filas],
  );

  if (!row) return <PerfilSinFila consulta={ficha} />;

  const pedida = q?.get("pestana");
  const empresa = row.companyId ? (companies.data?.find((c) => c.id === row.companyId) ?? null) : null;
  return (
    <PerfilEmpresa
      key={key}
      row={row}
      empresa={empresa}
      clients={clients.data ?? null}
      now={now}
      empresasDelDueño={empresasDelDueño}
      pestañaInicial={esPestaña(pedida) ? pedida : "salud"}
      onPestaña={(p) => router.replace(hrefPerfil(key, p), { scroll: false })}
    />
  );
}

export default function SuperadminPerfilEmpresaPage() {
  return (
    <Suspense fallback={<PanelSkeleton variant="kpis" label="la empresa" />}>
      <PerfilDeLaRuta />
    </Suspense>
  );
}
