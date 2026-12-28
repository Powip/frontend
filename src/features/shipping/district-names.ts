/**
 * Chosica es la capital del distrito de Lurigancho (Lima): unos couriers lo listan con un nombre y otros con el otro.
 * Sirve para cruzar el distrito de la venta con la lista del courier.
 */
const CHOSICA_NAMES = new Set(["lurigancho", "chosica", "lurigancho chosica"]);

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
