"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { pullDinsidesShipments } from "@/services/dinsidesService";
import { dinsidesGuideShipmentsKey, pullSummary } from "./dinsidesGuide";

interface Props {
  /** Todas las ventas de la guía (para refrescar la lista de envíos de la guía). */
  guideOrderIds: string[];
  /** Ventas que se traen: las seleccionadas o, si no hay selección, todas. */
  orderIds: string[];
  /** Otras ventas de la guía con el mismo celular que alguna de `orderIds` (ver `samePhoneOrderIds`). */
  contextOrderIds?: string[];
  hasSelection: boolean;
  /** Cuando termina: recargar la guía y sus ventas (estado, código y costo escritos en la venta). */
  onDone: () => void;
}

/**
 * «Traer de Dinsides»: busca en Dinsides el envío de cada venta por su número de venta (también los hechos en el portal
 * de Dinsides), lo enlaza y trae estado y costo. No crea nada en Dinsides.
 */
export function DinsidesPullButton({
  guideOrderIds,
  orderIds,
  contextOrderIds = [],
  hasSelection,
  onDone,
}: Props) {
  const queryClient = useQueryClient();
  const pull = useMutation({
    mutationFn: () => pullDinsidesShipments(orderIds, contextOrderIds),
    onSuccess: async (items) => {
      const summary = pullSummary(items);
      if (summary.tone === "success") toast.success(summary.text);
      else if (summary.tone === "warning") toast.warning(summary.text);
      else toast.info(summary.text);
      await queryClient.invalidateQueries({ queryKey: dinsidesGuideShipmentsKey(guideOrderIds) });
      onDone();
    },
    onError: () => toast.error("No se pudo traer los envíos de Dinsides. Intenta de nuevo."),
  });
  return (
    <Button
      variant="outline"
      onClick={() => pull.mutate()}
      disabled={pull.isPending || orderIds.length === 0}
      data-testid="dins-guide-pull"
      title="Busca en Dinsides el envío de cada venta por su número y trae su estado y costo"
    >
      {pull.isPending ? (
        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
      ) : (
        <Download className="h-4 w-4 mr-2" />
      )}
      {hasSelection ? "Traer seleccionados de Dinsides" : "Traer de Dinsides"}
    </Button>
  );
}
