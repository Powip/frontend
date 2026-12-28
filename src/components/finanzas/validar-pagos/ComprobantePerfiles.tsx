"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCompanyRoles } from "@/features/users/useCompanyRoles";
import { setPaymentProofPolicyCache, usePaymentProofPolicy } from "@/hooks/usePaymentProofPolicy";
import { mensajeError } from "@/services/validarPagosService";
import { paymentProofPolicyService } from "@/services/paymentProofPolicyService";

const clave = (nombre: string) => nombre.trim().toLowerCase();

/** El administrador elige qué perfiles registran un pago SIN subir captura. Por defecto, todos la suben. */
export function ComprobantePerfiles({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const { policy, queryKey } = usePaymentProofPolicy();
  const { roles, loading, error } = useCompanyRoles();
  const [exentos, setExentos] = useState<string[]>([]);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (abierto) setExentos(policy.exemptRoles);
  }, [abierto, policy.exemptRoles]);

  // Los perfiles de la empresa, más los ya guardados que ya no aparecen en la lista (para poder quitarlos).
  const perfiles = useMemo(() => {
    const nombres = roles.map((r) => r.assignmentName).filter(Boolean);
    for (const e of policy.exemptRoles) if (!nombres.some((n) => clave(n) === clave(e))) nombres.push(e);
    return nombres;
  }, [roles, policy.exemptRoles]);

  const alternar = (nombre: string) =>
    setExentos((actual) => (actual.some((x) => clave(x) === clave(nombre)) ? actual.filter((x) => clave(x) !== clave(nombre)) : [...actual, nombre]));

  const guardar = async () => {
    setGuardando(true);
    try {
      const nuevo = await paymentProofPolicyService.save(exentos);
      setPaymentProofPolicyCache(queryKey, nuevo);
      toast.success("Listo. El cambio vale desde el próximo pago.");
      onCerrar();
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo guardar el ajuste."));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="sm:max-w-lg" data-testid="modal-comprobante-perfiles">
        <DialogHeader>
          <DialogTitle className="font-[Montserrat]">Comprobante por perfil</DialogTitle>
          <DialogDescription>
            Marca los perfiles que pueden registrar un pago sin subir la captura. Los demás siguen obligados. El Nº de operación se pide siempre.
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <p className="text-sm text-[#6B7280]">Cargando perfiles…</p>
        ) : (
          <ul className="max-h-72 divide-y overflow-auto rounded-lg border text-sm" data-testid="lista-perfiles">
            {perfiles.length === 0 && <li className="px-3 py-3 text-[#6B7280]">{error || "No se pudo leer la lista de perfiles."}</li>}
            {perfiles.map((nombre) => (
              <li key={nombre}>
                <label className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2">
                  <span>{nombre}</span>
                  <span className="flex items-center gap-2 text-xs text-[#6B7280]">
                    {exentos.some((x) => clave(x) === clave(nombre)) ? "Puede registrar sin captura" : "Debe subir captura"}
                    <input
                      type="checkbox"
                      className="size-4 accent-[#4C2FB5]"
                      checked={exentos.some((x) => clave(x) === clave(nombre))}
                      onChange={() => alternar(nombre)}
                      aria-label={`${nombre} puede registrar sin captura`}
                    />
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCerrar}>Cancelar</Button>
          <Button onClick={guardar} disabled={guardando || loading} data-testid="comprobante-guardar">{guardando ? "Guardando…" : "Guardar"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
