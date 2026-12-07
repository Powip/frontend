import axios from "@/lib/axiosAuth";

/**
 * Dueño del negocio = cuenta principal de la empresa (`company.user_id`). Es la única cuenta que ve la clave secreta de
 * un pedido sin pasar por el aviso. Un rol de administrador no basta y el superadmin de Octa tampoco.
 */
export function isCompanyOwnerAuth(
  auth: { user?: { id?: string | null } | null; company?: { userId?: string | null } | null } | null | undefined,
): boolean {
  const user = auth?.user?.id?.trim().toLowerCase();
  const owner = auth?.company?.userId?.trim().toLowerCase();
  return !!user && !!owner && user === owner;
}

/** Abre la clave secreta de un pedido. El servidor registra quién la abrió y avisa al dueño del negocio. */
export async function revealShippingKey(orderId: string): Promise<string | null> {
  const { data } = await axios.post<{ shippingKey: string | null; notified: boolean }>(
    `${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${orderId}/shipping-key/reveal`,
  );
  return data?.shippingKey ?? null;
}

export interface TrackingKeyView {
  id: string;
  orderId: string;
  orderNumber: string;
  ip: string | null;
  userAgent: string | null;
  userId: string | null;
  userEmail: string | null;
  createdAt: string;
}

/** Visitas al link del cliente que mostraron la clave. Solo responde al dueño del negocio (los demás reciben 403). */
export async function fetchTrackingKeyViews(orderId?: string, limit = 100): Promise<TrackingKeyView[]> {
  const { data } = await axios.get<TrackingKeyView[]>(`${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/tracking-key-views`, {
    params: { ...(orderId ? { orderId } : {}), limit },
  });
  return Array.isArray(data) ? data : [];
}
