// Nombres del destino de una guía a partir de la dirección del cliente de un pedido.
//
// En un cliente registrado en Powip, `city` es el departamento, `province` la provincia y
// `district` el distrito. El import de Shopify guarda otra cosa: en `province` la región de
// Shopify ("Lima (provincia)", "Huánuco"), en `city` lo que el comprador escribió como ciudad
// y en `district` la segunda línea de la dirección (texto libre). Aquí se ordena ese texto
// contra la lista oficial. Si no hay una sola lectura posible, no se elige nada.

import ubigeos from "@/utils/json/ubigeos.json";
import type { GreAddressNames } from "./gre-form";

interface Province {
  name: string;
  districts: string[];
}

const DEPARTMENTS: { name: string; provinces: Province[] }[] = ubigeos[0].departments;

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const sameName = (a: string, b: string) => normalize(a) === normalize(b);

/** Formas cortas habituales de distritos de Lima (las mismas que reconoce ms-sunat). */
const DISTRICT_SHORT_NAMES: Record<string, string[]> = {
  "Ate": ["Ate Vitarte", "Vitarte"],
  "Lurigancho": ["Chosica", "Lurigancho Chosica"],
  "Magdalena Del Mar": ["Magdalena"],
  "San Juan De Lurigancho": ["SJL"],
  "San Juan De Miraflores": ["SJM"],
  "San Martin De Porres": ["SMP", "San Martin de Porras"],
  "Santiago De Surco": ["Surco"],
  "Villa El Salvador": ["VES"],
  "Villa Maria Del Triunfo": ["VMT"],
};

/** Si el nombre va después de una de estas palabras, es una calle o un lugar, no el distrito. */
const PLACE_WORDS = new Set(
  (
    "av avenida calle ca jr jiron psje pje pasaje urb urbanizacion aahh asoc asociacion res residencial condominio cond " +
    "edificio edif parque mercado colegio ovalo carretera alameda prolongacion prol cdra cuadra mz lote villa centro " +
    "comercial plaza hospital iglesia grifo altura alt frente costado espalda"
  ).split(" "),
);
const CONNECTORS = new Set(["a", "al", "de", "del", "el", "la", "las", "los"]);

interface DistrictMatch {
  province: string;
  district: string;
  /** El texto entero es el nombre del distrito (no se sacó de una frase). */
  exact: boolean;
}

/**
 * El distrito escrito en `value` entre los de `provinces`: el texto completo, o el nombre con el
 * que termina el texto ("Casa Santa Anita Santa Anita"). `mentions` = cuántos distritos distintos se
 * nombran: con más de uno, o uno que no se puede aceptar, no hay `match`.
 */
function findDistrict(value: string, provinces: Province[]): { match: DistrictMatch | null; mentions: number } {
  const words = normalize(value).split(" ").filter(Boolean);
  const names = provinces
    .flatMap((province) =>
      province.districts.flatMap((district) =>
        [district, ...(DISTRICT_SHORT_NAMES[district] ?? [])].map((name) => ({
          province: province.name,
          district,
          words: normalize(name).split(" "),
        })),
      ),
    )
    // El nombre más largo gana: "San Juan De Lurigancho" no menciona además "Lurigancho".
    .sort((a, b) => b.words.length - a.words.length);

  const taken = new Array<boolean>(words.length).fill(false);
  const found: { province: string; district: string; start: number; end: number }[] = [];
  for (const name of names) {
    const size = name.words.length;
    for (let start = 0; start + size <= words.length; start += 1) {
      const end = start + size;
      const fits = name.words.every((word, i) => words[start + i] === word);
      // Un mismo tramo puede ser un distrito homónimo de dos provincias: se anotan los dos.
      const sameSpan = found.some((f) => f.start === start && f.end === end);
      if (!fits || (!sameSpan && taken.slice(start, end).some(Boolean))) continue;
      taken.fill(true, start, end);
      found.push({ province: name.province, district: name.district, start, end });
    }
  }

  const keys = new Set(found.map((f) => `${f.province}|${f.district}`));
  const last = found.find((f) => f.end === words.length);
  if (keys.size !== 1 || !last) return { match: null, mentions: keys.size };

  let previous = last.start - 1;
  while (previous >= 0 && CONNECTORS.has(words[previous])) previous -= 1;
  if (previous >= 0 && PLACE_WORDS.has(words[previous])) return { match: null, mentions: keys.size };

  return { match: { province: last.province, district: last.district, exact: last.start === 0 }, mentions: 1 };
}

export function greDestinationNames(city: string, province: string, district: string): GreAddressNames {
  const asWritten = { department: city, province, district };

  // "Lima (provincia)" / "Lima (departamento)": así llama Shopify a las dos regiones de Lima.
  const qualifier = /\(([^)]*)\)/.exec(province)?.[1];
  const region = province.replace(/\([^)]*\)/g, "").trim();
  const regionOnly = normalize(qualifier ?? "") === "departamento";
  const provinceOnly = normalize(qualifier ?? "") === "provincia";

  let department = DEPARTMENTS.find((d) => sameName(d.name, city));
  let provinceMatch = regionOnly ? undefined : department?.provinces.find((p) => sameName(p.name, region));
  // Dirección ordenada como la guarda Powip.
  const powipShape = Boolean(department && provinceMatch && !qualifier);

  if (!department || !provinceMatch) {
    // Forma de Shopify: la región está en `province` y la ciudad es texto libre.
    department = DEPARTMENTS.find((d) => sameName(d.name, region));
    if (!department) return asWritten;
    // "Lima (provincia)" ya dice la provincia; si no, la ciudad puede serlo.
    provinceMatch = department.provinces.find((p) => sameName(p.name, provinceOnly ? region : city));
    // "Lima (departamento)" es la región sin Lima Metropolitana.
    if (regionOnly && provinceMatch?.name === department.name) provinceMatch = undefined;
  }

  const candidates = provinceMatch
    ? [provinceMatch]
    : department.provinces.filter((p) => !(regionOnly && p.name === department.name));

  const first = findDistrict(district, candidates);
  const mentions = first.mentions;
  let match = first.match;
  // La ciudad solo dice el distrito si la segunda línea no nombra ninguno y no es el nombre de una provincia.
  const cityIsBroader =
    DEPARTMENTS.some((d) => sameName(d.name, city)) || department.provinces.some((p) => sameName(p.name, city));
  if (!match && mentions === 0 && !cityIsBroader) {
    const fromCity = findDistrict(city, candidates).match;
    if (fromCity?.exact) match = { ...fromCity, exact: false };
  }
  // En Shopify, "Lima" o "Arequipa" en la segunda línea suele repetir la ciudad, no dar el distrito.
  if (match && !powipShape && sameName(match.district, match.province)) match = null;
  // Con "Lima (departamento)", un nombre que también es distrito de Lima Metropolitana
  // ("Miraflores") puede ser una región mal elegida: no se decide.
  const metropolitan = regionOnly ? department.provinces.find((p) => p.name === department.name) : undefined;
  if (match && metropolitan?.districts.some((d) => sameName(d, match!.district))) match = null;

  if (!match) {
    if (powipShape) return asWritten;
    return { department: department.name, province: provinceMatch?.name ?? "", district };
  }
  if (powipShape && match.exact && sameName(match.district, district)) return asWritten;
  return { department: department.name, province: match.province, district: match.district, fromText: true };
}
