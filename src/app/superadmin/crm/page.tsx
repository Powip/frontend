"use client";

import { useQuery } from "@tanstack/react-query";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/panel-control/PanelStates";
import { useAuth } from "@/contexts/AuthContext";
import { useLeads } from "@/hooks/useLeads";
import { getAllPlans, type Plan } from "@/services/subscriptionService";
import { AdquisicionView } from "../_components/AdquisicionView";

const SIN_PLANES: Plan[] = [];
const SIN_LEADS: unknown[] = [];

// FEAT-37 — el CRM de leads se queda tal cual (decisión de Octa del 2026-12-01): solo pasa a su propia ruta.
// T6-1: la tabla comercial abre con la búsqueda de `?buscar=` (el buscador global de la barra superior lleva un lead acá), así
// que lee la URL con `useSearchParams` y necesita el Suspense.
// T6-2b: la página es «Adquisición» del mockup (KPIs, dashboard de leads, bandeja…); el CRM de hoy va adentro, sin su
// encabezado, y sigue dentro del mismo Suspense.
export default function SuperadminCrmPage() {
  const { auth } = useAuth();
  const token = auth?.accessToken;
  const {
    data: leads = SIN_LEADS,
    isLoading,
    isError: leadsError,
    error: leadsErrorCausa,
    isFetching: leadsReintentando,
    refetch,
  } = useLeads(token);
  const { data: plans = SIN_PLANES } = useQuery({
    queryKey: ["superadmin", "plans"],
    queryFn: () => getAllPlans(token as string),
    enabled: !!token,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  return (
    <Suspense fallback={<PanelSkeleton variant="tabla" label="el CRM" />}>
      <AdquisicionView
        leads={leads}
        token={token}
        isLoading={isLoading}
        auth={auth}
        plans={plans}
        leadsError={leadsError}
        leadsErrorCausa={leadsErrorCausa}
        leadsReintentando={leadsReintentando}
        onReintentarLeads={() => void refetch()}
      />
    </Suspense>
  );
}
