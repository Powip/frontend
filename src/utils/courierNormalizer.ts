const COURIER_NORMALIZE_MAP: Record<string, string> = {
  "motorizado propio": "Motorizado Propio",
  shalom: "Shalom",
  "olva courier": "Olva Courier",
  marvisur: "Marvisur",
  flores: "Flores",
  aliclik: "Aliclik",
  eva: "EVA",
};

export const normalizeCourier = (courier?: string | null): string | null => {
  if (!courier) return null;

  const cleaned = courier.trim().toLowerCase();
  return COURIER_NORMALIZE_MAP[cleaned] || courier.trim();
};

export const isShalomCourier = (courier?: string | null): boolean => {
  return normalizeCourier(courier) === "Shalom";
};

// «olva» como palabra entera, con o sin «courier» pegado (courier, currier, curier…) y con las faltas
// comunes «olba» / «holva». La palabra entera evita tomar «Olvera Express» u «Oliva» por Olva.
const OLVA_WORD = /^h?ol[vb]a(?:c(?:ou?|u)rr?ier)?\d*$/;

/**
 * ¿Es Olva Courier? Cada empresa escribe a mano el nombre de su courier («Olva», «OLVA CURRIER»,
 * «OLVA COURIER S.A.C»…), y de esto depende que pueda registrar sus envíos en Olva y ver su estado.
 */
export const isOlvaCourier = (courier?: string | null): boolean => {
  if (!courier) return false;

  const words = courier
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/);

  return words.some((word) => OLVA_WORD.test(word));
};

export function isAliclikCourier(courierName?: string | null): boolean {
  if (!courierName) return false;
  const c = courierName.trim().toLowerCase();
  // El nombre del courier es texto libre: "aliclik", "Aliclick" (con "ck"), "Ali Click",
  // "Ali-Click", "Aliclik Courier"… Ancla al inicio y exige fin de palabra para no matchear
  // otros couriers parecidos (p. ej. "ALIDRIVER", "Alicorp") ni "Aliclikero".
  return /^ali[\s-]?cli(?:ck|k)\b/.test(c);
}

export function isEvaCourier(courierName?: string | null): boolean {
  if (!courierName) return false;
  const c = courierName.trim().toLowerCase();
  // "eva" sola, o "eva" como primera palabra: "eva courier", "eva courrier",
  // "eva currier", "eva - fly express", etc. Ancla al inicio para no matchear
  // nombres tipo "nueva agencia" o "Evaristo".
  return /^eva\b/.test(c);
}

/**
 * ¿Es MERCourier? Powip lo agrega a la lista de couriers de la empresa con el nombre «MERCourier» al conectar la
 * cuenta (Integraciones); se aceptan variantes escritas a mano: «MER Courier», «mer-courier», «Mercourier».
 * No confunde «Mercurio Express» ni «Mercado Courier».
 */
export function isMercourierCourier(courierName?: string | null): boolean {
  if (!courierName) return false;
  return /^mer[\s_-]?c(?:ou?|u)rr?ier$/.test(courierName.trim().toLowerCase());
}

/**
 * ¿Es Dinsides? Powip lo agrega a la lista de couriers de la empresa con el nombre «Dinsides» al conectar la cuenta
 * (Integraciones); se aceptan variantes escritas a mano: «DINSIDES», «Din Sides», «din-sides» y «Dinsides Courier»
 * (así lo crean algunas empresas a mano). No confunde otros nombres que empiecen igual, como «Dinsides Express».
 */
export function isDinsidesCourier(courierName?: string | null): boolean {
  if (!courierName) return false;
  return /^din[\s_-]?sides(?:[\s_-]+courier)?$/.test(courierName.trim().toLowerCase());
}

/** Couriers de agencia sin integración: el cliente recoge en su oficina. Nombre entero: «Flores Juan» puede ser un motorizado. */
const AGENCY_COURIER = /^(?:(?:transportes?|expreso)\s+)?(?:marvisur\b|flores(?:[\s_-]+cou?rr?ier)?$)/i;

/**
 * FEAT-43 C1: el link de repartidor es para motorizado propio o courier manual. Un courier integrado o de agencia
 * entrega con su propio rastreo. Una guía sin courier todavía puede ser de un motorizado.
 */
export function admiteLinkRepartidor(courierName?: string | null): boolean {
  const name = courierName?.trim();
  if (!name) return true;
  return !(
    /\bshalom\b/i.test(name) ||
    isOlvaCourier(name) ||
    isAliclikCourier(name) ||
    isEvaCourier(name) ||
    isMercourierCourier(name) ||
    isDinsidesCourier(name) ||
    AGENCY_COURIER.test(name)
  );
}
