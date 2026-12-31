"use client";
import { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { openCrm } from "@/services/crmPlanService";

/** Personas que ya avisaron en esta pestaña (una vez por sesión, no en cada pantalla). */
const opened = new Set<string>();

/** Solo para pruebas. */
export function resetCrmOpened(): void {
  opened.clear();
}

/**
 * CRM v19 (U.6, Revisión 4 · media 2): la Asesora entra al reparto solo cuando de verdad abre
 * el CRM. El layout de Ventas por chat llama esto con acceso confirmado y nivel del servidor.
 */
export function useCrmOpen(enabled: boolean): void {
  const { auth } = useAuth();
  const user = auth?.user;
  const id = user?.id ? String(user.id) : "";
  const name = [user?.name, user?.surname].filter((p) => typeof p === "string" && p.trim()).join(" ").trim();
  const key = id ? `${user?.companyId ?? ""}:${id}` : "";

  useEffect(() => {
    if (!enabled || !key || opened.has(key)) return;
    opened.add(key);
    openCrm(name || undefined).catch(() => opened.delete(key));
  }, [enabled, key, name]);
}
