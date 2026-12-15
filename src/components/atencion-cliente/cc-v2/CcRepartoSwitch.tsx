"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Shuffle } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { setRepartoCc, type ContextoAsignacionCc } from "@/services/agentesService";
import { apiErrorMessage } from "@/lib/orderStock";

interface Props {
  asignacion: ContextoAsignacionCc | undefined;
  /** Se llama después de encender o apagar, para refrescar la cola. */
  onCambio?: () => void;
}

/**
 * Interruptor del reparto de Gestión CC de la empresa. Solo lo ve el administrador.
 * Apagado: todo como antes. Encendido: Powip reparte los pedidos nuevos y cada asesora ve solo los suyos.
 */
export function CcRepartoSwitch({ asignacion, onCambio }: Props) {
  const queryClient = useQueryClient();
  const [confirmar, setConfirmar] = useState(false);
  const [guardando, setGuardando] = useState(false);

  if (!asignacion?.esGestor) return null;
  const activo = asignacion.repartoActivo;
  const activas = asignacion.asesoras.length;
  const sinActivar = asignacion.asesorasSinActivar ?? 0;

  async function guardar(valor: boolean) {
    setGuardando(true);
    try {
      const r = await setRepartoCc(valor);
      toast.success(
        valor
          ? `Reparto encendido: los pedidos nuevos se reparten entre ${r.asesorasActivas} asesora(s) activa(s)`
          : "Reparto apagado: todas vuelven a ver la cola completa",
      );
      await queryClient.invalidateQueries({ queryKey: ["cc-asignacion"] });
      onCambio?.();
    } catch (error) {
      toast.error(apiErrorMessage(error, "No se pudo cambiar el reparto"));
    } finally {
      setGuardando(false);
      setConfirmar(false);
    }
  }

  return (
    <>
      <div
        data-testid="cc-reparto"
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs"
      >
        <Shuffle className="h-3.5 w-3.5 text-primary" />
        <span className="font-medium text-gray-700">Reparto automático</span>
        <Switch
          aria-label={activo ? "Apagar reparto automático" : "Encender reparto automático"}
          checked={activo}
          disabled={guardando}
          onCheckedChange={(valor) => (valor ? setConfirmar(true) : void guardar(false))}
        />
        <span className={activo ? "text-primary font-medium" : "text-gray-500"}>
          {activo ? `Encendido · ${activas} asesora(s) activa(s)` : "Apagado"}
        </span>
      </div>

      <AlertDialog open={confirmar} onOpenChange={(open) => !guardando && setConfirmar(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Encender el reparto automático?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>
                  Powip repartirá cada pedido nuevo, por turno, entre las asesoras activas
                  {activas > 0 ? ` (${activas} hoy)` : ""}. Cada asesora verá y trabajará solo sus pedidos.
                </p>
                <p>Los pedidos sin asesora los asignas tú desde la columna «Asesora» o seleccionándolos.</p>
                {sinActivar > 0 && (
                  <p data-testid="cc-reparto-aviso" className="text-amber-700 font-medium">
                    {sinActivar} asesora(s) sin activar dejarán de ver la cola hasta que las actives en Agentes.
                  </p>
                )}
                {activas === 0 && (
                  <p className="text-amber-700 font-medium">
                    Ninguna asesora está activa: los pedidos nuevos quedarán sin asesora hasta que actives alguna.
                  </p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={guardando}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={guardando}
              onClick={(e) => {
                e.preventDefault();
                void guardar(true);
              }}
            >
              {guardando ? "Encendiendo..." : "Encender reparto"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
