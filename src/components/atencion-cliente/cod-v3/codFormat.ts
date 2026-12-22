import { toWhatsAppDigits } from "@/lib/phone";
import type { TipoSeguimiento } from "@/services/codService";

/** Reglas de texto, tiempo y color de Gestión COD v3. La hora es siempre la de Lima (UTC−5, sin horario de verano). */
const MIN = 60_000;
const LIMA_MS = -5 * 60 * MIN;
const enLima = (fecha: Date) => new Date(fecha.getTime() + LIMA_MS);
const diaLima = (fecha: Date) => Math.floor(enLima(fecha).getTime() / (24 * 60 * MIN));
const dos = (n: number) => String(n).padStart(2, "0");
const horaLima = (fecha: Date) => { const l = enLima(fecha); return `${dos(l.getUTCHours())}:${dos(l.getUTCMinutes())}`; };
const minutosDesde = (iso: string, ahora: Date) => (ahora.getTime() - new Date(iso).getTime()) / MIN;

export const SEGUIMIENTOS: Record<TipoSeguimiento, { icono: string; nombre: string; corto: string }> = {
  tarde: { icono: "📞", nombre: "Llamar más tarde", corto: "Llamar más tarde" },
  dia: { icono: "📅", nombre: "Llamar otro día", corto: "Llamar otro día" },
  pago: { icono: "💰", nombre: "Seguimiento de pago", corto: "pago" },
};

const CANALES: Record<string, string> = {
  shopify_cod: "Shopify COD", shopify: "Shopify", flujos_cod: "Flujos COD", flujos: "Flujos", yavendio: "YaVendió", yavendio_cod: "YaVendió COD",
  google_sheets: "Google Sheets", google_sheets_cod: "Google Sheets COD", cod: "COD", web: "Web",
};
export const nombreCanal = (canal: string | null) => (canal ? CANALES[canal] ?? canal.replace(/_/g, " ") : "Sin canal");

export const soles = (n: number) => `S/ ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function iniciales(nombre: string) {
  const partes = nombre.trim().split(/\s+/);
  return (partes.length > 1 ? partes[0][0] + partes[1][0] : nombre.trim().slice(0, 2)).toUpperCase();
}
export const primerNombre = (nombre: string) => nombre.trim().split(/\s+/)[0];

export function antiguedad(iso: string, ahora: Date) {
  const min = minutosDesde(iso, ahora);
  if (min < 60) return `${Math.max(1, Math.floor(min))} min`;
  const horas = Math.floor(min / 60);
  return horas < 24 ? `${horas} h` : `${Math.floor(horas / 24)} d ${horas % 24} h`;
}

export function tonoAntiguedad(iso: string, ahora: Date): "ok" | "ambar" | "naranja" | "rojo" {
  const horas = minutosDesde(iso, ahora) / 60;
  if (horas < 24) return "ok";
  if (horas < 72) return "ambar";
  return horas < 144 ? "naranja" : "rojo";
}

export function relativoSeguimiento(venceAt: string, ahora: Date): { texto: string; tono: "vencido" | "pronto" | "luego" } {
  const vence = new Date(venceAt);
  const min = Math.round((vence.getTime() - ahora.getTime()) / MIN);
  if (min < 0) {
    const pasado = -min < 60 ? `${-min} min` : -min < 24 * 60 ? `${Math.floor(-min / 60)} h` : `${Math.floor(-min / 1440)} d`;
    return { texto: `Vencido hace ${pasado}`, tono: "vencido" };
  }
  if (min <= 15) return { texto: `Ahora · en ${min} min`, tono: "pronto" };
  if (min < 60) return { texto: `en ${min} min`, tono: "pronto" };
  const dias = diaLima(vence) - diaLima(ahora);
  const l = enLima(vence);
  const dia = dias === 0 ? "Hoy" : dias === 1 ? "Mañana" : `${dos(l.getUTCDate())}/${dos(l.getUTCMonth() + 1)}`;
  return { texto: `${dia} ${horaLima(vence)}`, tono: "luego" };
}

export type GrupoAgenda = "vencidos" | "hoy" | "luego";
export const GRUPOS_AGENDA: Record<GrupoAgenda, string> = { vencidos: "⏰ Vencidos · llámalos primero", hoy: "Hoy", luego: "Mañana y después" };
export function grupoAgenda(venceAt: string, ahora: Date): GrupoAgenda {
  const vence = new Date(venceAt);
  if (vence < ahora) return "vencidos";
  return diaLima(vence) === diaLima(ahora) ? "hoy" : "luego";
}

export function minutosParaReasignar(reasignaAt: string | null, ahora: Date): number | null {
  return reasignaAt ? Math.max(0, Math.ceil(-minutosDesde(reasignaAt, ahora))) : null;
}

/** Valor de un `datetime-local` leído como hora de Lima, esté donde esté la computadora. */
export function fechaLimaISO(valor: string): string | null {
  const fecha = new Date(`${valor}:00-05:00`);
  return valor && !Number.isNaN(fecha.getTime()) ? fecha.toISOString() : null;
}
/** Una fecha como valor de `datetime-local`, en hora de Lima. */
export const valorFechaLima = (fecha: Date) => enLima(fecha).toISOString().slice(0, 16);

/** «22/12 19:00», en hora de Lima. */
export function fechaHora(iso: string) {
  const fecha = new Date(iso), l = enLima(fecha);
  return `${dos(l.getUTCDate())}/${dos(l.getUTCMonth() + 1)} ${horaLima(fecha)}`;
}

/** «22/12/2026» y «19:00» por separado, en hora de Lima. */
export function fechaYHora(iso: string) {
  const fecha = new Date(iso), l = enLima(fecha);
  return { fecha: `${dos(l.getUTCDate())}/${dos(l.getUTCMonth() + 1)}/${l.getUTCFullYear()}`, hora: horaLima(fecha) };
}

/** Atajos de «¿cuándo?». Uno que ya pasó (Hoy 7 p. m. a las 8) no se ofrece. */
export function atajosSeguimiento(tipo: TipoSeguimiento, ahora: Date): { nombre: string; venceAt: string }[] {
  const en = (min: number) => new Date(ahora.getTime() + min * MIN);
  const aLas = (dias: number, hora: number) => new Date((diaLima(ahora) + dias) * 24 * 60 * MIN + hora * 60 * MIN - LIMA_MS);
  const opciones: Record<TipoSeguimiento, [string, Date][]> = {
    tarde: [["En 30 min", en(30)], ["En 1 h", en(60)], ["En 2 h", en(120)], ["Hoy 7 p. m.", aLas(0, 19)]],
    dia: [["Mañana 10 a. m.", aLas(1, 10)], ["Mañana 4 p. m.", aLas(1, 16)], ["Pasado mañana 10 a. m.", aLas(2, 10)]],
    pago: [["En 1 h", en(60)], ["En 3 h", en(180)], ["Hoy 7 p. m.", aLas(0, 19)], ["Mañana 10 a. m.", aLas(1, 10)]],
  };
  return opciones[tipo].filter(([, fecha]) => fecha > ahora).map(([nombre, fecha]) => ({ nombre, venceAt: fecha.toISOString() }));
}

const enlace = (telefono: string | null, texto: string) => {
  const numero = toWhatsAppDigits(telefono);
  return numero ? `https://wa.me/${numero}?text=${encodeURIComponent(texto)}` : null;
};
export interface DatosWhatsApp {
  numero: string; externo: string | null; total: number; cliente: { nombre: string; telefono: string | null }; items: { nombre: string; cantidad: number }[];
}
export function linkWhatsApp(lead: DatosWhatsApp, tienda: string): string | null {
  const productos = lead.items.map((i) => `${i.cantidad} × ${i.nombre}`).join(", ");
  return enlace(lead.cliente.telefono, `Hola ${primerNombre(lead.cliente.nombre)}, te escribimos de ${tienda} por tu pedido ${lead.externo ?? lead.numero}`
    + `${productos ? `: ${productos}` : ""}. Total: ${soles(lead.total)}. ¿Nos confirmas para enviártelo?`);
}
export function linkRecordatorioPago(lead: DatosWhatsApp, tienda: string, falta: number): string | null {
  return enlace(lead.cliente.telefono, `Hola ${primerNombre(lead.cliente.nombre)}, te escribimos de ${tienda}. Para enviar tu pedido ${lead.externo ?? lead.numero} `
    + `${falta > 0 ? `nos falta tu adelanto de ${soles(falta)}` : "nos falta la captura de tu pago"}. Cuando lo hagas, mándanos la captura por aquí. ¡Gracias!`);
}

/** Estado de un pedido como se lee: «EN_ENVIO» → «En envío». */
export const estadoPedido = (estado: string) => {
  const texto = estado.toLowerCase().replace(/_/g, " ").replace("envio", "envío").replace("guia", "guía");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};
