"use client";

import { Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMercourierGuideShipments } from "./MercourierOrderShipmentCell";
import { registrableOrderIds } from "./mercourierGuide";

interface Props {
  /** Todas las ventas de la guía (para leer sus pedidos de MERCourier en una sola consulta). */
  guideOrderIds: string[];
  /** Ventas que abriría el botón: las seleccionadas o, si no hay selección, todas. */
  orderIds: string[];
  hasSelection: boolean;
  onOpen: () => void;
}

/**
 * Botón de la guía para MERCourier. Solo cuenta las ventas que aún se pueden registrar (sin pedido o con el pedido
 * anulado): las entregadas o con pedido vigente no cuentan, porque registrarlas sería un envío duplicado.
 * Si no queda ninguna, no invita a registrar: solo deja ver los pedidos (rótulo y seguimiento).
 */
export function MercourierGuideButton({ guideOrderIds, orderIds, hasSelection, onOpen }: Props) {
  const { data } = useMercourierGuideShipments(guideOrderIds);
  const registrable = registrableOrderIds(orderIds, data);

  if (registrable !== null && registrable.length === 0) {
    return (
      <Button variant="outline" onClick={onOpen} data-testid="merc-guide-open">
        <Truck className="h-4 w-4 mr-2" />
        {hasSelection ? "Ver seleccionados en MERCourier" : "Ver pedidos en MERCourier"}
      </Button>
    );
  }

  const count = registrable === null ? "" : ` (${registrable.length})`;
  return (
    <Button
      onClick={onOpen}
      data-testid="merc-guide-open"
      className={hasSelection ? "bg-blue-600 hover:bg-blue-700 text-white" : "bg-orange-500 hover:bg-orange-600 text-white"}
    >
      <Truck className="h-4 w-4 mr-2" />
      {hasSelection ? `Enviar a MERCourier${count}` : `Registrar en MERCourier${count}`}
    </Button>
  );
}
