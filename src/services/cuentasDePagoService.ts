import axiosAuth from "@/lib/axiosAuth";
import type { CuentaTienda } from "@/services/validarPagosService";

const BASE = () => `${process.env.NEXT_PUBLIC_API_VENTAS}/payments/store-accounts`;

/**
 * Cuentas de la tienda (Yape, Plin, bancos) de la empresa, para elegir a cuál llegó un pago.
 * Cualquier usuario con sesión las ve; no pasa por /finanzas/cuentas (ese pide permisos de Finanzas).
 * Con `todas` también vienen las desactivadas, solo para poder mostrar el nombre en pagos antiguos.
 */
export const cuentasDePagoService = {
  list: async (todas = true): Promise<CuentaTienda[]> => {
    const { data } = await axiosAuth.get<CuentaTienda[]>(BASE(), { params: todas ? { todas: "true" } : undefined });
    return Array.isArray(data) ? data : [];
  },
};

/** Texto de una cuenta para listas y detalles: «Yape Chantal · 999 888 777». */
export function cuentaLabel(c: Pick<CuentaTienda, "alias" | "entidad" | "metodo" | "numero">): string {
  const nombre = c.alias?.trim() || c.entidad?.trim() || c.metodo;
  return `${nombre} · ${c.numero}`;
}

/** Cuentas activas que sirven para el método elegido (una cuenta Yape no recibe una transferencia). */
export function cuentasActivasDe(cuentas: CuentaTienda[] | undefined, metodo: string): CuentaTienda[] {
  if (!metodo) return [];
  return (cuentas ?? []).filter((c) => c.activo && c.metodo === metodo);
}
