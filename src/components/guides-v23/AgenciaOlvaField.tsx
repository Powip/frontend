"use client";

import { useEffect } from "react";
import { useOlvaAgencyCascade } from "@/components/olva/send-to-olva/hooks/use-olva-agency-cascade";
import { toOlvaAgencyLabel } from "@/components/olva/send-to-olva/utils/to-olva-agency-label";
import { Combobox } from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";

/**
 * Agencias de Olva en la zona elegida: las del distrito o, si Olva no tiene ahí, las de la provincia. Quien lo usa pone
 * la zona como `key`: al cambiarla, busca de nuevo.
 */
export function AgenciaOlvaField({ zona, elegida, onElegir, onSinCatalogo, etiqueta = "Agencia correcta" }: {
  zona: { department: string; province: string; district: string };
  elegida: string;
  onElegir: (agencia: { codigo: string; nombre: string }) => void;
  /** Olva no respondió: la agencia se escribe a mano. */
  onSinCatalogo: () => void;
  etiqueta?: string;
}) {
  const { province, departments, provinces, agencies } = useOlvaAgencyCascade({
    department: [zona.department], province: [zona.province], district: [zona.district],
  });
  const falla = departments.isError || provinces.isError || agencies.isError;
  useEffect(() => {
    if (falla) onSinCatalogo();
    // Solo al fallar: `onSinCatalogo` cambia en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [falla]);
  const lista = agencies.data ?? [];
  return (
    <div className="space-y-1">
      <Label>{etiqueta}</Label>
      <Combobox
        value={elegida}
        options={lista.map((a) => ({ value: a.code, label: toOlvaAgencyLabel(a) }))}
        placeholder={zona.province ? "Elige una agencia de Olva" : "Elige departamento y provincia"}
        searchPlaceholder="Buscar agencia"
        emptyMessage="Olva no tiene agencias en esa zona"
        disabled={!province}
        isLoading={departments.isFetching || provinces.isFetching || agencies.isFetching}
        onValueChange={(codigo) => {
          const agencia = lista.find((a) => a.code === codigo);
          onElegir(agencia ? { codigo, nombre: `Olva — ${toOlvaAgencyLabel(agencia)}`.slice(0, 150) } : { codigo: "", nombre: "" });
        }}
      />
    </div>
  );
}
