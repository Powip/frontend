"use client";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { mensajeDeError } from "../agenteApi";
import { BOTON_BORDE, Cargando, Encabezado, Fallo, fechaHora, TARJETA, usePanelQuery } from "./comun";
import { type Actividad, deshacerActividad, getActividad } from "./panelApi";

export function Historial() {
  const queryClient = useQueryClient();
  const consulta = usePanelQuery("actividad", getActividad);
  const [ocupado, setOcupado] = useState("");

  if (consulta.isError) return <Fallo error={consulta.error} onReintentar={() => void consulta.refetch()} />;
  if (!consulta.data) return <Cargando />;
  const filas = consulta.data.actividad;

  const deshacer = async (fila: Actividad) => {
    if (!fila.id || ocupado) return;
    setOcupado(fila.id);
    try {
      const { mensaje } = await deshacerActividad(fila.id);
      toast.success(`Acción deshecha: ${mensaje}`);
    } catch (error) {
      toast.error(mensajeDeError(error));
    } finally {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["pau-panel"] }),
        queryClient.invalidateQueries({ queryKey: ["agente-acceso"] }),
        queryClient.invalidateQueries({ queryKey: ["agente-clave"] }),
      ]);
      setOcupado("");
    }
  };

  return (
    <section className={TARJETA}>
      <Encabezado titulo="Historial de acciones de Pau" detalle="Todo lo que Pau ejecutó, por qué, quién lo confirmó y si se puede deshacer." />
      {filas.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Todavía no hay acciones.</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="bg-muted/60 text-muted-foreground">
              <tr>
                {["Cuándo", "Qué hizo Pau", "Por qué", "Confirmó", "Deshacer"].map((c) => (
                  <th key={c} scope="col" className="px-2 py-2 font-medium">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filas.map((fila, i) => (
                <tr key={fila.id ?? `${fila.cuando}-${i}`} className="border-t align-top" data-testid="actividad">
                  <td className="whitespace-nowrap px-2 py-2 text-muted-foreground">{fechaHora(fila.cuando)}</td>
                  <td className="px-2 py-2 text-sm">{fila.que}</td>
                  <td className="px-2 py-2 text-muted-foreground">{fila.porque}</td>
                  <td className="break-all px-2 py-2 text-muted-foreground">{fila.confirmo}</td>
                  <td className="px-2 py-2">
                    {fila.deshecho ? (
                      <Badge variant="secondary" title={`Por ${fila.deshecho.por} el ${fechaHora(fila.deshecho.cuando)}`}>
                        Deshecho
                      </Badge>
                    ) : fila.sePuedeDeshacer ? (
                      <Button type="button" size="sm" variant="outline" className={cn(BOTON_BORDE, "h-7 px-2 text-xs")} disabled={ocupado !== ""} onClick={() => void deshacer(fila)}>
                        {ocupado === fila.id ? (
                          <Loader2 className="mr-1 h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <Undo2 className="mr-1 h-3 w-3" aria-hidden="true" />
                        )}
                        Deshacer
                      </Button>
                    ) : (
                      <span className="text-muted-foreground">
                        {fila.reversible ? "Solo quien lo hizo o un administrador" : "No se puede deshacer"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
