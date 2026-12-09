"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { AVISO_INCIERTO, esIncierto, mensajeError } from "@/lib/superadmin/acciones";

/**
 * FEAT-37 tanda 2 — una acción del superadmin dentro de un diálogo. El requestId nace al abrir el diálogo y se
 * conserva entre reintentos: si la primera vez el pedido llegó pero la respuesta no, el backend devuelve el mismo
 * resultado en vez de aplicarlo dos veces. Mientras guarda no acepta otro clic. Después de una falla sin respuesta
 * clara (`incierto`) el diálogo bloquea los campos: con datos distintos y el mismo requestId el backend devolvería
 * lo de antes sin aplicar lo nuevo.
 *
 * `falla` es para una respuesta 200 que trae un paso sin hacer (la empresa del alta con el almacén en `failed`): si
 * devuelve un texto, no es un éxito. Se muestra como error, el diálogo sigue abierto para reintentar, y las listas se
 * refrescan porque algo sí se guardó.
 */
export function useAccion<T>(
  fn: (requestId: string) => Promise<T>,
  exito: string | ((resultado: T) => string),
  falla?: (resultado: T) => string | null,
) {
  const queryClient = useQueryClient();
  const [requestId] = useState(() => crypto.randomUUID());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [incierto, setIncierto] = useState(false);
  const enCurso = useRef(false);

  const ejecutar = async (): Promise<T | undefined> => {
    if (enCurso.current) return undefined;
    enCurso.current = true;
    setGuardando(true);
    setError(null);
    try {
      const resultado = await fn(requestId);
      const incompleto = falla?.(resultado) ?? null;
      if (incompleto) {
        setIncierto(false);
        setError(incompleto);
        void queryClient.invalidateQueries({ queryKey: ["superadmin"] });
        return undefined;
      }
      toast.success(typeof exito === "function" ? exito(resultado) : exito);
      void queryClient.invalidateQueries({ queryKey: ["superadmin"] });
      return resultado;
    } catch (e) {
      const dudoso = esIncierto(e);
      const mensaje = mensajeError(e);
      setIncierto(dudoso);
      setError(dudoso ? `${mensaje.endsWith(".") ? mensaje : `${mensaje}.`} ${AVISO_INCIERTO}` : mensaje);
      // Si se guardó, la ficha y el historial lo muestran.
      if (dudoso) void queryClient.invalidateQueries({ queryKey: ["superadmin"] });
      return undefined;
    } finally {
      enCurso.current = false;
      setGuardando(false);
    }
  };

  return { requestId, ejecutar, guardando, error, incierto };
}
