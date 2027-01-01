"use client";
import { useCrmMe } from "@/hooks/useCrmMe";
import { useSalePermissions } from "@/hooks/useCrmSaleProduct";
import type { SalePermissions } from "@/types/crmSaleProduct";
import type { FichaTab } from "./ProductFichaTabs";

/**
 * Revisión F4: la pantalla respeta «Permisos de venta por rol» (los mismos que exige ms-crm),
 * así nadie llena un formulario para recibir un 403 al guardar.
 */
export const READ_ONLY_NOTICE = "Tu rol no puede cambiar esto; pídeselo a la administradora.";

/**
 * ¿El rol tiene el permiso? `null` = todavía no se sabe (cargando o el servidor no respondió):
 * la pantalla no bloquea y decide el servidor, como antes.
 */
export function saleCan(perms: SalePermissions | null | undefined, key: string, isAdmin = false): boolean | null {
  if (isAdmin) return true;
  if (!perms) return null;
  if (perms.role === "admin") return true;
  if (perms.role !== "supervisor" && perms.role !== "agent") return false;
  return perms.matrix?.[perms.role]?.[key] === true;
}

/**
 * Qué pide cada pestaña de «Editar» para guardar. Guion y Ficha siguen siendo del administrador
 * (como en main); Objeciones, Manual, Seguimiento y «Cómo se reconoce» piden «Editar productos en venta».
 * Las demás no guardan nada aquí o ya tenían su propio control.
 */
export const FICHA_TAB_NEEDS: Partial<Record<FichaTab, "admin" | "crm.product.edit">> = {
  guion: "admin",
  ficha: "admin",
  obj: "crm.product.edit",
  man: "crm.product.edit",
  rv: "crm.product.edit",
  disp: "crm.product.edit",
};

/** La pestaña se ve pero no deja cambiar nada. Sin datos de permisos no se bloquea. */
export function fichaTabLocked(tab: FichaTab, perms: SalePermissions | null | undefined, isAdmin: boolean): boolean {
  const need = FICHA_TAB_NEEDS[tab];
  if (!need || isAdmin) return false;
  if (need === "admin") return !!perms && perms.role !== "admin";
  return saleCan(perms, need) === false;
}

/** Permisos del usuario para la pantalla. El admin no consulta: lo tiene todo. */
export function useSaleAccess(enabled = true) {
  const { isAdmin } = useCrmMe(enabled);
  const perms = useSalePermissions(enabled && !isAdmin);
  return {
    isAdmin,
    perms: perms.data ?? null,
    can: (key: string) => saleCan(perms.data, key, isAdmin),
  };
}
