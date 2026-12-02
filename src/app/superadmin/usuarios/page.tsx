"use client";

import { Suspense } from "react";
import { PanelSkeleton } from "@/components/panel-control/PanelStates";
import { UsuariosView } from "../_components/UsuariosView";

// FEAT-37 — Usuarios del superadmin. Suspense: la vista lee los filtros de la URL (useSearchParams).
export default function SuperadminUsuariosPage() {
  return (
    <Suspense fallback={<PanelSkeleton variant="tabla" label="usuarios" />}>
      <UsuariosView />
    </Suspense>
  );
}
