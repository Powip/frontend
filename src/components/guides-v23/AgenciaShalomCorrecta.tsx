"use client";

import { useState } from "react";
import type { QuotationLocation } from "@/components/quotations/quotationLocations";
import { ShalomAgencyField } from "@/components/shalom/ShalomAgencyField";
import { Button } from "@/components/ui/button";

export interface AgenciaElegida { nombre: string; id: string; api: string }

/** La agencia de Shalom sale siempre de su lista: nunca se escribe a mano. Si la lista no carga, se reintenta. */
export function AgenciaShalomCorrecta({ zona, elegida, excluir, onElegir }: {
  zona: QuotationLocation; elegida: AgenciaElegida; excluir?: string | null; onElegir: (a: AgenciaElegida) => void;
}) {
  const [caido, setCaido] = useState(false);
  if (caido)
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm">
        <span className="min-w-0 flex-1">No se pudo cargar la lista de agencias de Shalom.</span>
        <Button type="button" size="sm" variant="outline" onClick={() => setCaido(false)}>Reintentar</Button>
      </div>
    );
  return (
    <ShalomAgencyField
      label="Agencia correcta"
      selectedAgency={elegida.api}
      onSelect={(a) => onElegir({ nombre: `Shalom — ${a.nombre_agencia}`.slice(0, 150), id: String(a.id_agencia), api: a.api_name })}
      onClear={() => onElegir({ nombre: "", id: "", api: "" })}
      onCatalogUnavailable={() => setCaido(true)}
      location={zona}
      excludeId={excluir}
      required
    />
  );
}
