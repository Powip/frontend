"use client";

import { useQuery } from "@tanstack/react-query";
import { CrmPipelineView } from "@/components/superadmin/CrmPipelineView";
import { useAuth } from "@/contexts/AuthContext";
import { useLeads } from "@/hooks/useLeads";
import { getAllPlans, type Plan } from "@/services/subscriptionService";

const SIN_PLANES: Plan[] = [];
const SIN_LEADS: unknown[] = [];

// FEAT-37 — el CRM de leads se queda tal cual (decisión de Octa del 2026-12-01): solo pasa a su propia ruta.
export default function SuperadminCrmPage() {
  const { auth } = useAuth();
  const token = auth?.accessToken;
  const { data: leads = SIN_LEADS, isLoading } = useLeads(token);
  const { data: plans = SIN_PLANES } = useQuery({
    queryKey: ["superadmin", "plans"],
    queryFn: () => getAllPlans(token as string),
    enabled: !!token,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  return <CrmPipelineView leads={leads} token={token} isLoading={isLoading} auth={auth} plans={plans} />;
}
