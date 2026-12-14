"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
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
import {
  commercialLeadError,
  confirmCommercialLead,
  getCommercialLead,
  getCommercialLeadConfirmationCapabilities,
  getCommercialLeadContext,
} from "@/services/commercialLeadsService";
import type { ConfirmCommercialLeadInput } from "@/types/leads";
import { commercialLeadHref, notifyCommercialChange } from "@/utils/commercialOrders";
import { leadCommandId, leadIsOpen } from "./lead-ui";
import LeadPurchaseSummary from "./LeadPurchaseSummary";

type Review = {
  leadId: string;
  total: string;
  currency: string | null;
  input: ConfirmCommercialLeadInput;
};

/**
 * Confirma la compra de un Lead que ya tiene pedido, sin salir de la pantalla del
 * pedido. Usa la misma confirmación que Leads comerciales; las reglas las aplica
 * el backend.
 */
export default function LeadOrderConfirmation({
  companyId,
  leadId,
  orderId,
  disabled = false,
  onConfirmed,
}: {
  companyId: string;
  leadId?: string | null;
  orderId: string;
  disabled?: boolean;
  onConfirmed: () => void;
}) {
  const { auth } = useAuth();
  const capabilities = useQuery({
    queryKey: ["commercial-lead-confirmation-capabilities", auth?.user?.id, companyId],
    queryFn: getCommercialLeadConfirmationCapabilities,
    enabled: !!companyId,
    retry: false,
  });
  const [review, setReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(commercialLeadError(failure));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  // Lee el Lead y su pedido en el momento, para confirmar sobre datos vigentes.
  const openReview = () =>
    run(async () => {
      if (!leadId) return;
      const [lead, context] = await Promise.all([
        getCommercialLead(leadId),
        getCommercialLeadContext(leadId),
      ]);
      const order = context.order;
      if (lead.companyId !== companyId || context.leadId !== lead.id || order?.id !== orderId)
        throw new Error("Este pedido no coincide con su Lead. Revísalo en Leads comerciales.");
      if (lead.status === "CONVERTIDO") {
        toast.info("Esta compra ya estaba confirmada.");
        onConfirmed();
        return;
      }
      if (!leadIsOpen(lead))
        throw new Error("Este Lead está cerrado como perdido. Reábrelo en Leads comerciales.");
      if (context.quotationId)
        throw new Error("Esta compra se prepara desde la cotización vinculada.");
      setReview({
        leadId: lead.id,
        total: order.grandTotal,
        currency: order.currency ?? lead.currency ?? null,
        input: {
          commandId: leadCommandId(),
          version: lead.version,
          expectedOrderUpdatedAt: order.updated_at,
        },
      });
    });

  const confirm = () =>
    run(async () => {
      if (!review) return;
      const confirmation = await confirmCommercialLead(review.leadId, review.input);
      notifyCommercialChange(companyId, review.leadId);
      toast.success(
        `Compra confirmada: ${confirmation.order.orderNumber}. Ya puedes elegir el método de pago.`,
      );
      setReview(null);
      onConfirmed();
    });

  const canConfirm = !!capabilities.data?.enabled && capabilities.data.canConfirm;

  return (
    <div
      data-testid="lead-confirmation"
      className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm space-y-2"
    >
      <p className="font-medium">Este pedido todavía es un Lead</p>
      {capabilities.isPending ? (
        <p className="text-muted-foreground">Revisando tu permiso para confirmar…</p>
      ) : capabilities.isError ? (
        <>
          <p className="text-destructive">No se pudo revisar tu permiso para confirmar.</p>
          <Button type="button" variant="outline" onClick={() => void capabilities.refetch()}>
            Reintentar
          </Button>
        </>
      ) : !capabilities.data?.enabled ? (
        <p>La confirmación de compras no está habilitada para este negocio.</p>
      ) : !capabilities.data.canConfirm ? (
        <p>Necesitas el permiso Confirmar compras para confirmar esta venta.</p>
      ) : !leadId ? (
        <p>Este pedido no tiene un Lead vinculado. Revísalo en Leads comerciales.</p>
      ) : (
        <p>Cuando el cliente acepte, confirma la compra aquí mismo.</p>
      )}
      {canConfirm && leadId && (
        <Button
          type="button"
          className="w-full"
          disabled={disabled || busy}
          onClick={() => void openReview()}
        >
          {busy && !review ? "Revisando…" : "Confirmar compra"}
        </Button>
      )}
      {error && !review && (
        <p role="alert" className="text-destructive">
          {error}{" "}
          {leadId && (
            <Link className="underline" href={commercialLeadHref(leadId)}>
              Abrir el Lead
            </Link>
          )}
        </p>
      )}
      <Dialog
        open={!!review}
        onOpenChange={(open) => {
          if (!open && !lock.current) {
            setReview(null);
            setError("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmación del vendedor</DialogTitle>
            <DialogDescription>
              Se confirma el pedido tal como está guardado. Los cambios sin guardar de esta
              pantalla se pierden.
            </DialogDescription>
          </DialogHeader>
          {review && <LeadPurchaseSummary total={review.total} currency={review.currency} />}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setReview(null);
                setError("");
              }}
            >
              Volver
            </Button>
            <Button type="button" disabled={busy} onClick={() => void confirm()}>
              {busy ? "Confirmando…" : "Confirmar compra"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
