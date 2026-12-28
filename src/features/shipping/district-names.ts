/**
 * Chosica no es un distrito aparte: es la capital del distrito de Lurigancho (Lima). Se guarda siempre el nombre
 * oficial, que es el que usan SUNAT, Olva y las tarifas; los otros nombres solo sirven para mostrarlo, buscarlo y
 * cruzarlo con la lista de cada courier.
 */
const OFFICIAL = "Lurigancho";
const CHOSICA_NAMES = new Set(["lurigancho", "chosica", "lurigancho chosica"]);

export const districtLabel = (district: string): string => (district === OFFICIAL ? `${OFFICIAL} (Chosica)` : district);

/** Alguno de los nombres del distrito de Lurigancho. «San Juan de Lurigancho» es otro distrito. */
export const isChosicaName = (value: string | null | undefined): boolean =>
  CHOSICA_NAMES.has(
    (value ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim(),
  );
