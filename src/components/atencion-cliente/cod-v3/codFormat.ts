import { toWhatsAppDigits } from "@/lib/phone";
import type { LeadCod, TipoSeguimiento } from "@/services/codService";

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

export function linkWhatsApp(lead: LeadCod, tienda: string): string | null {
  const numero = toWhatsAppDigits(lead.cliente.telefono);
  if (!numero) return null;
  const productos = lead.items.map((i) => `${i.cantidad} × ${i.nombre}`).join(", ");
  const texto = `Hola ${primerNombre(lead.cliente.nombre)}, te escribimos de ${tienda} por tu pedido ${lead.externo ?? lead.numero}`
    + `${productos ? `: ${productos}` : ""}. Total: ${soles(lead.total)}. ¿Nos confirmas para enviártelo?`;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}
