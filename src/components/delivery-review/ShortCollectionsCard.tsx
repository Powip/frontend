"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { deliveryLinkError } from "@/services/deliveryLinksService";
import { authorizeShortCollection, type ShortCollection } from "@/services/deliveryReviewService";
import { money } from "../delivery-links/routeMoney";

/** El cliente pagó menos y el repartidor espera en la puerta: la tienda decide si entrega igual. */
export function ShortCollectionsCard({ items }: { items: ShortCollection[] }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState<string | null>(null);
  const authorize = useMutation({
    mutationFn: (item: ShortCollection) =>
      authorizeShortCollection(item.linkId, item.orderId, item.missing),
    onSuccess: (_result, item) =>
      toast.success(`${item.orderNumber}: el repartidor ya puede entregar.`),
    onError: (error) => toast.error(deliveryLinkError(error, "No se pudo autorizar la entrega.")),
    onSettled: () => {
      setConfirming(null);
      void queryClient.invalidateQueries({ queryKey: ["delivery-reviews"] });
    },
  });
  return (
    <section
      className="divide-y divide-amber-200 rounded-xl border border-amber-300 bg-amber-50 text-sm text-amber-900 dark:divide-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
      data-testid="short-collections"
    >
      {items.map((item) => {
        const key = `${item.linkId}-${item.orderId}`;
        return (
          <div key={key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div>
              <p className="font-semibold">
                {item.orderNumber}
                {item.clientName && ` · ${item.clientName}`}: faltan {money(item.missing)}
              </p>
              <p className="text-xs">
                {item.driverName} · {item.courierName} cobró {money(item.collected)} de{" "}
                {money(item.toCollect)} y pide autorización para entregar. Lo que falta sigue como
                saldo del pedido.
              </p>
            </div>
            {confirming === key ? (
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={authorize.isPending}
                  onClick={() => authorize.mutate(item)}
                >
                  {authorize.isPending && <Loader2 className="animate-spin" />}
                  Sí, entregar con {money(item.missing)} menos
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={authorize.isPending}
                  onClick={() => setConfirming(null)}
                >
                  Cancelar
                </Button>
              </div>
            ) : (
              <Button
                size="sm"
                variant="outline"
                disabled={authorize.isPending}
                onClick={() => setConfirming(key)}
                aria-label={`Autorizar entrega de ${item.orderNumber}`}
              >
                Autorizar entrega
              </Button>
            )}
          </div>
        );
      })}
    </section>
  );
}
