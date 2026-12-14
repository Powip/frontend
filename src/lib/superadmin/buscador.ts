import type { InsightsRow, UserSummary } from "./types";

/**
 * FEAT-37 T6-1 — La búsqueda global de la barra superior (`runSearch` del mockup): empresas (con su RUC), usuarios y leads.
 * Es pura: recibe lo que haya llegado de cada fuente (una que no llegó es `undefined` y simplemente no aporta) y devuelve
 * hasta 8 resultados con el total de lo que coincidió. No distingue mayúsculas ni tildes.
 */

export interface ResultadoBusqueda {
  tipo: "Empresa" | "Usuario" | "Lead";
  titulo: string;
  detalle: string;
  /** A dónde lleva el resultado: la ficha de la empresa, la lista de Usuarios o el CRM, con la búsqueda ya puesta. */
  href: string;
}

export interface LeadBuscable {
  id: string;
  nombre: string;
  empresa?: string | null;
  email?: string | null;
}

export interface FuentesBusqueda {
  filas?: InsightsRow[];
  usuarios?: UserSummary[];
  leads?: LeadBuscable[];
}

/** Lo máximo que muestra el desplegable. */
export const MAXIMO_RESULTADOS = 8;

/** Minúsculas y sin tildes: «José» y «jose» son lo mismo. */
export function normalizarBusqueda(texto: string | null | undefined): string {
  return (texto ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export function buscarEnPanel(q: string, fuentes: FuentesBusqueda): { total: number; resultados: ResultadoBusqueda[] } {
  const buscado = normalizarBusqueda(q.trim());
  if (!buscado) return { total: 0, resultados: [] };
  const coincide = (...campos: (string | null | undefined)[]) => campos.some((c) => normalizarBusqueda(c).includes(buscado));

  const todos: ResultadoBusqueda[] = [];

  for (const fila of fuentes.filas ?? []) {
    const cuit = fila.company?.cuit?.trim() || null;
    if (!coincide(fila.name, cuit)) continue;
    todos.push({
      tipo: "Empresa",
      titulo: fila.name,
      detalle: cuit ?? "Sin RUC",
      href: `/superadmin/clientes?ficha=${encodeURIComponent(fila.key)}`,
    });
  }

  for (const u of fuentes.usuarios ?? []) {
    const nombre = [u.name, u.surname].filter((p) => p?.trim()).join(" ").trim();
    if (!coincide(nombre, u.email)) continue;
    todos.push({
      tipo: "Usuario",
      titulo: nombre || u.email,
      detalle: u.email,
      href: `/superadmin/usuarios?buscar=${encodeURIComponent(u.email)}`,
    });
  }

  for (const lead of fuentes.leads ?? []) {
    if (!coincide(lead.nombre, lead.empresa, lead.email)) continue;
    todos.push({
      tipo: "Lead",
      titulo: lead.nombre,
      detalle: lead.empresa?.trim() || lead.email || "",
      href: `/superadmin/crm?buscar=${encodeURIComponent(lead.nombre)}`,
    });
  }

  return { total: todos.length, resultados: todos.slice(0, MAXIMO_RESULTADOS) };
}
