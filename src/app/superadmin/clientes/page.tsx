"use client";

import { Suspense } from "react";
import { PanelSkeleton } from "@/components/panel-control/PanelStates";
import { ClientesView } from "../_components/ClientesView";

// FEAT-37 — Clientes del superadmin. Suspense: la vista lee los filtros de la URL (useSearchParams).
export default function SuperadminClientesPage() {
  return (
    <Suspense fallback={<PanelSkeleton variant="tabla" label="clientes" />}>
      <ClientesView />
    </Suspense>
  );
}
