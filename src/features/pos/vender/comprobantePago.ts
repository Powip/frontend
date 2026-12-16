import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";
import type { PosMetodo, PosPago } from "@/services/posService";

/** Comprobante opcional de un pago (captura de Yape, voucher de tarjeta, constancia de transferencia). */
export interface ComprobantePago {
  metodo: PosMetodo;
  archivo: File;
}

export const COMPROBANTE_TIPOS = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export const COMPROBANTE_MAX_BYTES = 5 * 1024 * 1024;

/** El efectivo y el vale no llevan comprobante. */
export const aceptaComprobante = (m: PosMetodo) => m !== "EFECTIVO" && m !== "VALE";

/** Mismo texto que usa ms-ventas al crear el pago del pedido (TARJETA se guarda como POS). */
const metodoDelPedido = (m: PosMetodo) => (m === "TARJETA" ? "POS" : m);

export function validarComprobante(f: File): string {
  if (!COMPROBANTE_TIPOS.includes(f.type)) return "Tipo no permitido. Usa JPG, PNG, WEBP o PDF.";
  if (f.size > COMPROBANTE_MAX_BYTES) return "El archivo es muy grande. Máximo 5 MB.";
  return "";
}

interface PagoDelPedido {
  id: string;
  paymentMethod: string;
  amount: number | string;
}

/**
 * Sube cada comprobante al pago que ya creó la venta (endpoint existente de ms-ventas:
 * PATCH /payments/payments/:id/upload-proof; los pagos salen de GET /order-header/:id). Devuelve cuántos no se pudieron subir.
 */
export async function subirComprobantes(
  orderId: string,
  pagos: PosPago[],
  comprobantes: Record<number, ComprobantePago | undefined>,
): Promise<number> {
  const quiere = Object.entries(comprobantes).filter(([, c]) => !!c);
  if (!quiere.length) return 0;
  let fallidos = 0;
  try {
    const { data } = await axiosAuth.get<{ payments?: PagoDelPedido[] }>(
      `${GATEWAY.ventas}/order-header/${orderId}`,
    );
    const libres = [...(data?.payments ?? [])];
    for (const [k, c] of quiere) {
      const pago = pagos[Number(k)];
      if (!pago || !c) continue;
      const i = libres.findIndex(
        (p) =>
          p.paymentMethod === metodoDelPedido(pago.metodo) &&
          Math.abs(Number(p.amount) - (pago.aplicado ?? pago.monto)) < 0.01,
      );
      if (i < 0) {
        fallidos++;
        continue;
      }
      const [destino] = libres.splice(i, 1);
      try {
        const form = new FormData();
        form.append("file", c.archivo);
        await axiosAuth.patch(
          `${GATEWAY.ventas}/payments/payments/${destino.id}/upload-proof`,
          form,
        );
      } catch {
        fallidos++;
      }
    }
  } catch {
    return quiere.length;
  }
  return fallidos;
}
