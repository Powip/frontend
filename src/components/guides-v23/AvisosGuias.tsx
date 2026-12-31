"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useDevoluciones } from "@/hooks/useCambios";
import { usePorRecoger, useSolicitudesResumen } from "@/hooks/useGuiasT4";
import { useRetornosResumen } from "@/hooks/useRetornos";
import { useState } from "react";
import { agenciaParaCliente } from "./agenciaParaCliente";
import { CambioDialog } from "./CambioDialog";
import { DEVOLUCIONES, enTuAgencia, listaRecoge, llegaron } from "./cambios";
import { Aviso } from "./piezas";
import { usePermisosCambio } from "./useAccionCambio";
import { plural } from "./pickupKeys";

/** FEAT-43 T4 — avisos arriba de Guías y de Pedidos: paquetes en riesgo en agencia y solicitudes de Ventas por revisar. */
export function AvisosGuias() {
  const resumen = usePorRecoger().data?.resumen;
  const retornos = useRetornosResumen().data;
  const solicitudes = useSolicitudesResumen().data;
  const devoluciones = useDevoluciones().data;
  const atrasadas = devoluciones?.atrasadas;
  const llegadas = enTuAgencia(devoluciones?.items);
  const { recibir } = usePermisosCambio();
  const [abierta, setAbierta] = useState<{ orderId: string; cambioId: string } | null>(null);
  const partes = [
    resumen && resumen.pasaronLimite > 0 && `${plural(resumen.pasaronLimite, "pedido pasó", "pedidos pasaron")} el límite en agencia`,
    resumen && resumen.pidenRetorno > 0 && `${resumen.pidenRetorno} por pedir retorno`,
    !!retornos?.demorados && `${retornos.demorados} con retorno demorado`,
  ].filter(Boolean);
  const sinResolver = retornos?.sinResolver ?? 0;
  const porRevisar = solicitudes?.puedeResolver ? (solicitudes.porRevisar ?? 0) : 0;
  if (!partes.length && !sinResolver && !porRevisar && !atrasadas?.total && !llegadas.length && !abierta) return null;
  return (
    <div className="space-y-3">
      {llegadas.length > 0 && (
        <Aviso
          icono="📦"
          testId="aviso-llegaron"
          titulo={llegaron(llegadas.length)}
          accion={llegadas.length === 1 && recibir
            ? <Button size="sm" onClick={() => setAbierta({ orderId: llegadas[0].orderId, cambioId: llegadas[0].id })}>Recoger y recibir</Button>
            : <Button asChild size="sm"><Link href={DEVOLUCIONES}>Ver devoluciones</Link></Button>}
        >
          {llegadas.length === 1
            ? `${[agenciaParaCliente(llegadas[0].devolucion?.agencia), llegadas[0].cliente, listaRecoge(llegadas[0]), llegadas[0].devolucion?.guia && `Guía ${llegadas[0].devolucion.guia}`].filter(Boolean).join(" · ")}. Recógela para despachar el cambio.`
            : "Recógelas y revísalas para despachar sus cambios."}
        </Aviso>
      )}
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
          {resumen?.couriers?.length ? `${resumen.couriers.join(", ")}. ` : ""}Si nadie pide el retorno, el courier puede destruir el paquete.
        </Aviso>
      )}
      {sinResolver > 0 && (
        <Aviso
          icono="📦"
          testId="aviso-por-resolver"
          titulo={plural(sinResolver, "paquete de vuelta por resolver", "paquetes de vuelta por resolver")}
          accion={<Button asChild size="sm"><Link href="/operaciones/guias?tab=por-recoger&vista=resolver">Resolver ahora</Link></Button>}
        >
          Ya están en tu almacén y falta decidir si se envían otra vez o se anulan.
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
      {abierta && <CambioDialog {...abierta} paso="recibir" onClose={() => setAbierta(null)} />}
    </div>
  );
}
