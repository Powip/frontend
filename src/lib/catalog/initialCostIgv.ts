// Costo que se escribe al crear un producto, con o sin IGV. Al servidor viaja tal como se escribió (él quita el
// IGV); estas funciones son solo para mostrar en pantalla lo que se verá en Inventario.

import { roundCost } from "@/lib/purchaseCosts";
import { IGV_RATE } from "@/lib/purchaseOrders";

export function costWithoutIgv(cost: number, includesIgv: boolean, igvAffected: boolean): number {
  return includesIgv && igvAffected ? roundCost(cost / (1 + IGV_RATE)) : cost;
}
