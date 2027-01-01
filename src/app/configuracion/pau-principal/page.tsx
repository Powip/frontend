"use client";

import { Suspense } from "react";
import { PauHub } from "@/features/agente/pau/PauHub";

/** La clave de IA de Pau vive ahora en la pantalla de Pau, pestaña «Consumo y llave de IA». */
export default function ClaveAgentePage() {
  return (
    <Suspense>
      <PauHub inicial="consumo" />
    </Suspense>
  );
}
