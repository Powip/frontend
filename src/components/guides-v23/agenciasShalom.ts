import { quotationDepartments, type QuotationLocation } from "@/components/quotations/quotationLocations";
import { words } from "@/components/shalom/shalomAgencyLocation";
import type { ShalomAgencyOption } from "@/services/shalomService";

/** Tope de la lista desplegada: el catálogo tiene cientos de agencias. */
export const MAX_AGENCIAS = 100;

/** Busca por agencia, distrito, provincia o departamento, sin importar tildes ni el orden de las palabras. */
export function buscarAgencias(agencias: ShalomAgencyOption[], texto: string): ShalomAgencyOption[] {
  const partes = words(texto).split(" ").filter(Boolean);
  if (!partes.length) return agencias.slice(0, MAX_AGENCIAS);
  return agencias
    .filter((a) => {
      const todo = words([a.nombre_agencia, a.api_name, a.direccion, a.departamento, a.provincia].join(" "));
      return partes.every((p) => todo.includes(p));
    })
    .slice(0, MAX_AGENCIAS);
}

/**
 * Zona de una agencia. Shalom la escribe en el nombre («AREQUIPA / ISLAY / MOLLENDO / MOLLENDO CO») y recorta los nombres
 * largos a 20 letras. Lo que no se reconozca queda vacío para elegirlo a mano.
 */
export function zonaDeAgencia(a: Pick<ShalomAgencyOption, "nombre_agencia" | "departamento" | "provincia">): QuotationLocation {
  const [dep, prov, dist] = a.nombre_agencia.split(" / ");
  const igual = (oficial: string, texto?: string) => !!words(texto) && (words(oficial) === words(texto) || (texto!.trim().length >= 18 && words(oficial).startsWith(words(texto))));
  const departamento = quotationDepartments.find((d) => igual(d.name, a.departamento || dep));
  const provincia = departamento?.provinces.find((p) => igual(p.name, a.provincia || prov));
  // «PUCALLPA YARINACOCHA», «ATE-VITARTE»: el distrito oficial viene dentro del texto; si hay varios, el nombre más largo.
  const dentro = ` ${words(dist)} `;
  const distrito = provincia?.districts.find((d) => igual(d, dist))
    ?? provincia?.districts.filter((d) => dentro.includes(` ${words(d)} `)).sort((x, y) => y.length - x.length)[0];
  return { department: departamento?.name ?? "", province: provincia?.name ?? "", district: distrito ?? "" };
}

/** «Shalom — AREQUIPA / ISLAY / MOLLENDO / MOLLENDO CO» → «Shalom MOLLENDO CO», para hablarle al cliente. */
export function agenciaParaCliente(nombre?: string | null): string {
  const corta = nombre?.split(" / ").pop()?.replace(/^\s*shalom\b[\s—–-]*/i, "").trim();
  return corta ? `Shalom ${corta}` : "Shalom";
}
