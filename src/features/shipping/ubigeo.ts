import ubigeo from "@/utils/json/ubigeos.json";

/**
 * FEAT-39 — distritos por nombre normalizado, igual que ms-courier (`src/shipping/ubigeo.ts`): las direcciones de Powip
 * se guardan por nombre, sin código ubigeo. La clave es `DEPARTAMENTO|PROVINCIA|DISTRITO`.
 */
export type Region = "LIMA" | "CALLAO" | "PROVINCIA";
export interface DistrictRef {
  key: string;
  department: string;
  province: string;
  district: string;
}

interface UbigeoCountry {
  departments: { name: string; provinces: { name: string; districts: string[] }[] }[];
}

export function normalizePlace(value: string | null | undefined): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/^PROV(INCIA)?\.?\s*CONST(ITUCIONAL)?\.?\s*DEL\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Destinos que la gente y los couriers nombran aparte pero que en el catálogo oficial son otro distrito. Chosica es la
 * capital de Lurigancho: se puede elegir «Chosica» (el courier lo recibe así) y las zonas y tarifas usan Lurigancho.
 * Igual en ms-courier (`src/shipping/ubigeo.ts`).
 */
const DISTRICT_LOCALITIES: Record<string, { name: string; district: string }[]> = {
  "LIMA|LIMA": [{ name: "Chosica", district: "LURIGANCHO" }],
};
const LOCALITY_ALIASES: Record<string, string> = {
  "LIMA|LIMA|CHOSICA": "LURIGANCHO",
  "LIMA|LIMA|LURIGANCHO-CHOSICA": "LURIGANCHO",
  "LIMA|LIMA|LURIGANCHO CHOSICA": "LURIGANCHO",
};

/** Destinos extra que se ofrecen al elegir el distrito de esa provincia (p. ej. «Chosica» en Lima). */
export function districtLocalities(department: string | null | undefined, province: string | null | undefined): string[] {
  return (DISTRICT_LOCALITIES[`${normalizePlace(department)}|${normalizePlace(province)}`] ?? []).map((item) => item.name);
}

export function districtKey(
  department: string | null | undefined,
  province: string | null | undefined,
  district: string | null | undefined,
): string {
  const key = [department, province, district].map(normalizePlace).join("|");
  const official = LOCALITY_ALIASES[key];
  return official ? `${key.slice(0, key.lastIndexOf("|"))}|${official}` : key;
}

const CATALOG = new Map<string, DistrictRef>();
for (const country of ubigeo as UbigeoCountry[])
  for (const department of country.departments)
    for (const province of department.provinces)
      for (const district of province.districts) {
        const key = districtKey(department.name, province.name, district);
        if (!CATALOG.has(key)) CATALOG.set(key, { key, department: department.name, province: province.name, district });
      }

export function allDistricts(): DistrictRef[] {
  return [...CATALOG.values()];
}

export function findDistrict(key: string): DistrictRef | null {
  return CATALOG.get(key) ?? null;
}

export function regionOf(department: string | null | undefined, province: string | null | undefined): Region {
  const dep = normalizePlace(department);
  const prov = normalizePlace(province);
  if (dep === "CALLAO" || prov === "CALLAO") return "CALLAO";
  if (dep === "LIMA" && prov === "LIMA") return "LIMA";
  return "PROVINCIA";
}

/** Grupos de Lima que ya usa ms-ventas (`DISTRICT_ZONE_MAP`), para los atajos del selector de distritos. */
const LIMA_GROUP_NAMES = {
  LIMA_NORTE: ["COMAS", "SAN MARTIN DE PORRES", "INDEPENDENCIA", "LOS OLIVOS", "CARABAYLLO", "PUENTE PIEDRA"],
  LIMA_CENTRO: ["LIMA", "BRENA", "LA VICTORIA", "LINCE", "JESUS MARIA", "PUEBLO LIBRE", "MAGDALENA DEL MAR", "SAN MIGUEL"],
  LIMA_SUR: [
    "SANTIAGO DE SURCO", "CHORRILLOS", "SAN JUAN DE MIRAFLORES", "VILLA MARIA DEL TRIUNFO", "VILLA EL SALVADOR",
    "BARRANCO", "SAN BORJA", "SAN ISIDRO", "MIRAFLORES", "SURQUILLO",
  ],
  LIMA_ESTE: ["EL AGUSTINO", "SANTA ANITA", "ATE", "LA MOLINA", "SAN JUAN DE LURIGANCHO"],
  CALLAO: ["CALLAO", "BELLAVISTA", "CARMEN DE LA LEGUA REYNOSO", "LA PERLA", "LA PUNTA", "VENTANILLA"],
  ZONAS_ALEDANAS: [
    "ANCON", "SANTA ROSA", "PACHACAMAC", "LURIN", "PUCUSANA", "PUNTA HERMOSA", "PUNTA NEGRA", "SAN BARTOLO",
    "CIENEGUILLA", "LURIGANCHO",
  ],
} as const;
export type LimaGroup = keyof typeof LIMA_GROUP_NAMES;

export const LIMA_GROUP_LABELS: Record<LimaGroup, string> = {
  LIMA_NORTE: "Lima Norte",
  LIMA_CENTRO: "Lima Centro",
  LIMA_SUR: "Lima Sur",
  LIMA_ESTE: "Lima Este",
  CALLAO: "Callao",
  ZONAS_ALEDANAS: "Zonas aledañas",
};

export const LIMA_GROUPS = Object.fromEntries(
  Object.entries(LIMA_GROUP_NAMES).map(([group, names]) => {
    const [dep, prov] = group === "CALLAO" ? ["CALLAO", "CALLAO"] : ["LIMA", "LIMA"];
    return [group, names.map((name) => `${dep}|${prov}|${normalizePlace(name)}`).filter((key) => CATALOG.has(key))];
  }),
) as Record<LimaGroup, string[]>;
