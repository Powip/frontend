"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { isCompleteQuotationLocation, type QuotationLocation } from "@/components/quotations/quotationLocations";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { fetchShalomAgencyOptions } from "@/services/shalomService";
import { buscarAgencias, zonaDeAgencia } from "./agenciasShalom";
import { ZonaSelects } from "./ZonaSelects";

export interface AgenciaElegida { nombre: string; id: string }
export const SIN_AGENCIA: AgenciaElegida = { nombre: "", id: "" };

export const useAgenciasShalom = () => useQuery({
  queryKey: ["shalom-agencias"],
  queryFn: async () => {
    const lista = await fetchShalomAgencyOptions();
    if (!lista?.length) throw new Error("Sin agencias");
    return lista;
  },
  retry: 1,
  staleTime: 60 * 60_000,
});

/**
 * La agencia de Shalom sale siempre de su lista: nunca se escribe a mano. Se busca por agencia, distrito, provincia o
 * departamento y, al elegirla, la zona se llena sola. Si la lista no carga, se reintenta.
 */
export function AgenciaShalomCorrecta({ zona, elegida, excluir, onElegir, onZona, etiqueta = "Agencia correcta", distrito }: {
  zona: QuotationLocation;
  elegida: AgenciaElegida;
  /** La agencia errada: no se ofrece. */
  excluir?: string | null;
  onElegir: (agencia: AgenciaElegida, zona: QuotationLocation) => void;
  onZona: (zona: QuotationLocation) => void;
  etiqueta?: string;
  distrito?: string;
}) {
  const [busca, setBusca] = useState("");
  const { data, isError, isFetching, refetch } = useAgenciasShalom();
  const opciones = useMemo(() => {
    const lista = (data ?? []).filter((a) => a.id_agencia !== excluir);
    const vistas = buscarAgencias(lista, busca);
    const actual = lista.find((a) => a.id_agencia === elegida.id);
    return (actual && !vistas.includes(actual) ? [actual, ...vistas] : vistas).map((a) => ({ value: a.id_agencia, label: a.nombre_agencia }));
  }, [data, excluir, busca, elegida.id]);
  if (isError && !data)
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm">
        <span className="min-w-0 flex-1">No se pudo cargar la lista de agencias de Shalom.</span>
        <Button type="button" size="sm" variant="outline" disabled={isFetching} onClick={() => void refetch()}>Reintentar</Button>
      </div>
    );
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label>{etiqueta}</Label>
        <Combobox
          ariaLabel={etiqueta}
          value={elegida.id}
          options={opciones}
          placeholder={data ? "Busca y elige la agencia" : "Cargando agencias..."}
          searchPlaceholder="Agencia, distrito, provincia o departamento"
          emptyMessage="No hay agencias con ese nombre"
          disabled={!data}
          onSearchChange={setBusca}
          onValueChange={(id) => {
            const agencia = data?.find((a) => a.id_agencia === id);
            if (agencia) onElegir({ nombre: `Shalom — ${agencia.nombre_agencia}`.slice(0, 150), id }, zonaDeAgencia(agencia));
          }}
        />
      </div>
      {elegida.id && !isCompleteQuotationLocation(zona) && <ZonaSelects id="agencia" zona={zona} onCambio={onZona} distrito={distrito} />}
    </div>
  );
}
