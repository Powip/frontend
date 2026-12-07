import { toast } from "sonner";
import axiosAuth from "@/lib/axiosAuth";
import { API } from "@/lib/api";

/**
 * «Ya lo registré en Shalom» desde la alerta: guarda en Powip la guía creada a mano en Shalom Pro.
 * No llama a Shalom ni cambia el estado del pedido.
 */
export async function saveManualShalomGuide(
  sale: { id: string; orderNumber: string },
  guideNumber: string,
  trackingCode: string,
): Promise<boolean> {
  try {
    await axiosAuth.post(`${API.integrations}/shalom/manual-register`, {
      orderId: sale.id,
      orderNumber: guideNumber,
      orderCode: trackingCode,
    });
    toast.success(`Pedido ${sale.orderNumber} marcado como registrado en Shalom.`);
    return true;
  } catch (error) {
    const message = (error as { response?: { data?: { message?: unknown } } }).response?.data?.message;
    toast.error(typeof message === "string" ? message : "No se pudo guardar la guía de Shalom");
    return false;
  }
}
