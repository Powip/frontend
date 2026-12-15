"use client";

import { useQuery } from "@tanstack/react-query";
import { Lock, Truck } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { API } from "@/lib/api";
import axiosAuth from "@/lib/axiosAuth";
import {
  COURIER_ADDON_CUTS,
  COURIER_ADDON_NAME,
  COURIER_ADDON_PAY_ROUTE,
  COURIER_ADDON_PRICE,
  type CourierAccess,
  daysLeft,
  formatCutoff,
  markReminderSeen,
  needsPaymentReminder,
  reminderSeenToday,
} from "@/lib/courierAccess";

/** Estado del candado de couriers de la empresa en sesión. Si falla la consulta no hay dato y nada se bloquea. */
export function useCourierAccess() {
  const { auth } = useAuth();
  const companyId = auth?.company?.id ?? auth?.user?.companyId;
  return useQuery({
    queryKey: ["courier-access", companyId],
    queryFn: async ({ signal }) =>
      (await axiosAuth.get<CourierAccess>(`${API.integrations}/courier-access`, { signal })).data,
    enabled: Boolean(companyId && auth?.accessToken),
    retry: false,
    staleTime: 60_000,
  });
}

function daysText(days: number): string {
  if (days <= 0) return "hoy es el último día";
  return days === 1 ? "queda 1 día" : `quedan ${days} días`;
}

/** Aviso en pantalla: plazo de aviso (ámbar) o bloqueado (rojo). Nada si pagó, está exenta o no se pudo verificar. */
export function CourierAddonNotice({ className = "" }: { className?: string }) {
  const { data: access } = useCourierAccess();
  if (access?.state === "grace" && access.graceUntil) {
    return (
      <div
        role="status"
        data-testid="courier-addon-notice"
        className={`${className} flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between`}
      >
        <p>
          <b>
            Activa «{COURIER_ADDON_NAME}» antes del {formatCutoff(access.graceUntil)}
          </b>{" "}
          ({daysText(daysLeft(access.graceUntil))}). Después no podrás {COURIER_ADDON_CUTS}. Cuesta{" "}
          {COURIER_ADDON_PRICE} al mes.
        </p>
        <Button asChild size="sm" className="shrink-0">
          <Link href={COURIER_ADDON_PAY_ROUTE}>Activar complemento</Link>
        </Button>
      </div>
    );
  }
  if (access?.state === "locked") {
    return (
      <div
        role="alert"
        data-testid="courier-addon-notice"
        className={`${className} flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 sm:flex-row sm:items-center sm:justify-between`}
      >
        <p className="flex items-start gap-2">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <b>Couriers bloqueados.</b> Activa «{COURIER_ADDON_NAME}» ({COURIER_ADDON_PRICE} al mes)
            en Plan y facturación para volver a {COURIER_ADDON_CUTS}.
          </span>
        </p>
        <Button asChild size="sm" className="shrink-0">
          <Link href={COURIER_ADDON_PAY_ROUTE}>Activar complemento</Link>
        </Button>
      </div>
    );
  }
  return null;
}

/** Página de un courier: aviso arriba y, si está bloqueado, sus botones y campos deshabilitados. */
export function CourierAddonGate({ children }: { children: React.ReactNode }) {
  const { data: access } = useCourierAccess();
  const locked = access?.state === "locked";
  return (
    <>
      <CourierAddonNotice className="mx-4 mt-6 sm:mx-8" />
      {locked ? (
        <fieldset
          disabled
          aria-disabled="true"
          data-testid="courier-addon-locked"
          className="min-w-0 opacity-60"
        >
          {children}
        </fieldset>
      ) : (
        children
      )}
    </>
  );
}

/** ¿El candado bloquea hoy a la empresa? Para marcar las tarjetas de couriers. */
export function useCourierLocked(): boolean {
  return useCourierAccess().data?.state === "locked";
}

/**
 * Recordatorio de pago diario: ventana al entrar a Powip, una vez por día (Lima), mientras la empresa use couriers sin
 * el complemento. Se cierra con «Entendido» y vuelve al día siguiente. Pasada la fecha de corte dice que ya se cortó.
 */
export function CourierAddonReminder() {
  const { auth } = useAuth();
  const companyId = auth?.company?.id ?? auth?.user?.companyId;
  const { data: access } = useCourierAccess();
  const [open, setOpen] = useState(false);
  const remind = needsPaymentReminder(access) ? access : null;

  useEffect(() => {
    if (remind && companyId && !reminderSeenToday(companyId)) setOpen(true);
  }, [remind, companyId]);

  if (!remind || !companyId) return null;
  const cut = remind.state === "locked" || daysLeft(remind.graceUntil) < 0;
  const close = () => {
    markReminderSeen(companyId);
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <DialogContent data-testid="courier-addon-reminder">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {cut ? (
              <Lock className="h-5 w-5 text-red-600" aria-hidden="true" />
            ) : (
              <Truck className="h-5 w-5 text-primary" aria-hidden="true" />
            )}
            {cut
              ? "Tus couriers ya están cortados"
              : `Activa «${COURIER_ADDON_NAME}» antes del ${formatCutoff(remind.graceUntil)}`}
          </DialogTitle>
          <DialogDescription>
            {cut
              ? `La fecha de corte fue el ${formatCutoff(remind.graceUntil)}. Ya no puedes ${COURIER_ADDON_CUTS}.`
              : `Fecha de corte: ${formatCutoff(remind.graceUntil)} (${daysText(daysLeft(remind.graceUntil))}). Después no podrás ${COURIER_ADDON_CUTS}.`}
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm">
          El complemento cuesta <b>{COURIER_ADDON_PRICE} al mes</b> y se activa en Plan y
          facturación.
          {cut ? " Al activarlo vuelves a usarlos al momento." : ""}
        </p>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={close}>
            Entendido
          </Button>
          <Button asChild onClick={close}>
            <Link href={COURIER_ADDON_PAY_ROUTE}>Pagar {COURIER_ADDON_PRICE}</Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
