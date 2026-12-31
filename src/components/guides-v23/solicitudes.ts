import type { AccionSolicitud, DestinoSolicitud, EstadoSolicitud, MetodoDestino, Solicitud, SolicitudContexto, TipoSolicitud } from "@/services/solicitudesService";
import { agenciaParaCliente } from "./agenciaParaCliente";
import type { Tono } from "./piezas";

// FEAT-43 T4 — textos y reglas de las solicitudes de cambio, sin pantalla.

export const TIPOS: Record<TipoSolicitud, { titulo: string; nota: string }> = {
  destino: { titulo: "📍 Destino equivocado", nota: "Va a otra ciudad o agencia" },
  contacto: { titulo: "👤 Segundo contacto", nota: "Otra persona lo puede recoger o recibir" },
  clave: { titulo: "🔑 Clave errada o bloqueada", nota: "Se cambia en Shalom Pro" },
};
export const TIPOS_ORDEN: TipoSolicitud[] = ["destino", "contacto", "clave"];
export const ESTADOS: Record<EstadoSolicitud, { titulo: string; tono: Tono }> = {
  revision: { titulo: "Por revisar", tono: "rojo" },
  en_curso: { titulo: "En proceso", tono: "azul" },
  retorno: { titulo: "Esperando el retorno", tono: "naranja" },
  resuelta: { titulo: "Hecho", tono: "verde" },
  rechazada: { titulo: "No procede", tono: "gris" },
};
export const abierta = (s: Pick<Solicitud, "estado">) => s.estado === "revision" || s.estado === "en_curso" || s.estado === "retorno";

/** Regla de Shalom: 4 dígitos distintos y sin secuencias (la misma de ms-ventas). */
export const claveValida = (clave: string) =>
  /^\d{4}$/.test(clave) && new Set(clave).size === 4 && !"0123456789".includes(clave) && !"9876543210".includes(clave);

/** De quién es la agencia elegida; «otra» se escribe a mano. */
export type AgenciaDe = "shalom" | "olva" | "otra";
export const courierDeAgencias = (courier?: string | null): "shalom" | "olva" | null =>
  /^\s*shalom\b/i.test(courier ?? "") ? "shalom" : /^\s*olva\b/i.test(courier ?? "") ? "olva" : null;
/** Agencia de Shalom u Olva escrita a mano como dirección o agencia («AGENCIA SHALOM MAZUKO»). */
export const agenciaEscrita = (texto?: string | null): "shalom" | "olva" | null =>
  /\bshalom\b/i.test(texto ?? "") ? "shalom" : /\bolva\b/i.test(texto ?? "") ? "olva" : null;

export const lugar = (d?: DestinoSolicitud | null) =>
  d ? [d.agency || d.address, d.district, d.province !== d.district ? d.province : null].filter(Boolean).join(", ") || "Sin destino" : "Sin destino";

export function resumenSolicitud(s: Solicitud): string {
  if (s.tipo === "destino") return `${lugar(s.datos.antes)} → ${lugar(s.datos.destino)}`;
  if (s.tipo === "contacto" && s.datos.contacto) {
    const c = s.datos.contacto;
    return `También lo recoge ${c.nombre}, DNI ${c.dni}${c.telefono ? `, ${c.telefono}` : ""}`;
  }
  const problema = s.datos.problema ? `Clave ${s.datos.problema}` : "Cambiar la clave de recojo";
  return s.tracking ? `${problema} · Guía ${s.tracking}` : problema;
}

export const puede = (s: Solicitud, accion: AccionSolicitud) => s.acciones.includes(accion);

/** Guía y código que da Shalom (la misma regla de ms-ventas). */
export const trackingValido = (t: string) => /^\d{8,20}$/.test(t);
export const codigoValido = (c: string) => /^[A-Z0-9]{4}$/.test(c);
/** «» = sin costo; `null` = mal escrito. */
export const leerCosto = (texto: string): number | undefined | null => {
  const t = texto.trim();
  if (!t) return undefined;
  return /^\d{1,5}([.,]\d{1,2})?$/.test(t) ? Number(t.replace(",", ".")) : null;
};
export const revisarClaveNueva = (clave: string) =>
  !clave ? "Registra la clave nueva." : claveValida(clave) ? "" : "La clave tiene 4 dígitos, sin secuencias ni repetidos.";

export const METODOS: Record<MetodoDestino, string> = {
  reenvia: "El courier lo reenvía a la correcta",
  retorna: "Retorna y sale otra vez",
  recoge: "El cliente lo recoge ahí",
};
/** Qué acción cierra la solicitud al marcar «Ya se hizo». */
export function accionHecha(s: Solicitud, metodo: MetodoDestino): AccionSolicitud | null {
  const opciones: AccionSolicitud[] =
    s.tipo === "contacto" ? ["agregado"]
    : s.tipo === "clave" ? ["clave_cambiada"]
    : metodo === "retorna" ? ["recibido", "guardar"]
    : metodo === "recoge" ? ["dejar"]
    : ["reenviado", "corregir", "llego"];
  return opciones.find((a) => puede(s, a)) ?? null;
}
/** Por qué no se puede pedir el cambio de clave; vacío si se puede. */
export const motivoSinClave = (ctx: Pick<SolicitudContexto, "claveVigente" | "alInstante" | "courier">) =>
  ctx.claveVigente ? ""
  : ctx.courier && courierDeAgencias(ctx.courier) !== "shalom" ? "La clave de recojo es solo de los envíos por Shalom."
  : ctx.alInstante ? "Todavía no tiene clave: se crea al registrar el envío en Shalom."
  : "El pedido no tiene una guía de Shalom vigente con clave.";

/**
 * Mensaje al cliente después del cambio. La clave va solo si no debe nada (`clave`); si debe, se le dice cuándo le llega.
 */
export function mensajeCambio(s: Solicitud, clave: string | null, saldo: string | null): string {
  const nombre = s.cliente?.trim().split(/\s+/)[0];
  const hola = nombre ? `Hola ${nombre}` : "Hola";
  const ahora = s.cambio?.ahora;
  const donde = agenciaParaCliente(ahora?.agencia);
  const espera = saldo ? `apenas validemos tu saldo de ${saldo}` : "apenas validemos tu pago";
  const guia = ahora?.tracking ?? s.tracking;
  if (s.tipo === "clave")
    return `${hola}, actualizamos la clave de tu pedido ${s.orderNumber}. ${clave
      ? `Tu nueva clave de recojo es ${clave}${guia ? `, guía ${guia}` : ""}. La anterior ya no funciona. Recógelo en ${donde} con tu DNI.`
      : `Te la enviamos ${espera}.`}`;
  return `${hola}, corregimos el destino de tu pedido ${s.orderNumber}. Ahora va a ${donde}. Tu número de guía es ${guia ?? "—"}, código ${ahora?.codigo ?? "—"}${
    clave ? `, y tu clave de recojo es ${clave}.` : `. Tu clave te la enviamos ${espera}.`}`;
}

type PedidoSalida = {
  status: string;
  guideNumber?: string | null;
  externalTrackingNumber?: string | null;
  courier?: string | null;
  shalomAgencyId?: string | null;
  deliverySnapshot?: { type?: string | null; agency?: string | null; address?: string | null } | null;
};
const YA_SALIO = new Set(["ASIGNADO_A_GUIA", "EN_ENVIO", "DESPACHADO", "EN_RETORNO", "DEVUELTO_POR_RESOLVER", "ENTREGADO", "ANULADO"]);
const LO_TIENE_SHALOM = new Set(["EN_ORIGEN", "EN_TRANSITO", "EN_DESTINO", "EN_REPARTO"]);
const LO_TIENE_OLVA = new Set(["IN_TRANSIT", "OUT_FOR_DELIVERY", "READY_FOR_PICKUP", "INCIDENT"]);
/**
 * Ya no admite cambios (la misma regla de ms-ventas): anulado, o entregado de verdad. Un «Entregado» que el courier
 * todavía tiene en camino o en la agencia sigue abierto hasta que lo recojan.
 */
export const pedidoCerrado = (o: { status: string; shalomStatus?: string | null; olvaStatus?: string | null }) =>
  o.status === "ANULADO" || (o.status === "ENTREGADO" && !LO_TIENE_SHALOM.has(o.shalomStatus ?? "") && !LO_TIENE_OLVA.has(o.olvaStatus ?? ""));
/** Con guía o registro en un courier: sus datos ya no se corrigen sin el administrador. */
export const yaSalio = (o: PedidoSalida) => YA_SALIO.has(o.status) || !!o.guideNumber?.trim() || !!o.externalTrackingNumber?.trim();

/** Shalom en agencia, pero con la agencia escrita como texto: devuelve ese texto. `undefined` (sin el dato) no avisa. */
export function faltaElegirAgencia(o: PedidoSalida): string | null {
  if (yaSalio(o) || o.shalomAgencyId !== null || o.deliverySnapshot?.type !== "AGENCY" || !/shalom/i.test(o.courier ?? "")) return null;
  return o.deliverySnapshot.agency?.trim() || o.deliverySnapshot.address?.trim() || "Sin agencia";
}
