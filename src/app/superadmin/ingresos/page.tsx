"use client";

import { Suspense } from "react";
import { PanelSkeleton } from "@/components/panel-control/PanelStates";
import { IngresosView } from "../_components/IngresosView";

// FEAT-37 — Ingresos del superadmin. Suspense: la vista lee `?dias=` de la URL (useSearchParams).
export default function SuperadminIngresosPage() {
  return (
    <Suspense fallback={<PanelSkeleton variant="tabla" label="ingresos" />}>
      <IngresosView />
    </Suspense>
  );
}
