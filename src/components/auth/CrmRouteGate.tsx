"use client";

import type { ReactNode } from "react";
import { useCrmAccess } from "@/hooks/useCrmPlan";

/**
 * Pantallas que van con el CRM («WhatsApp y canales»): entra quien ms-crm deja entrar al CRM
 * (GET /crm/access: CRM pagado o regalado + rol o permiso). Sin respuesta «allowed» no se muestra.
 */
export default function CrmRouteGate({
  children,
  loading,
  denied,
}: {
  children: ReactNode;
  loading: ReactNode;
  denied: ReactNode;
}) {
  const access = useCrmAccess(true);
  if (access.isLoading) return <>{loading}</>;
  if (!access.isSuccess || access.data?.allowed !== true) return <>{denied}</>;
  return <>{children}</>;
}
