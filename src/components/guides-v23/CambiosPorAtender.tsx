"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useCambios, useDevoluciones } from "@/hooks/useCambios";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { useSolicitudesAbiertas } from "@/hooks/useGuiasT4";
import type { Cambio } from "@/services/cambiosService";
import type { Solicitud } from "@/services/solicitudesService";
import { cn } from "@/lib/utils";
import { CambioDialog } from "./CambioDialog";
import { alertaShalom, cambioAbierto, diasTexto, esperaAlNegocio, ETAPAS, listaRecoge, seEntrega } from "./cambios";
import { type AbrirCaso, SiguientePaso } from "./SiguientePaso";
import { SolicitudDialog } from "./SolicitudDialog";
import { abierta, TIPOS } from "./solicitudes";
import { usePermisosCambio } from "./useAccionCambio";

interface Fila { id: string; numero: string; pedido: string; cliente: string | null; que: string; nota?: string; tono?: "rojo" | "verde"; c?: Cambio; s?: Solicitud }

/** FEAT-44 T3 (§7) — en «Necesita Atención»: devoluciones atrasadas, cambios listos para despachar y lo que espera a alguien. */
export function CambiosPorAtender() {
  const v23 = useGuiasV23();
  const permisos = usePermisosCambio();
  const consultas = [useCambios(), useDevoluciones(), useSolicitudesAbiertas()] as const;
  const [{ data: cambios }, { data: devoluciones }, { data: solicitudes }] = consultas;
  const fallo = consultas.some((q) => q.isError);
  const [caso, setCaso] = useState<AbrirCaso | null>(null);
  const [solicitud, setSolicitud] = useState<Solicitud | null>(null);
  if (!v23 || (!cambios && !solicitudes && !fallo)) return null;

  const atrasadas = (devoluciones?.items ?? []).filter((d) => d.atrasada);
  const yaEsta = new Set(atrasadas.map((d) => d.id));
  const abiertos = (cambios?.items ?? []).filter((c) => cambioAbierto(c) && !yaEsta.has(c.id));
  const debeVolver = (c: Cambio) => (c.recoge?.length ? `Debe volver ${listaRecoge(c)}` : c.lineas.map((l) => l.nombre).join(", ") || c.reporte?.nombre || c.faltan?.map((x) => x.nombre).join(", "));
  const deCaso = (c: Cambio) => ({ id: c.id, numero: c.codigo, pedido: c.orderNumber, cliente: c.cliente, c });
  const listo = (c: Cambio) => c.estadoTexto === "En Preparados" && c.vinculadoEstado !== "ASIGNADO_A_GUIA";
  const porRevisar = (solicitudes?.items ?? []).filter((s) => s.estado === "revision");
  const filas: Fila[] = [
    ...atrasadas.map((d) => ({ ...deCaso(d), tono: "rojo" as const, que: d.etapa === "diferencia" ? ETAPAS.diferencia.texto : `${ETAPAS[d.etapa].texto}: ${diasTexto(d.dias)}`, nota: debeVolver(d) })),
    ...abiertos.filter(listo).map((c) => ({
      ...deCaso(c), tono: "verde" as const, que: "Listo para despachar",
      nota: `${seEntrega(c).length ? `Sale ${seEntrega(c).join(", ")}` : `Sale a recoger ${listaRecoge(c)}`}${c.vinculadoCourier ? ` con ${c.vinculadoCourier}` : ""}`,
    })),
    ...abiertos.filter((c) => !listo(c) && (esperaAlNegocio(c) || !!alertaShalom(c))).map((c) => ({ ...deCaso(c), que: c.aviso || alertaShalom(c) || c.estadoTexto, nota: debeVolver(c) })),
    ...porRevisar.map((s) => ({ id: s.id, numero: TIPOS[s.tipo].titulo, pedido: s.orderNumber, cliente: s.cliente, que: "Por revisar", s })),
  ];
  const total = (cambios?.items ?? []).filter(cambioAbierto).length + (solicitudes?.items ?? []).filter(abierta).length;

  return (
    <section className="rounded-xl border bg-card p-4 shadow-sm" aria-label="Solicitudes por atender">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3 className="flex-1 text-base font-bold">Solicitudes por atender</h3>
        <Button asChild size="sm" variant="outline"><Link href="/operaciones/guias?tab=solicitudes">Ver todo en Solicitudes ({total})</Link></Button>
      </div>
      {fallo && (
        <p role="alert" className="mb-3 flex flex-wrap items-center gap-2 text-sm text-destructive">
          No se pudo cargar todo. Puede faltar alguna solicitud.
          <Button size="sm" variant="outline" onClick={() => consultas.forEach((q) => { if (q.isError) void q.refetch(); })}>Reintentar</Button>
        </p>
      )}
      {!filas.length ? (!fallo &&
        <p className="text-sm text-muted-foreground">{total ? "Hay solicitudes en proceso, ninguna atrasada." : "Sin solicitudes por atender."}</p>
      ) : (
        <div className="max-h-96 overflow-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b text-left text-xs text-muted-foreground">{["Solicitud", "Pedido", "Qué pasa"].map((t) => <th key={t} className="py-2 pr-3 font-medium">{t}</th>)}<th><span className="sr-only">Acción</span></th></tr></thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.id} className="border-b last:border-0" data-testid={`atender-${f.numero}`}>
                  <td className="py-2.5 pr-3 font-semibold">{f.numero}</td>
                  <td className="py-2.5 pr-3">{f.pedido}<br /><span className="text-xs text-muted-foreground">{f.cliente}</span></td>
                  <td className="py-2.5 pr-3">
                    <b className={cn(f.tono === "rojo" && "text-[#b42a22] dark:text-red-300", f.tono === "verde" && "text-[#17663a] dark:text-emerald-300")}>{f.que}</b>
                    {f.nota && <><br /><span className="text-xs text-muted-foreground">{f.nota}</span></>}
                  </td>
                  <td className="py-2.5 text-right">
                    <span className="inline-flex items-center gap-2">
                      {f.c && <Button size="sm" variant="link" className="h-auto px-0" aria-label={`Ver detalle de ${f.numero}`} onClick={() => setCaso({ orderId: f.c!.orderId, cambioId: f.c!.id })}>Ver detalle</Button>}
                      {f.c && <SiguientePaso c={f.c} permisos={permisos} onAbrir={setCaso} />}
                      {f.s && (solicitudes?.puedeResolver
                        ? <Button size="sm" aria-label={`Resolver ${f.pedido}`} onClick={() => setSolicitud(f.s!)}>Resolver</Button>
                        : <span className="text-xs text-muted-foreground">Lo resuelve el administrador.</span>)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {caso && <CambioDialog {...caso} onClose={() => setCaso(null)} />}
      {solicitud && <SolicitudDialog id={solicitud.id} orderId={solicitud.orderId} onClose={() => setSolicitud(null)} />}
    </section>
  );
}
