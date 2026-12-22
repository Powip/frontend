import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "@/components/atencion-cliente/cod-v3/toastCod";
import { apiErrorMessage } from "@/lib/orderStock";
import { type FichaCod, getFichaCod } from "@/services/codService";

/**
 * La ficha de un lead y sus acciones, que van de a una y en orden: «Confirmar venta» espera a que
 * termine de guardarse lo que se estaba escribiendo.
 */
export function useFichaCod(id: string) {
  const client = useQueryClient();
  const clave = useMemo(() => ["cod", "ficha", id], [id]);
  const consulta = useQuery({ queryKey: clave, queryFn: ({ signal }) => getFichaCod(id, signal), refetchInterval: 20_000, retry: false });
  const cola = useRef<Promise<unknown>>(Promise.resolve());
  const [enCurso, setEnCurso] = useState(0);

  const encolar = useCallback(<T,>(tarea: () => Promise<T>): Promise<T> => {
    const turno = cola.current.then(tarea);
    cola.current = turno.catch(() => undefined);
    return turno;
  }, []);

  /** Pide el cambio y deja en pantalla la ficha que respondió, aunque un refresco viejo llegue después. */
  const aplicar = useCallback(async (tarea: () => Promise<FichaCod>) => {
    const nueva = await tarea();
    await client.cancelQueries({ queryKey: clave });
    client.setQueryData(clave, nueva);
    void client.invalidateQueries({ predicate: (q) => q.queryKey[0] === "cod" && q.queryKey[1] !== "ficha" });
  }, [client, clave]);

  /** Guardado de un campo: no bloquea los botones. Lanza si falla. */
  const guardar = useCallback((tarea: () => Promise<FichaCod>) => encolar(() => aplicar(tarea)), [aplicar, encolar]);

  /** Acción de un botón: bloquea los demás mientras corre y avisa si falla. `true` si salió bien. */
  const ejecutar = useCallback(async (tarea: () => Promise<unknown>, fallo: string) => {
    setEnCurso((n) => n + 1);
    try { await encolar(tarea); return true; }
    catch (error) {
      toast.error(apiErrorMessage(error, fallo));
      // Puede haber fallado porque el lead cambió en otra pantalla.
      void client.invalidateQueries({ queryKey: ["cod"] });
      return false;
    } finally { setEnCurso((n) => n - 1); }
  }, [client, encolar]);

  const accion = useCallback((tarea: () => Promise<FichaCod>, fallo = "No se pudo guardar. Intenta de nuevo.") =>
    ejecutar(() => aplicar(tarea), fallo), [aplicar, ejecutar]);

  return { ...consulta, ficha: consulta.data, ocupado: enCurso > 0, guardar, accion, ejecutar };
}
export type AccionesFicha = Pick<ReturnType<typeof useFichaCod>, "ocupado" | "accion" | "ejecutar">;
