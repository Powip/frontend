"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useDevoluciones } from "@/hooks/useCambios";
import { usePorRecoger, useSolicitudesResumen } from "@/hooks/useGuiasT4";
import { Aviso } from "./piezas";
import { plural } from "./pickupKeys";

export const DEVOLUCIONES = "/operaciones/guias?tab=solicitudes&ver=devoluciones";

/** FEAT-43 T4 — avisos arriba de Guías y de Pedidos: paquetes en riesgo en agencia y solicitudes de Ventas por revisar. */
export function AvisosGuias() {
  const resumen = usePorRecoger().data?.resumen;
  const solicitudes = useSolicitudesResumen().data;
  const atrasadas = useDevoluciones().data?.atrasadas;
  const partes = resumen
    ? [
        resumen.pasaronLimite > 0 && `${plural(resumen.pasaronLimite, "pedido pasó", "pedidos pasaron")} el límite en agencia`,
        resumen.pidenRetorno > 0 && `${resumen.pidenRetorno} por pedir retorno`,
        resumen.retornosDemorados > 0 && `${resumen.retornosDemorados} con retorno demorado`,
      ].filter(Boolean)
    : [];
  const porRevisar = solicitudes?.puedeResolver ? (solicitudes.porRevisar ?? 0) : 0;
  if (!partes.length && !porRevisar && !atrasadas?.total) return null;
  return (
    <div className="space-y-3">
      {!!atrasadas?.total && (
        <Aviso
          rojo
          icono="⏰"
          testId="aviso-devoluciones"
          titulo={plural(atrasadas.total, "devolución atrasada", "devoluciones atrasadas")}
          accion={<Button asChild size="sm"><Link href={DEVOLUCIONES}>Resolver ahora</Link></Button>}
        >
          Provincia: {atrasadas.provincia} · Lima: {atrasadas.lima}. Son productos de cambios que debían volver a almacén.
        </Aviso>
      )}
      {partes.length > 0 && (
        <Aviso
          rojo
          icono="⏰"
          testId="aviso-por-recoger"
          titulo={partes.join(" · ")}
          accion={<Button asChild size="sm"><Link href="/operaciones/guias?tab=por-recoger">Resolver ahora</Link></Button>}
        >
          {resumen!.couriers?.length ? `${resumen!.couriers.join(", ")}. ` : ""}Si nadie pide el retorno, el courier puede destruir el paquete.
        </Aviso>
      )}
      {porRevisar > 0 && (
        <Aviso
          icono="📍"
          testId="aviso-solicitudes"
          titulo={`${plural(porRevisar, "solicitud", "solicitudes")} de Ventas por revisar`}
          accion={<Button asChild size="sm"><Link href="/operaciones/guias?tab=solicitudes">Revisar</Link></Button>}
        >
          Destino equivocado, segundo contacto o clave errada.
        </Aviso>
      )}
    </div>
  );
}
