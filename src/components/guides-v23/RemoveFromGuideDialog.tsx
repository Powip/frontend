"use client";

import { useRef, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { API } from "@/lib/api";
import axiosAuth from "@/lib/axiosAuth";

export interface RemovableOrder {
  id: string;
  orderNumber: string;
  externalTrackingNumber?: string | null;
  customer: { fullName: string; district?: string | null };
}

interface RemoveFromGuideDialogProps {
  guide: { id: string; guideNumber: string; totalOrders: number };
  /** Pedidos a quitar; vacío = cerrado. */
  orders: readonly RemovableOrder[];
  onClose: () => void;
  /** Siempre que el servidor respondió: con un rechazo parcial, los demás pedidos sí salieron. */
  onSettled: (removed: number) => void;
}

/** Confirmación única para quitar uno o varios pedidos de la guía («Quitar de la guía» y el basurero de la fila). */
export function RemoveFromGuideDialog({ guide, orders, onClose, onSettled }: RemoveFromGuideDialogProps) {
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const count = orders.length;
  const what = `${count} ${count === 1 ? "pedido" : "pedidos"}`;

  const confirm = async () => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      await axiosAuth.patch(`${API.courier}/shipping-guides/${guide.id}/orders/remove`, { orderIds: orders.map((order) => order.id) });
      toast.success(`${what} ${count === 1 ? "volvió" : "volvieron"} a Preparados`);
      onSettled(count);
    } catch (error) {
      const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(message || "No se pudo quitar de la guía. Revisa la lista antes de volver a intentar.");
      onSettled(0);
    } finally {
      busy.current = false;
      setSaving(false);
      onClose();
    }
  };

  return (
    <AlertDialog open={count > 0} onOpenChange={(open) => !open && !saving && onClose()}>
      <AlertDialogContent className="sm:max-w-[620px]">
        <AlertDialogHeader>
          <AlertDialogTitle>Quitar {what} de la guía</AlertDialogTitle>
          <AlertDialogDescription>
            {count === 1 ? "Sale" : "Salen"} de {guide.guideNumber} y {count === 1 ? "vuelve" : "vuelven"} a <strong>Preparados</strong> para
            {count === 1 ? " asignarlo" : " asignarlos"} a otra guía, hoy u otro día.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="max-h-[40vh] divide-y overflow-y-auto rounded-[10px] border">
          {orders.map((order) => (
            <li key={order.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="font-medium">{order.orderNumber}</span>
                <br />
                <span className="text-[13px] text-muted-foreground">
                  {[order.customer.fullName, order.customer.district].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="shrink-0 text-[13px] text-muted-foreground">
                {order.externalTrackingNumber ? `Guía Shalom ${order.externalTrackingNumber}` : "Sin guía Shalom"}
              </span>
            </li>
          ))}
        </ul>
        <ul className="list-disc space-y-1 pl-5 text-[13px]">
          <li>Conservan su stock reservado, su cliente, su saldo y sus pagos.</li>
          <li>
            {guide.totalOrders > count
              ? "Se recalculan los pedidos, la cobranza y los costos de esta guía."
              : "La guía queda sin pedidos y se anula."}
          </li>
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={saving}>Cancelar</AlertDialogCancel>
          <Button type="button" onClick={() => void confirm()} disabled={saving}>
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
            Quitar ({count})
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
