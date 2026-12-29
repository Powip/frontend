/**
 * FEAT-40 F5 — lo que una pantalla le pasa al modal «Vista previa de etiquetas» (contratos §8, actualizado 15-12).
 */
import type { LabelTipo } from "@/lib/order-labels/types";

/** Un pedido a imprimir, tal como lo tiene la pantalla. */
export interface OrderLabelRef {
  id: string;
  /** Para el mensaje de «pedidos que faltan». */
  orderNumber: string;
  /** Pista del anfitrión: se usa solo si el pedido llega sin courier (p. ej. una guía sin aprobar). */
  courierId?: string | null;
  courier?: string | null;
}

/** Cómo la pantalla cambia el estado de los pedidos. Solo se llaman al imprimir picking (contratos §10). */
export interface OrderLabelPrintHooks {
  /** false → no se imprime NINGÚN lote ni se llama ningún gancho (la sesión o la pantalla ya no son las de la apertura). */
  isCurrent?: () => boolean;
  /** false → no se imprime. */
  beforePrint?: (orderIds: string[]) => Promise<boolean>;
  afterPrint?: (orderIds: string[]) => void | Promise<void>;
  /** Paso «¿Marcar como PREPARADO?» dentro del modal. */
  afterPrintConfirm?: (orderIds: string[]) => Promise<void>;
}

export interface OrderLabelPrintRequest extends OrderLabelPrintHooks {
  /** En el orden de la pantalla. */
  orders: OrderLabelRef[];
  initialTab: LabelTipo;
  onClose?: () => void;
}
