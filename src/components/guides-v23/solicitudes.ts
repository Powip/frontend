import type { AccionSolicitud, DestinoSolicitud, EstadoSolicitud, Solicitud, TipoSolicitud } from "@/services/solicitudesService";
import type { Tono } from "./piezas";

// FEAT-43 T4 — textos y reglas de las solicitudes de cambio, sin pantalla.

export const TIPOS: Record<TipoSolicitud, { titulo: string; nota: string }> = {
  destino: { titulo: "📍 Destino equivocado", nota: "Va a otra ciudad o agencia" },
  contacto: { titulo: "👤 Segundo contacto", nota: "Otra persona lo puede recoger o recibir" },
  clave: { titulo: "🔑 Clave de Shalom errada", nota: "La clave no funciona o se registró mal" },
};
export const TIPOS_ORDEN: TipoSolicitud[] = ["destino", "contacto", "clave"];
export const ESTADOS: Record<EstadoSolicitud, { titulo: string; tono: Tono }> = {
  revision: { titulo: "Por revisar", tono: "rojo" },
  en_curso: { titulo: "Reenvío pedido al courier", tono: "azul" },
  retorno: { titulo: "Esperando el retorno", tono: "naranja" },
  resuelta: { titulo: "Corregido", tono: "verde" },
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
  return "Cambiar la clave de recojo";
}

export const puede = (s: Solicitud, accion: AccionSolicitud) => s.acciones.includes(accion);

type PedidoSalida = {
  status: string;
  guideNumber?: string | null;
  externalTrackingNumber?: string | null;
  courier?: string | null;
  shalomAgencyId?: string | null;
  deliverySnapshot?: { type?: string | null; agency?: string | null; address?: string | null } | null;
};
const YA_SALIO = new Set(["ASIGNADO_A_GUIA", "EN_ENVIO", "DESPACHADO", "ENTREGADO", "ANULADO"]);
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
