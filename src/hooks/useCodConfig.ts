import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { toast } from "@/components/atencion-cliente/cod-v3/toastCod";
import { apiErrorMessage } from "@/lib/orderStock";

/** Guarda un ajuste de Gestión COD y refresca lo que depende de él. `false` si falló: ya avisó. */
export function useGuardarCod() {
  const client = useQueryClient();
  const [enCurso, setEnCurso] = useState(0);
  const guardar = useCallback(async (tarea: () => Promise<unknown>, listo: string | (() => string) = "Guardado") => {
    setEnCurso((n) => n + 1);
    try {
      await tarea();
      toast.success(typeof listo === "string" ? listo : listo());
      await client.invalidateQueries({ predicate: (q) => /^cod(-|$)/.test(String(q.queryKey[0])) });
      return true;
    } catch (error) {
      toast.error(apiErrorMessage(error, "No se pudo guardar. Intenta de nuevo."));
      return false;
    } finally { setEnCurso((n) => n - 1); }
  }, [client]);
  return { guardar, ocupado: enCurso > 0 };
}
export type GuardarCod = ReturnType<typeof useGuardarCod>["guardar"];
