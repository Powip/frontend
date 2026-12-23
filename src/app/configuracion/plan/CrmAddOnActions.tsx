"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { goToExternalPage } from "@/lib/browserNavigation";
import { formatLimaDate } from "@/lib/flowMigration";
import { buyCrm, cancelCrm, changeCrm, crmBillingErrorMessage } from "@/services/crmBillingService";
import type { CrmBilling, CrmPlanCode } from "@/types/crmBilling";

const money = (amount: number | null | undefined) => (amount == null ? "-" : `S/ ${amount.toFixed(2)}`);
const day = (iso: string | null | undefined) => (iso ? formatLimaDate(iso.slice(0, 10)) : "-");

type Dlg = "none" | "buy" | "change" | "cancel";

/**
 * Lo que se hace con «CRM chat» y «CRM chat + Pau» en Plan y facturación: comprar, cambiar de uno a otro y darse de
 * baja. Se paga el primer mes en Flow y el acceso nace cuando Flow confirma el pago; después se renueva cada mes.
 * Nunca se tienen los dos planes a la vez: pasar de uno a otro es «Cambiar a…».
 */
export function CrmAddOnActions({
  code,
  crm,
  isOwner,
  onChanged,
}: {
  code: CrmPlanCode;
  crm: CrmBilling | null;
  isOwner: boolean;
  onChanged: () => void;
}) {
  const [dialog, setDialog] = useState<Dlg>("none");
  const [busy, setBusy] = useState(false);

  const option = crm?.options.find((o) => o.code === code);
  if (!crm || !option?.onSale) {
    if (crm?.blockedReason === "EXEMPT") return <Chip text="Incluido en tu cuenta" ok />;
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
        <Lock className="h-3 w-3" aria-hidden />
        Próximamente
      </span>
    );
  }
  if (crm.blockedReason === "EXEMPT") return <Chip text="Incluido en tu cuenta" ok />;

  const renewal = crm.renewal;
  const holdsThis = crm.access?.code === code;
  const renewsThis = renewal?.code === code;
  const renewsOther = renewal != null && renewal.code !== code;
  const nextPlanName = crm.options.find((o) => o.code === renewal?.code)?.name;

  const goToFlow = async (op: () => ReturnType<typeof buyCrm>, doneText: string) => {
    setBusy(true);
    try {
      const purchase = await op();
      if (purchase.redirectUrl) {
        goToExternalPage(purchase.redirectUrl);
        return;
      }
      setDialog("none");
      toast.success(doneText);
      onChanged();
    } catch (err) {
      toast.error(crmBillingErrorMessage(err));
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!renewal) return;
    setBusy(true);
    try {
      await cancelCrm(renewal.purchaseId);
      setDialog("none");
      toast.success("Listo: el CRM ya no se renueva");
      onChanged();
    } catch (err) {
      toast.error(crmBillingErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const upgrade = crm.upgradeAmount ?? 0;
  const goingUp = code === "crm_pau" && renewal?.code === "crm";

  return (
    <>
      {holdsThis && (
        <Chip
          ok
          text={
            renewsThis
              ? `Activo · se renueva el ${day(renewal?.nextChargeDate)}`
              : renewsOther
                ? `Incluido hasta el ${day(crm.access?.until)}`
                : `Activo hasta el ${day(crm.access?.until)} · no se renueva`
          }
        />
      )}

      {renewsThis && (
        <Button variant="outline" size="sm" disabled={busy} onClick={() => setDialog("cancel")}>
          Dar de baja
        </Button>
      )}
      {renewsOther && (
        <Button size="sm" disabled={busy} onClick={() => setDialog("change")}>
          Cambiar a este plan
        </Button>
      )}
      {!renewal && !crm.canBuy && <BlockedNote reason={crm.blockedReason} isOwner={isOwner} />}
      {!renewal && crm.canBuy && (
        <Button size="sm" disabled={busy} onClick={() => setDialog("buy")}>
          {holdsThis ? "Renovar" : "Comprar"}
        </Button>
      )}

      <Dialog open={dialog === "buy"} onOpenChange={(open) => !open && setDialog("none")}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Comprar {option.name}</DialogTitle>
            <DialogDescription>
              Hoy pagas <strong>{money(option.monthlyAmount)}</strong> (el primer mes) con Flow. Después Flow cobra{" "}
              {money(option.monthlyAmount)} cada mes a tu tarjeta registrada, empezando un mes después de pagar.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-1 text-sm text-foreground/80">
            <li>Entras al CRM cuando Flow confirma el pago.</li>
            {holdsThis && (
              <li>
                Tu mes nuevo empieza cuando termina el que ya pagaste ({day(crm.access?.until)}): no se cobran dos
                veces los mismos días.
              </li>
            )}
            <li>Puedes darte de baja cuando quieras: sigues hasta el último día pagado.</li>
          </ul>
          <Button
            className="bg-teal-600 hover:bg-teal-700"
            disabled={busy}
            onClick={() => void goToFlow(() => buyCrm(code), "Compra registrada")}
          >
            Pagar {money(option.monthlyAmount)} con Flow
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "change"} onOpenChange={(open) => !open && setDialog("none")}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cambiar a {option.name}</DialogTitle>
            <DialogDescription>
              {goingUp && upgrade > 0 ? (
                <>
                  Hoy pagas <strong>{money(upgrade)}</strong>: la diferencia por los días que faltan hasta tu próximo
                  cobro del {day(renewal?.nextChargeDate)}. Desde ese día pagas {money(option.monthlyAmount)} al mes.
                </>
              ) : goingUp ? (
                <>
                  Hoy no se cobra nada. Desde el {day(renewal?.nextChargeDate)} pagas {money(option.monthlyAmount)} al
                  mes.
                </>
              ) : (
                <>
                  Hoy no se cobra ni se devuelve nada. Sigues con {nextPlanName} hasta el {day(renewal?.nextChargeDate)}
                  ; desde ese día pagas {money(option.monthlyAmount)} al mes.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <Button
            className="bg-teal-600 hover:bg-teal-700"
            disabled={busy}
            onClick={() => void goToFlow(() => changeCrm(code), `Cambiado a ${option.name}`)}
          >
            {goingUp && upgrade > 0 ? `Pagar ${money(upgrade)} con Flow` : "Confirmar cambio"}
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "cancel"} onOpenChange={(open) => !open && setDialog("none")}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Dar de baja {option.name}</DialogTitle>
            <DialogDescription>
              No se te cobra más. Sigues usando el CRM hasta el {day(crm.access?.until)}, el último día que ya pagaste.
              No se devuelve dinero.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setDialog("none")}>
              Mantenerlo
            </Button>
            <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => void cancel()}>
              Dar de baja
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Chip({ text, ok }: { text: string; ok?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
        ok ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400" : "bg-muted text-muted-foreground"
      }`}
    >
      {ok && <Check className="h-3 w-3" aria-hidden />}
      {text}
    </span>
  );
}

function BlockedNote({ reason, isOwner }: { reason: CrmBilling["blockedReason"]; isOwner: boolean }) {
  if (reason === "NO_FLOW_PLAN") {
    return (
      <p className="text-xs text-muted-foreground" data-testid="crm-blocked-no-flow">
        Para contratar el CRM tu cuenta necesita cobro automático con Flow.{" "}
        {isOwner ? (
          <Link href="/pasate-a-flow" className="font-medium text-teal-700 underline dark:text-teal-300">
            Pasarme a Flow
          </Link>
        ) : (
          "Lo tiene que hacer el dueño de la cuenta."
        )}
      </p>
    );
  }
  if (reason === "NOT_MANAGER") {
    return (
      <p className="text-xs text-muted-foreground" data-testid="crm-blocked-not-manager">
        Solo el dueño o un administrador de la cuenta puede contratar el CRM.
      </p>
    );
  }
  return null;
}
