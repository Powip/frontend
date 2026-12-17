"use client";

import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatLimaDate } from "@/lib/flowMigration";
import { fetchCrmPurchase } from "@/services/crmBillingService";
import { type CrmAccess, getCrmAccess } from "@/services/crmPlanService";
import type { CrmPurchase } from "@/types/crmBilling";

const POLL_MS = 3_000;
/** Pasado este tiempo sin confirmación se ofrece volver a verificar (Flow a veces tarda unos minutos). */
const WAIT_BEFORE_HINT_MS = 60_000;
const PLAN_PATH = "/configuracion/plan";
const CRM_PATH = "/comercial/ventas-chat/bandeja";

const planName = (code: string) => (code === "crm_pau" ? "CRM chat + Pau" : "CRM chat");

/**
 * A donde vuelve el usuario después de pagar el CRM en Flow (?purchase=<id>). El pago lo confirma el webhook de Flow,
 * así que aquí se consulta la compra hasta que pase a PAID o FAILED y, ya pagada, hasta que ms-crm deje entrar.
 */
export default function CrmPagoClient() {
  const router = useRouter();
  const [purchaseId, setPurchaseId] = useState<string | null | undefined>(undefined);
  const [purchase, setPurchase] = useState<CrmPurchase | null>(null);
  const [access, setAccess] = useState<CrmAccess | null>(null);
  const [error, setError] = useState(false);
  const [waitedLong, setWaitedLong] = useState(false);
  const stopped = useRef(false);

  useEffect(() => {
    setPurchaseId(new URLSearchParams(window.location.search).get("purchase"));
    const timer = setTimeout(() => setWaitedLong(true), WAIT_BEFORE_HINT_MS);
    return () => clearTimeout(timer);
  }, []);

  const check = useCallback(async () => {
    if (!purchaseId) return;
    try {
      const current = await fetchCrmPurchase(purchaseId);
      setError(false);
      setPurchase(current);
      if (current.status === "PAID") {
        setAccess(await getCrmAccess().catch(() => null));
      }
    } catch {
      setError(true);
    }
  }, [purchaseId]);

  useEffect(() => {
    if (!purchaseId) return;
    stopped.current = false;
    void check();
    const timer = setInterval(() => {
      if (!stopped.current) void check();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [purchaseId, check]);

  const paid = purchase?.status === "PAID";
  const failed = purchase?.status === "FAILED";
  const canEnter = paid && access?.allowed === true;
  // Se deja de consultar cuando ya no hay nada que esperar.
  stopped.current = failed || canEnter || (paid && access != null && access.reason !== "not_paid");

  if (purchaseId === undefined) return null;

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg items-center p-6">
      <Card className="w-full" data-testid="crm-pago">
        <CardHeader>
          <CardTitle className="text-xl">Pago del CRM</CardTitle>
        </CardHeader>

        <CardContent className="space-y-4 text-sm">
          {purchaseId === null && (
            <>
              <p>No encontramos el pago que quieres revisar.</p>
              <Button onClick={() => router.replace(PLAN_PATH)}>Volver a Plan y facturación</Button>
            </>
          )}

          {purchaseId !== null && error && !purchase && (
            <>
              <p className="flex items-center gap-2 text-red-600 dark:text-red-400">
                <XCircle className="h-5 w-5" /> No pudimos consultar el estado del pago.
              </p>
              <div className="flex gap-2">
                <Button onClick={() => void check()}>Volver a verificar</Button>
                <Button variant="ghost" onClick={() => router.replace(PLAN_PATH)}>
                  Volver a Plan y facturación
                </Button>
              </div>
            </>
          )}

          {purchaseId !== null && !purchase && !error && (
            <p className="flex items-center gap-2">
              <Loader2 className="h-5 w-5 animate-spin text-primary" /> Revisando tu pago...
            </p>
          )}

          {purchase?.status === "PENDING" && (
            <>
              <p className="flex items-center gap-2">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                Estamos confirmando tu pago con Flow. No cierres esta página.
              </p>
              {waitedLong && (
                <div className="space-y-2">
                  <p className="text-muted-foreground">Todavía no vemos la confirmación. A veces tarda unos minutos.</p>
                  <div className="flex gap-2">
                    <Button onClick={() => void check()}>Volver a verificar</Button>
                    <Button variant="ghost" onClick={() => router.replace(PLAN_PATH)}>
                      Volver a Plan y facturación
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}

          {paid && purchase && (
            <>
              <p className="flex items-center gap-2 text-green-700 dark:text-green-400">
                <CheckCircle2 className="h-5 w-5" />
                Pago confirmado: {planName(purchase.code)}
                {purchase.activeUntil ? ` hasta el ${formatLimaDate(purchase.activeUntil.slice(0, 10))}` : ""}.
              </p>
              {canEnter ? (
                <Button onClick={() => router.replace(CRM_PATH)}>Entrar al CRM</Button>
              ) : access && access.reason !== "not_paid" ? (
                <>
                  <p className="text-muted-foreground">
                    Tu empresa ya tiene el CRM. Para entrar, pídele a quien administra tu cuenta que te dé acceso.
                  </p>
                  <Button variant="outline" onClick={() => router.replace(PLAN_PATH)}>
                    Volver a Plan y facturación
                  </Button>
                </>
              ) : (
                <p className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Activando tu acceso al CRM...
                </p>
              )}
            </>
          )}

          {failed && (
            <>
              <p className="flex items-center gap-2 text-red-600 dark:text-red-400">
                <XCircle className="h-5 w-5" />
                El pago no se completó, así que no se activó el CRM. No se te cobró.
              </p>
              <Button onClick={() => router.replace(PLAN_PATH)}>Volver a Plan y facturación</Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
