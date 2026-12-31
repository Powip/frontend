"use client";
import { createContext, useCallback, useContext, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { AuthContext } from "@/contexts/AuthContext";
import { listCompanyUsers, type CompanyUserSummary } from "@/services/userService";

/**
 * CRM v19 (U.10): las personas se muestran con su nombre de Usuarios y roles (users.full_name),
 * no con el correo. El correo solo va en el detalle del usuario.
 */
export interface PeopleIndex {
  byId: Map<string, string>;
  byEmail: Map<string, string>;
}

export function fullName(u: Pick<CompanyUserSummary, "name" | "surname">): string {
  return [u.name, u.surname].map((p) => p?.trim()).filter(Boolean).join(" ");
}

export function buildPeopleIndex(users: CompanyUserSummary[]): PeopleIndex {
  const byId = new Map<string, string>();
  const byEmail = new Map<string, string>();
  for (const u of users) {
    const name = fullName(u);
    if (!name) continue;
    byId.set(u.id, name);
    if (u.email) byEmail.set(u.email.trim().toLowerCase(), name);
  }
  return { byId, byEmail };
}

/**
 * Nombre para mostrar: el de Usuarios y roles si se conoce (por id o por correo); si no, el guardado.
 * Si lo guardado es un correo y no hay nombre, se muestra la parte antes de la @ (como hasta ahora).
 */
export function personLabel(index: PeopleIndex | null, userId: string | null | undefined, stored: string | null | undefined): string {
  const byId = userId ? index?.byId.get(userId) : undefined;
  if (byId) return byId;
  const raw = stored?.trim() ?? "";
  if (raw.includes("@")) return index?.byEmail.get(raw.toLowerCase()) ?? raw.split("@")[0];
  return raw;
}

const EMPTY: CompanyUserSummary[] = [];
/** Si una prueba simula AuthContext sin el contexto, se usa uno vacío (sin empresa = sin consulta). */
const NO_AUTH = createContext<{ auth?: { company?: { id?: string } | null } | null } | undefined>(undefined);

export function useCompanyPeople() {
  const companyId = useContext(AuthContext ?? NO_AUTH)?.auth?.company?.id ?? null;
  const q = useQuery({
    queryKey: ["crm", "people", companyId],
    queryFn: ({ signal }) => listCompanyUsers(companyId as string, signal),
    enabled: !!companyId,
    retry: false,
    staleTime: 5 * 60_000,
  });
  const users = q.data ?? EMPTY;
  return useMemo(() => buildPeopleIndex(users), [users]);
}

/** `label(userId, nombreGuardado)` con el nombre de Usuarios y roles. */
export function usePersonLabel() {
  const index = useCompanyPeople();
  return useCallback((userId: string | null | undefined, stored: string | null | undefined) => personLabel(index, userId, stored), [index]);
}
