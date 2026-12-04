"use client";

import { Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDinsidesGuideShipments } from "./DinsidesOrderShipmentCell";
import { registrableOrderIds } from "./dinsidesGuide";

interface Props {
  /** Todas las ventas de la guía (para leer sus envíos de Dinsides en una sola consulta). */
  guideOrderIds: string[];
  /** Ventas que abriría el botón: las seleccionadas o, si no hay selección, todas. */
  orderIds: string[];
  hasSelection: boolean;
  onOpen: () => void;
}

/**
 * Botón de la guía para Dinsides. Solo cuenta las ventas que aún se pueden registrar (sin envío o con el envío
 * anulado). Si no queda ninguna, no invita a registrar: solo deja ver los envíos.
 */
export function DinsidesGuideButton({ guideOrderIds, orderIds, hasSelection, onOpen }: Props) {
  const { data } = useDinsidesGuideShipments(guideOrderIds);
  const registrable = registrableOrderIds(orderIds, data);

  if (registrable !== null && registrable.length === 0) {
    return (
      <Button variant="outline" onClick={onOpen} data-testid="dins-guide-open">
        <Truck className="h-4 w-4 mr-2" />
        {hasSelection ? "Ver seleccionados en Dinsides" : "Ver envíos en Dinsides"}
      </Button>
    );
  }

  const count = registrable === null ? "" : ` (${registrable.length})`;
  return (
    <Button
      onClick={onOpen}
      data-testid="dins-guide-open"
      className={
        hasSelection
          ? "bg-blue-600 hover:bg-blue-700 text-white"
          : "bg-orange-500 hover:bg-orange-600 text-white"
      }
    >
      <Truck className="h-4 w-4 mr-2" />
      {hasSelection ? `Enviar a Dinsides${count}` : `Registrar en Dinsides${count}`}
    </Button>
  );
}
