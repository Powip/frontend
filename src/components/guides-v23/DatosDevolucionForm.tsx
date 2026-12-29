"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DatosDevolucion } from "@/services/cambiosService";
import { useAgenciasShalom } from "./AgenciaShalomCorrecta";
import { buscarAgencias } from "./agenciasShalom";

export const DATOS_VACIOS: DatosDevolucion = { agencia: "", nombre: "", documento: "", telefono: "" };
const nombreDe = (a: { nombre_agencia: string }) => `Shalom — ${a.nombre_agencia}`.slice(0, 150);

/** FEAT-44 T4 — a dónde y a nombre de quién manda el cliente su producto. La agencia sale siempre de la lista de Shalom. */
export function DatosDevolucionForm({ datos, onCambio }: { datos: DatosDevolucion; onCambio: (d: Partial<DatosDevolucion>) => void }) {
  const [busca, setBusca] = useState("");
  const { data, isError, isFetching, refetch } = useAgenciasShalom();
  const elegida = data?.find((a) => nombreDe(a) === datos.agencia);
  const opciones = useMemo(() => {
    const vistas = buscarAgencias(data ?? [], busca);
    return (elegida && !vistas.includes(elegida) ? [elegida, ...vistas] : vistas).map((a) => ({ value: a.id_agencia, label: a.nombre_agencia }));
  }, [data, busca, elegida]);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1 sm:col-span-2">
        <Label>Tu agencia Shalom</Label>
        {isError && !data ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
            <span className="min-w-0 flex-1">{datos.agencia || "No se pudo cargar la lista de agencias de Shalom."}</span>
            <Button type="button" size="sm" variant="outline" disabled={isFetching} onClick={() => void refetch()}>Reintentar</Button>
          </div>
        ) : (
          <Combobox ariaLabel="Tu agencia Shalom" value={elegida?.id_agencia ?? ""} options={opciones} disabled={!data}
            placeholder={datos.agencia || (data ? "Busca y elige la agencia" : "Cargando agencias...")}
            searchPlaceholder="Agencia, distrito, provincia o departamento" emptyMessage="No hay agencias con ese nombre" onSearchChange={setBusca}
            onValueChange={(id) => { const a = data?.find((x) => x.id_agencia === id); if (a) onCambio({ agencia: nombreDe(a) }); }} />
        )}
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor="dev-nombre">A nombre de</Label>
        <Input id="dev-nombre" maxLength={160} value={datos.nombre} onChange={(e) => onCambio({ nombre: e.target.value })} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="dev-doc">DNI o RUC</Label>
        <Input id="dev-doc" maxLength={15} value={datos.documento} onChange={(e) => onCambio({ documento: e.target.value.replace(/\s/g, "") })} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="dev-tel">Teléfono</Label>
        <Input id="dev-tel" inputMode="tel" maxLength={20} value={datos.telefono} onChange={(e) => onCambio({ telefono: e.target.value })} />
      </div>
    </div>
  );
}
