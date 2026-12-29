"use client";

import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { listPhotoFailures, type PhotoFailure } from "@/services/deliveryReviewService";

const NOW: Record<PhotoFailure["now"], { label: string; className: string }> = {
  SUBIO: { label: "Ya subió", className: "bg-[#dff7ea] text-[#17663a]" },
  PEDIR: { label: "Pedir otra foto", className: "bg-[#fde8e6] text-[#b42a22]" },
  PENDIENTE: { label: "Pendiente", className: "bg-[#fff0d2] text-[#8a3f05]" },
};

/** «Fotos que fallaron al subir» (FEAT-43 T5): lo que el portal del repartidor anotó en los últimos 7 días. */
export function PhotoFailuresCard({ companyId }: { companyId: string }) {
  const query = useQuery({
    queryKey: ["delivery-photo-failures", companyId],
    queryFn: listPhotoFailures,
    retry: false,
    staleTime: 60_000,
  });
  const rows = query.data ?? [];

  return (
    <section className="rounded-xl border bg-card p-4" data-testid="photo-failures">
      <h2 className="font-heading text-base font-semibold">Fotos que fallaron al subir</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        POWIP anota solo el celular, el navegador y el motivo. No hay que pedírselo al repartidor.
      </p>
      {query.isPending ? (
        <p className="mt-3 text-sm text-muted-foreground">Cargando…</p>
      ) : query.isError ? (
        <div className="mt-3 flex items-center gap-3 text-sm">
          <p>No se pudieron cargar las fotos que fallaron.</p>
          <Button variant="outline" size="sm" onClick={() => query.refetch()}>
            Reintentar
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Ninguna foto falló.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
                {["Pedido o ruta", "Repartidor", "Celular y navegador", "Motivo", "Ahora"].map(
                  (title) => (
                    <th key={title} className="px-3 py-2 font-medium">
                      {title}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b last:border-0">
                  <td className="px-3 py-2.5 font-semibold">{row.orderNumber ?? row.linkLabel}</td>
                  <td className="px-3 py-2.5">{row.driverName}</td>
                  <td className="px-3 py-2.5">{row.device}</td>
                  <td className="px-3 py-2.5">{row.reason}</td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${NOW[row.now].className}`}
                    >
                      {NOW[row.now].label}
                    </span>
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
