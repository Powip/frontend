"use client";
import { useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { mensajeDeError } from "../agenteApi";
import { Cargando, Encabezado, Fallo, TARJETA, usePanelQuery } from "./comun";
import { fijarPermiso, getPermisos, type Permiso } from "./panelApi";

const RIESGO: Record<Permiso["riesgo"], { texto: string; variante: "success" | "info" | "warning" | "error" }> = {
  leer: { texto: "Leer", variante: "success" },
  sugerir: { texto: "Sugerir", variante: "info" },
  ejecutar: { texto: "Ejecutar reversible", variante: "warning" },
  alto: { texto: "Alto", variante: "error" },
  dinero: { texto: "Dinero", variante: "error" },
  irreversible: { texto: "Irreversible", variante: "error" },
};

export function QuePuedeHacer() {
  const queryClient = useQueryClient();
  const consulta = usePanelQuery("permisos", getPermisos);
  const [guardando, setGuardando] = useState("");

  if (consulta.isError) return <Fallo error={consulta.error} onReintentar={() => void consulta.refetch()} />;
  if (!consulta.data) return <Cargando />;
  const { filas, puedeCambiar } = consulta.data;

  const cambiar = async (fila: Permiso, activo: boolean) => {
    setGuardando(fila.id);
    try {
      await fijarPermiso(fila.id, activo);
      toast.success(activo ? `Pau puede: ${fila.nombre}` : `Pau ya no puede: ${fila.nombre}`);
    } catch (error) {
      toast.error(mensajeDeError(error));
    } finally {
      await queryClient.invalidateQueries({ queryKey: ["pau-panel"] });
      setGuardando("");
    }
  };

  return (
    <section className={TARJETA}>
      <Encabezado
        titulo="Qué puede hacer Pau"
        detalle="Permiso efectivo = rol de quien habla y permiso de Pau y fase y tope de consumo. Dinero e irreversibles siempre los confirma una persona."
      />
      {!puedeCambiar ? (
        <p className="mt-2 text-xs text-muted-foreground">Solo el dueño o un administrador cambia estos permisos.</p>
      ) : null}
      <div className="mt-3 overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="bg-muted/60 text-muted-foreground">
            <tr>
              {["Herramienta", "Módulo", "Riesgo", "Pau con clientes", "Pau con el equipo", "Roles", "Confirmación", "Fase mín."].map((c) => (
                <th key={c} scope="col" className="px-2 py-2 font-medium">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map((fila) => (
              <tr key={fila.id} className="border-t" data-testid={`permiso-${fila.id}`}>
                <th scope="row" className="px-2 py-2 text-sm font-medium">
                  {fila.nombre}
                </th>
                <td className="px-2 py-2 text-muted-foreground">{fila.modulo}</td>
                <td className="px-2 py-2">
                  <Badge variant={RIESGO[fila.riesgo].variante}>{RIESGO[fila.riesgo].texto}</Badge>
                </td>
                <td className="px-2 py-2 text-center text-muted-foreground">—</td>
                <td className="px-2 py-2">
                  {fila.fija ? (
                    <span className="inline-flex items-center gap-1 text-muted-foreground">
                      <Lock className="h-3 w-3" aria-hidden="true" /> Fijo POWIP
                    </span>
                  ) : !fila.disponible ? (
                    <span className="text-muted-foreground">Aún no disponible</span>
                  ) : (
                    <Switch
                      aria-label={`Pau con el equipo: ${fila.nombre}`}
                      checked={fila.activo}
                      disabled={!puedeCambiar || guardando !== ""}
                      onCheckedChange={(activo) => void cambiar(fila, activo)}
                    />
                  )}
                </td>
                <td className="px-2 py-2 text-muted-foreground">{fila.roles}</td>
                <td className="px-2 py-2 text-muted-foreground">{fila.confirmacion}</td>
                <td className="px-2 py-2 text-muted-foreground">{fila.fase}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        «Pau con clientes» es el agente de WhatsApp del CRM: sus permisos se ven en la Seguridad de Pau, no aquí.
      </p>
    </section>
  );
}
