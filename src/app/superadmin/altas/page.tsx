"use client";

import { Suspense } from "react";
import { PanelSkeleton } from "@/components/panel-control/PanelStates";
import { AltasView } from "../_components/AltasView";

// FEAT-37 T5-3 — Altas del superadmin: la cola de Activación y «Nueva alta». Suspense: la vista lee los filtros de la URL
// (useSearchParams).
export default function SuperadminAltasPage() {
  return (
    <Suspense fallback={<PanelSkeleton variant="tabla" label="la cola de Activación" />}>
      <AltasView />
    </Suspense>
  );
}
