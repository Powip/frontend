"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  decidirRetornoPagado,
  getRetornosPagados,
  type RetornoPagado,
} from "@/services/equipoCompService";
import { errorTexto, Seccion } from "../EquipoUi";
import { formatPeriodo } from "../equipoFormat";
import { Nota } from "./CompUi";
import { dinero } from "./compFormat";

const clave = (r: RetornoPagado) => `${r.userId}|${r.mesPagado}|${r.orderId}`;

/** FEAT-48 — pedidos que volvieron cuando su comisión ya estaba aprobada o pagada: una persona decide en cada uno. */
export function CompRetornos({ periodo }: { periodo: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["equipo", "comp", "retornos", periodo],
    queryFn: () => getRetornosPagados(periodo),
    retry: false,
  });
  const decidir = useMutation({
    mutationFn: (v: { r: RetornoPagado; accion: "ajustar" | "no_descontar" }) =>
      decidirRetornoPagado(periodo, v.r, v.accion),
    onSuccess: (_, { r, accion }) =>
      toast.success(
        accion === "no_descontar"
          ? `${r.orden}: no se le descuenta a ${r.userName}`
          : r.monto < 0
            ? `Se descontarán ${dinero(-r.monto, r.moneda)} a ${r.userName} en ${formatPeriodo(periodo)}`
            : `Se devolverán ${dinero(r.monto, r.moneda)} a ${r.userName} en ${formatPeriodo(periodo)}`,
      ),
    onError: (e) => toast.error(errorTexto(e, "No se pudo guardar la decisión.")),
    onSettled: () => qc.invalidateQueries({ queryKey: ["equipo", "comp"] }),
  });

  if (q.isError)
    return (
      <Nota tono="amber">
        No se pudo revisar si volvió algún pedido ya pagado.{" "}
        <button type="button" className="font-semibold underline" onClick={() => void q.refetch()}>
          Reintentar
        </button>
      </Nota>
    );
  if (!q.data?.length) return null;

  return (
    <Seccion titulo="Pedidos que volvieron y ya se pagaron">
      <p className="mb-3 text-sm text-muted-foreground">
        Esta comisión se pagó con el pedido entregado y después el paquete volvió. Tú decides si se
        ajusta en el pago de {formatPeriodo(periodo)}. Si te equivocas, quita el ajuste en el detalle
        de la persona.
      </p>
      <ul className="divide-y rounded-lg border">
        {q.data.map((r) => {
          const descuenta = r.monto < 0;
          return (
            <li key={clave(r)} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
              <div className="min-w-0">
                <p>
                  <b>{r.orden}</b> · {r.userName}
                </p>
                <p className="text-xs text-muted-foreground">
                  {descuenta
                    ? `Ganó ${dinero(-r.monto, r.moneda)} por este pedido en ${formatPeriodo(r.mesPagado)}. Volvió ${r.dias === 1 ? "1 día" : `${r.dias} días`} después de entregarse.`
                    : `Se le descontaron ${dinero(r.monto, r.moneda)} de ${formatPeriodo(r.mesPagado)} y ya no corresponde.`}
                </p>
                {r.bloqueo && (
                  <p className="text-xs text-amber-700 dark:text-amber-300">{r.bloqueo}</p>
                )}
              </div>
              {!r.bloqueo && (
                <div className="flex flex-wrap gap-2">
                  {descuenta && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={decidir.isPending}
                      onClick={() => decidir.mutate({ r, accion: "no_descontar" })}
                    >
                      No descontar
                    </Button>
                  )}
                  <Button
                    size="sm"
                    disabled={decidir.isPending}
                    onClick={() => decidir.mutate({ r, accion: "ajustar" })}
                  >
                    {descuenta ? "Descontar" : "Devolver"} {dinero(Math.abs(r.monto), r.moneda)}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Seccion>
  );
}
