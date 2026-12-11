"use client";

import { Suspense } from "react";
import { PanelSkeleton } from "@/components/panel-control/PanelStates";
import { UnitEconomicsView } from "../_components/UnitEconomicsView";

// FEAT-37 T4-1 — Unit Economics del superadmin. Suspense: la vista lee el mes de la URL (?mes=, useSearchParams).
export default function SuperadminUnitEconomicsPage() {
  return (
    <Suspense fallback={<PanelSkeleton variant="kpis" label="unit economics" />}>
      <UnitEconomicsView />
    </Suspense>
  );
}
