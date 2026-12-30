"use client";
import { usePersonLabel } from "@/hooks/useCrmPeople";

/** CRM v19 (U.10): nombre de Usuarios y roles; nunca el correo (salvo que no haya otro dato). */
export default function PersonName({ userId, name, fallback = "" }: { userId?: string | null; name?: string | null; fallback?: string }) {
  const label = usePersonLabel();
  return <>{label(userId, name) || fallback}</>;
}
