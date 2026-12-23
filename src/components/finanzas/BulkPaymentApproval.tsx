"use client";

import { useRef, useState } from "react";
import axios from "axios";
import { CheckCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";
import axiosAuth from "@/lib/axiosAuth";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatSalesMoney } from "@/utils/salesMoney";

/** Permiso «Aprobar pagos en bloque»: por defecto solo el administrador; él puede delegarlo en Usuarios y roles. */
export const BULK_APPROVAL_PERMISSION = "APPROVE_PAYMENTS_BULK";
/** Mismo tope que el servidor por solicitud. */
export const BULK_APPROVAL_MAX_PAYMENTS = 200;

/** Lo mínimo de una fila de «Pagos por validar» que necesita la aprobación en bloque. */
export interface BulkApprovalRow {
  id: string;
  orderNumber: string;
  clientName: string;
  currency?: string | null;
  pendingPaymentIds: string[];
  pendingPaymentsAmount: number;
  isLive: boolean;
  isCrm: boolean;
  withoutOrder?: boolean;
  commercialStage?: string | null;
}

export function canApproveInBulk(permissions: readonly string[] | null | undefined): boolean {
  const list = permissions ?? [];
  return (
    list.includes(BULK_APPROVAL_PERMISSION) &&
    (list.includes("APPROVE_PAYMENTS") || list.includes("VIEW_FINANCES"))
  );
}

/**
 * Por qué una fila no entra en la aprobación en bloque (null = sí entra). Son los pagos que tienen
 * su propio flujo de revisión; el servidor también los rechaza.
 */
export function bulkApprovalBlockReason(row: BulkApprovalRow): string | null {
  if (row.isLive) return "Se valida con el validador Yape";
  if (row.isCrm || row.withoutOrder) return "Se revisa en el CRM";
  if (row.commercialStage === "LEAD") return "Anticipo de Lead: se aprueba uno por uno";
  if (row.pendingPaymentIds.length === 0) return "Sin pagos pendientes";
  return null;
}

/** Total por moneda; nunca suma soles con dólares. */
export function bulkApprovalTotals(rows: readonly BulkApprovalRow[]): string {
  const byCurrency = new Map<string, number>();
  for (const row of rows) {
    const key = row.currency ?? "";
    byCurrency.set(key, (byCurrency.get(key) ?? 0) + Number(row.pendingPaymentsAmount || 0));
  }
  return [...byCurrency.entries()]
    .map(([currency, amount]) => formatSalesMoney(amount, currency || null))
    .join(" + ");
}

interface BulkApprovalResponse {
  approved: { paymentId: string; orderId: string | null; amount: number }[];
  failed: { paymentId: string; reason: string }[];
}

interface FailedRow {
  paymentId: string;
  orderNumber: string;
  reason: string;
}

interface BulkApproveDialogProps {
  open: boolean;
  rows: BulkApprovalRow[];
  onClose: () => void;
  /** Se llama con la respuesta del servidor (haya o no fallas) para recargar la cola. */
  onApproved: () => void;
}

export function BulkApproveDialog({ open, rows, onClose, onApproved }: BulkApproveDialogProps) {
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<FailedRow[] | null>(null);
  // Candado síncrono: un doble clic no manda dos solicitudes aunque el estado aún no se haya pintado.
  const lock = useRef(false);

  const paymentIds = rows.flatMap((row) => row.pendingPaymentIds);
  const tooMany = paymentIds.length > BULK_APPROVAL_MAX_PAYMENTS;

  const close = () => {
    if (lock.current) return;
    setFailed(null);
    onClose();
  };

  const submit = async () => {
    if (lock.current || paymentIds.length === 0 || tooMany) return;
    lock.current = true;
    setSending(true);
    try {
      const { data } = await axiosAuth.post<BulkApprovalResponse>(
        `${process.env.NEXT_PUBLIC_API_VENTAS}/payments/payments/approve-bulk`,
        { paymentIds },
      );
      const orderOf = new Map(rows.flatMap((row) => row.pendingPaymentIds.map((id) => [id, row.orderNumber] as const)));
      const approvedCount = data.approved.length;
      if (approvedCount > 0)
        toast.success(approvedCount === 1 ? "1 pago aprobado" : `${approvedCount} pagos aprobados`);
      onApproved();
      if (data.failed.length > 0) {
        setFailed(
          data.failed.map((f) => ({
            paymentId: f.paymentId,
            orderNumber: orderOf.get(f.paymentId) ?? "Pedido",
            reason: f.reason,
          })),
        );
        toast.error(
          data.failed.length === 1
            ? "1 pago no se aprobó. Revisa el motivo."
            : `${data.failed.length} pagos no se aprobaron. Revisa el motivo.`,
        );
      } else {
        lock.current = false;
        setSending(false);
        setFailed(null);
        onClose();
        return;
      }
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      toast.error(
        status === 403
          ? "No tienes el permiso «Aprobar pagos en bloque». Pídeselo al administrador."
          : "No se pudieron aprobar los pagos. No se aprobó ninguno; inténtalo otra vez.",
      );
    }
    lock.current = false;
    setSending(false);
  };

  const orderCount = rows.length;
  const paymentLabel = paymentIds.length === 1 ? "1 pago" : `${paymentIds.length} pagos`;
  const orderLabel = orderCount === 1 ? "1 pedido" : `${orderCount} pedidos`;

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!value) close(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {failed ? (
          <>
            <DialogHeader>
              <DialogTitle>Algunos pagos no se aprobaron</DialogTitle>
              <DialogDescription>
                Los demás sí quedaron aprobados. Estos siguen pendientes: revísalos uno por uno.
              </DialogDescription>
            </DialogHeader>
            <ul className="max-h-64 space-y-2 overflow-y-auto text-sm" aria-label="Pagos que no se aprobaron">
              {failed.map((f) => (
                <li key={f.paymentId} className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-900">
                  <span className="font-semibold">{f.orderNumber}</span> · {f.reason}
                </li>
              ))}
            </ul>
            <DialogFooter>
              <Button onClick={close}>Entendido</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Aprobar {paymentLabel}</DialogTitle>
              <DialogDescription>
                Vas a aprobar {paymentLabel} de {orderLabel} por un total de{" "}
                <span className="font-semibold text-foreground">{bulkApprovalTotals(rows)}</span>.
              </DialogDescription>
            </DialogHeader>
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              Confirma que cada ingreso ya está en la cuenta del negocio. La aprobación queda registrada a tu nombre y no se deshace desde aquí.
            </p>
            <ul className="max-h-48 space-y-1 overflow-y-auto text-sm" aria-label="Pedidos a aprobar">
              {rows.map((row) => (
                <li key={row.id} className="flex justify-between gap-3 border-b py-1 last:border-b-0">
                  <span className="min-w-0 truncate">
                    <span className="font-medium">{row.orderNumber}</span> · {row.clientName}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {formatSalesMoney(row.pendingPaymentsAmount, row.currency)}
                  </span>
                </li>
              ))}
            </ul>
            {tooMany && (
              <p role="alert" className="text-sm text-destructive">
                Puedes aprobar hasta {BULK_APPROVAL_MAX_PAYMENTS} pagos a la vez. Quita algunos de la selección.
              </p>
            )}
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={close} disabled={sending}>
                Cancelar
              </Button>
              <Button onClick={submit} disabled={sending || tooMany || paymentIds.length === 0}>
                {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCheck className="mr-2 h-4 w-4" />}
                {sending ? "Aprobando…" : `Aprobar ${paymentLabel}`}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
