"use client";

import { Suspense } from "react";
import { PanelSkeleton } from "@/components/panel-control/PanelStates";
import { ConfiguracionView } from "../_components/ConfiguracionView";

// FEAT-37 T4-1 — Configuración del superadmin.
export default function SuperadminConfiguracionPage() {
  return (
    <Suspense fallback={<PanelSkeleton variant="tabla" label="configuración" />}>
      <ConfiguracionView />
    </Suspense>
  );
}
