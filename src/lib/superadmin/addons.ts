import type { ClientRow } from "./model";
import type { AdminClient, AdminOffer, AdminOverview, OfferChannel, PlatformUsage } from "./types";

// FEAT-37 T4-2 — qué pasa con cada add-on en cada cliente: contratado, sin cobrar, no lo tiene o próximamente, con su
// uso real en 30 días y lo que deja por mes. Reglas puras (tanda-4-diseno §8.2–§8.3): las usan la ficha del cliente y
// la pestaña «Oportunidades». Un uso que no se puede medir es null («—») y nunca dispara «No lo usa».

export type EstadoAddOn = "CONTRATADO" | "SIN_COBRAR" | "NO_TIENE" | "PROXIMAMENTE";

export interface FilaAddOn {
  key: "courier" | "sunat" | "marketplace" | "ia" | "crm" | "pay";
  label: string;
  icono: string;
  /** null = no existe en el catálogo (POWIP Payment). */
  code: string | null;
  /** Precio mensual del catálogo; null = sin precio. */
  precioMes: number | null;
  /** false = sin producto activo: la fila se muestra «Próximamente». */
  activo: boolean;
}

export interface UsoEmpresa {
  courier: number | null;
  sunat: number | null;
  marketplace: number | null;
}

export interface AddOnDeCliente {
  fila: FilaAddOn;
  estado: EstadoAddOn;
  /** Uso real en 30 días; null = no se puede medir. */
  uso: number | null;
  usoTexto: string;
  /** Solo en Contratado el monto por mes; 0 en un add-on regalado; null en el resto. */
  ingresoMes: number | null;
  /** Contratado con uso medido en 0. */
  noLoUsa: boolean;
  /**
   * El add-on tiene un uso que se puede medir y no llegó (el bloque cargó mal): su uso es desconocido. Un cliente sin
   * empresa no cuenta: no tiene uso que medir, así que su «—» no es una falla.
   */
  usoDesconocido: boolean;
  tieneAddOn: boolean;
  /** Fila activa, con precio mayor que 0 y sin el add-on. */
  ofrecible: boolean;
}

type Catalogo = AdminOverview["addOnCatalog"];
export type SunatUso = { ok: boolean; rows?: { companyId: string; count: number }[] } | null;

const SIN_DATO = "—";
/** Lo mismo que el backend cuando el plan no trae una duración válida. */
const DURACION_POR_DEFECTO = 30;

/** Los códigos de add-on se comparan sin distinguir mayúsculas; sin código no hay coincidencia. */
export const mismoCodigo = (a: string | null | undefined, b: string | null | undefined): boolean =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** Las filas del catálogo del jefe, en su orden. `crm` solo aparece si está activo; `ia` y `pay` pueden ser «Próximamente». */
export function filasAddOns(catalogo: Catalogo): FilaAddOn[] {
  const dato = (code: string) => catalogo.find((c) => mismoCodigo(c.code, code));
  const de = (key: FilaAddOn["key"], label: string, icono: string, code: string): FilaAddOn => {
    const entrada = dato(code);
    return { key, label, icono, code, precioMes: entrada?.monthlyAmount ?? null, activo: entrada?.active === true };
  };

  const filas: FilaAddOn[] = [
    de("courier", "Courier (Shalom/Olva)", "🚚", "courier"),
    de("sunat", "Facturación Electrónica", "🧾", "sunat"),
    de("marketplace", "Marketplace", "🛒", "marketplace"),
    de("ia", "Agentes IA", "🤖", "crm_pau"),
  ];
  const crm = dato("crm");
  if (crm?.active === true) {
    filas.push({
      key: "crm",
      label: crm.name || "CRM chat",
      icono: "💬",
      code: crm.code,
      precioMes: crm.monthlyAmount,
      activo: true,
    });
  }
  filas.push({ key: "pay", label: "POWIP Payment", icono: "⚡", code: null, precioMes: null, activo: false });
  return filas;
}

/**
 * El uso de una empresa en los últimos 30 días. Una empresa sin fila en un bloque que sí llegó es 0; un bloque que no
 * llegó es null. Sin empresa no hay a quién atribuirle el uso: todo es null.
 *
 * Si ms-ventas no pudo leer las guías manda `shalomOlvaGuides: null` en TODAS las filas: entonces el courier es
 * desconocido para toda empresa, también la que no tiene fila (un 0 ahí sería inventado). Lo mismo con Marketplace si
 * el ms-ventas es viejo y las filas llegan sin `marketplaceOrders`: el front puede salir antes que el backend.
 */
export function usoDeEmpresa(companyId: string | null, usage: PlatformUsage | null, sunat: SunatUso): UsoEmpresa {
  if (!companyId) return { courier: null, sunat: null, marketplace: null };

  let courier: number | null = null;
  let marketplace: number | null = null;
  if (usage) {
    const fila = usage.rows.find((r) => r.companyId === companyId);
    const guiasIlegibles = usage.rows.some((r) => r.shalomOlvaGuides == null);
    courier = guiasIlegibles ? null : (fila?.shalomOlvaGuides ?? 0);
    const pedidosIlegibles = usage.rows.some((r) => typeof r.marketplaceOrders !== "number");
    marketplace = pedidosIlegibles ? null : (fila?.marketplaceOrders ?? 0);
  }

  const emitidos = sunat?.ok && sunat.rows ? (sunat.rows.find((r) => r.companyId === companyId)?.count ?? 0) : null;
  return { courier, sunat: emitidos, marketplace };
}

/** Un monto llevado a mes igual que el MRR del backend: un plan de un año se divide en 12, el resto va a 30 días. */
export function mensual(monto: number, durationDays: number): number {
  const dias = Number.isFinite(durationDays) && durationDays > 0 ? durationDays : DURACION_POR_DEFECTO;
  return dias >= 365 ? monto / 12 : (monto * 30) / dias;
}

/** Solo Courier, SUNAT y Marketplace tienen un uso que se pueda medir; el resto es siempre «—». */
export const usoSeMide = (key: FilaAddOn["key"]): key is keyof UsoEmpresa =>
  key === "courier" || key === "sunat" || key === "marketplace";

const usoDeFila = (key: FilaAddOn["key"], uso: UsoEmpresa): number | null => (usoSeMide(key) ? uso[key] : null);

const TEXTO_USO: Partial<Record<FilaAddOn["key"], string>> = {
  courier: "guías",
  sunat: "comprobantes",
  marketplace: "pedidos",
};

const textoDeUso = (key: FilaAddOn["key"], uso: number | null): string => {
  const unidad = TEXTO_USO[key];
  return uso === null || !unidad ? SIN_DATO : `${uso} ${unidad} / 30 d`;
};

/**
 * Las filas que ve un cliente: las generales, más la del CRM chat si el catálogo la tiene oculta (apagada) y ese
 * cliente la tiene contratada. Va entre Agentes IA y POWIP Payment, como cuando está activa.
 */
function filasDelCliente(delCliente: AdminClient["addOns"], filas: FilaAddOn[]): FilaAddOn[] {
  if (filas.some((f) => f.key === "crm")) return filas;
  const propio = delCliente.find((a) => mismoCodigo(a.code, "crm"));
  if (!propio) return filas;
  const fila: FilaAddOn = {
    key: "crm",
    label: propio.name || "CRM chat",
    icono: "💬",
    code: propio.code,
    precioMes: null,
    activo: false,
  };
  const antesDePay = filas.findIndex((f) => f.key === "pay");
  return antesDePay === -1 ? [...filas, fila] : [...filas.slice(0, antesDePay), fila, ...filas.slice(antesDePay)];
}

/**
 * El estado de cada fila para un cliente. `client.addOns` ya trae solo los add-ons vigentes hoy (el backend filtra por
 * fecha de fin), así que todo lo que está ahí cuenta como add-on del cliente. Quien tiene un add-on ve su estado real
 * aunque el catálogo lo tenga apagado (la plata está y suma al MRR); quien no lo tiene ve «Próximamente».
 */
export function addOnsDeCliente(client: AdminClient | null, uso: UsoEmpresa, filas: FilaAddOn[]): AddOnDeCliente[] {
  const delCliente = client?.addOns ?? [];
  const durationDays = client?.durationDays ?? DURACION_POR_DEFECTO;

  return filasDelCliente(delCliente, filas).map((fila) => {
    const propios = fila.code ? delCliente.filter((a) => mismoCodigo(a.code, fila.code)) : [];
    // Si por error llegaran dos, el que se cobra manda sobre el regalado.
    const tiene = propios.find((a) => a.amount > 0 && !a.manual) ?? propios[0] ?? null;
    const tieneAddOn = tiene !== null;
    const usoFila = usoDeFila(fila.key, uso);
    const usaSinTenerlo = !tieneAddOn && usoFila !== null && usoFila > 0;

    let estado: EstadoAddOn;
    if (tiene) estado = tiene.amount > 0 && !tiene.manual ? "CONTRATADO" : "SIN_COBRAR";
    else if (!fila.activo) estado = "PROXIMAMENTE";
    else estado = usaSinTenerlo ? "SIN_COBRAR" : "NO_TIENE";

    let ingresoMes: number | null = null;
    if (tiene && estado === "CONTRATADO") ingresoMes = mensual(tiene.amount, durationDays);
    else if (tiene && estado === "SIN_COBRAR") ingresoMes = 0;

    return {
      fila,
      estado,
      uso: usoFila,
      usoTexto: textoDeUso(fila.key, usoFila),
      ingresoMes,
      noLoUsa: estado === "CONTRATADO" && usoFila === 0,
      usoDesconocido: usoSeMide(fila.key) && usoFila === null,
      tieneAddOn,
      ofrecible: fila.activo && (fila.precioMes ?? 0) > 0 && !tieneAddOn,
    };
  });
}

export function textoEstado(e: EstadoAddOn): { texto: string; tono: "ok" | "warn" | "neutro" | "info" } {
  switch (e) {
    case "CONTRATADO":
      return { texto: "Contratado", tono: "ok" };
    case "SIN_COBRAR":
      return { texto: "Sin cobrar", tono: "warn" };
    case "NO_TIENE":
      return { texto: "No tiene", tono: "neutro" };
    case "PROXIMAMENTE":
      return { texto: "Próximamente", tono: "info" };
  }
}

/**
 * Los add-ons de una fila de clientes (la ficha y Oportunidades), con el uso real de su empresa. Un cliente sin empresa
 * no tiene uso que medir: «Uso real» es «—» y se lo trata como sin uso (nunca «No lo usa» ni «uso desconocido»).
 */
export function addOnsDeFila(
  row: Pick<ClientRow, "client" | "companyId">,
  filas: FilaAddOn[],
  usage: PlatformUsage | null,
  sunat: SunatUso,
): AddOnDeCliente[] {
  const items = addOnsDeCliente(row.client, usoDeEmpresa(row.companyId, usage, sunat), filas);
  return row.companyId ? items : items.map((a) => ({ ...a, usoDesconocido: false }));
}

/** Cómo se llama cada canal de una oferta, en la ficha, en Oportunidades y en el historial. */
export const CANAL_OFERTA: Record<OfferChannel, string> = { WHATSAPP: "WhatsApp", EMAIL: "Email", CALL: "Llamada" };

/** La oferta más reciente de ese add-on a ese dueño. Los códigos se comparan sin distinguir mayúsculas. */
export function ultimaOferta(
  ofertas: AdminOffer[] | undefined,
  userId: string | null,
  code: string | null,
): AdminOffer | null {
  if (!ofertas || !userId || !code) return null;
  let ultima: AdminOffer | null = null;
  for (const o of ofertas) {
    if (o.userId !== userId || !mismoCodigo(o.addOnCode, code)) continue;
    if (!ultima || Date.parse(o.createdAt) > Date.parse(ultima.createdAt)) ultima = o;
  }
  return ultima;
}

/**
 * Lo que necesita el diálogo «Ofrecer» de un cliente: la oferta es para el dueño, con su teléfono y correo (no los de la
 * empresa). Sin dueño no hay a quién ofrecerle: null.
 */
export function datosParaOfrecer(
  row: Pick<ClientRow, "ownerId" | "name" | "companyId"> & { owner: { phoneNumber: string | null; email: string } | null },
): {
  empresa: string;
  companyId: string | null;
  userId: string;
  telefono: string | null;
  email: string | null;
} | null {
  if (!row.ownerId) return null;
  return {
    empresa: row.name,
    companyId: row.companyId,
    userId: row.ownerId,
    telefono: row.owner?.phoneNumber ?? null,
    email: row.owner?.email ?? null,
  };
}
