"use client";

import { Suspense } from "react";
import { MiRendimientoScreen } from "@/features/equipo/MiRendimientoScreen";

// useSearchParams (?userId= para la vista previa del admin) necesita Suspense.
export default function EquipoMiRendimientoPage() {
  return (
    <Suspense fallback={null}>
      <MiRendimientoScreen />
    </Suspense>
  );
}
