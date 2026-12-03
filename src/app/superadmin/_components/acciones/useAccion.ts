"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { mensajeError } from "@/lib/superadmin/acciones";

/**
 * FEAT-37 tanda 2 — una acción del superadmin dentro de un diálogo. El requestId nace al abrir el diálogo y se
 * conserva entre reintentos: si la primera vez el pedido llegó pero la respuesta no, el backend devuelve el mismo
 * resultado en vez de aplicarlo dos veces. Mientras guarda no acepta otro clic.
 */
export function useAccion<T>(fn: (requestId: string) => Promise<T>, exito: string | ((resultado: T) => string)) {
  const queryClient = useQueryClient();
  const [requestId] = useState(() => crypto.randomUUID());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enCurso = useRef(false);

  const ejecutar = async (): Promise<T | undefined> => {
    if (enCurso.current) return undefined;
    enCurso.current = true;
    setGuardando(true);
    setError(null);
    try {
      const resultado = await fn(requestId);
      toast.success(typeof exito === "function" ? exito(resultado) : exito);
      void queryClient.invalidateQueries({ queryKey: ["superadmin"] });
      return resultado;
    } catch (e) {
      setError(mensajeError(e));
      return undefined;
    } finally {
      enCurso.current = false;
      setGuardando(false);
    }
  };

  return { requestId, ejecutar, guardando, error };
}
