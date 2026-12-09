"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AltaDialog, type DestinoFicha } from "@/app/superadmin/_components/acciones/AltaDialog";
import { actualizarLeadTrasAlta, type LeadCrm, prefillDeLead } from "@/lib/superadmin/leadAlta";

// FEAT-37 E2 (F8) — «Dar de alta» de un lead del CRM: abre el alta completa con lo que el lead ya sabe y, cuando el
// alta terminó, hace con el lead lo mismo que hacía el flujo viejo (onboarding, activación, lead cerrado). Si eso
// falla, el cliente ya está dado de alta: se avisa y se actualiza el lead a mano; nunca se deshace el alta.

const AVISO_LEAD = "El cliente quedó dado de alta, pero no se pudo actualizar el lead";

export function LeadAltaDialog({ lead, token, onClose }: { lead: LeadCrm; token?: string; onClose: () => void }) {
  const router = useRouter();

  const alCompletar = async ({ companyId }: DestinoFicha) => {
    let actualizado = false;
    try {
      if (!companyId) throw new Error("el alta no devolvió la empresa");
      await actualizarLeadTrasAlta({ lead, businessId: companyId, token });
      actualizado = true;
    } catch (e) {
      console.error("[LeadAlta] Error actualizando el lead:", e);
      const motivo = e instanceof Error && e.message ? e.message : "error desconocido";
      toast.warning(`${AVISO_LEAD} (${motivo}). Actualizalo a mano en el CRM.`);
    }
    if (actualizado) router.refresh();
  };

  return (
    <AltaDialog
      origen={{ tipo: "nueva" }}
      prefill={prefillDeLead(lead)}
      onClose={onClose}
      onAltaCompleta={alCompletar}
      onAbrirFicha={({ userId, companyId }) => {
        onClose();
        router.push(`/superadmin/clientes?ficha=${encodeURIComponent(companyId ?? `user:${userId}`)}`);
      }}
    />
  );
}
