"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { mensajeApi, type Periodo, problemaPeriodo } from "@/lib/superadmin/integraciones";
import {
  type CambioConvenio,
  type ConvenioNuevo,
  crearConvenio,
  editarConvenio,
  eliminarLiquidacion,
  getComisionesMp,
  getCouriersIntegrados,
  getLiquidacionCourier,
  getLiquidaciones,
  guardarLiquidacion,
  liquidarLiquidacion,
  recalcularLiquidacion,
} from "@/services/superadminIntegraciones";
import { retrySuperadmin, useHabilitado } from "./useSuperadminData";

// Superadmin > Ingresos por integraciones. Cada bloque carga y falla solo, como el resto del superadmin.

const CLAVE = ["superadmin", "integraciones"] as const;
const comun = { staleTime: 60_000, refetchOnWindowFocus: false, retry: retrySuperadmin } as const;

export function useCouriersIntegrados() {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: [...CLAVE, "couriers"], queryFn: getCouriersIntegrados, enabled: habilitado, ...comun });
}

export function useLiquidacionCourier(courier: string | null, periodo: Periodo) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: [...CLAVE, "vista-previa", courier, periodo.from, periodo.to],
    queryFn: () => getLiquidacionCourier(courier as string, periodo),
    enabled: habilitado && !!courier && problemaPeriodo(periodo) === null,
    ...comun,
  });
}

export function useLiquidaciones() {
  const { habilitado } = useHabilitado();
  return useQuery({ queryKey: [...CLAVE, "liquidaciones"], queryFn: getLiquidaciones, enabled: habilitado, ...comun });
}

export function useComisionesMp(periodo: Periodo) {
  const { habilitado } = useHabilitado();
  return useQuery({
    queryKey: [...CLAVE, "mercadopago", periodo.from, periodo.to],
    queryFn: () => getComisionesMp(periodo),
    enabled: habilitado && problemaPeriodo(periodo) === null,
    ...comun,
  });
}

/** Una escritura de esta sección: avisa con un toast y vuelve a pedir todo lo de integraciones. */
function useEscritura<V, R>(fn: (variables: V) => Promise<R>, exito: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      toast.success(exito);
      void queryClient.invalidateQueries({ queryKey: CLAVE });
    },
    onError: (error) => toast.error(mensajeApi(error)),
  });
}

export function useCrearConvenio() {
  return useEscritura((body: ConvenioNuevo) => crearConvenio(body), "Convenio guardado");
}

export function useEditarConvenio() {
  return useEscritura(({ id, cambios }: { id: string; cambios: CambioConvenio }) => editarConvenio(id, cambios), "Convenio actualizado");
}

export function useGuardarLiquidacion() {
  return useEscritura(
    ({ courier, periodo }: { courier: string; periodo: Periodo }) => guardarLiquidacion(courier, periodo),
    "Pre-liquidación guardada",
  );
}

export function useRecalcularLiquidacion() {
  return useEscritura((id: string) => recalcularLiquidacion(id), "Pre-liquidación recalculada");
}

export function useLiquidar() {
  return useEscritura((id: string) => liquidarLiquidacion(id), "Marcada como liquidada");
}

export function useEliminarLiquidacion() {
  return useEscritura((id: string) => eliminarLiquidacion(id), "Pre-liquidación eliminada");
}
