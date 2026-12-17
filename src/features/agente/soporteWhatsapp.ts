import { SUPPORT_WHATSAPP_URL } from "@/app/configuracion/_components/HelpSection";
import type { AgenteReporte } from "./agenteApi";

/** Número del WhatsApp de soporte: el mismo que usa la Ayuda de Configuración. */
export const SOPORTE_WHATSAPP_NUMERO = new URL(SUPPORT_WHATSAPP_URL).pathname.replace(/\D/g, "");

export interface DatosReporteSoporte {
  reporte: AgenteReporte;
  empresa?: string | null;
  usuario?: string | null;
  email?: string | null;
}

const limpio = (v: string | null | undefined, max: number) =>
  (v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Lo que el agente vio y revisó, hasta 8 líneas cortas. */
function evidencia(lineas: string[] | undefined): string[] {
  const l = (lineas ?? [])
    .map((x) => limpio(x, 240))
    .filter(Boolean)
    .slice(0, 8);
  return l.length ? ["Lo que Pau vio y revisó:", ...l.map((x) => `- ${x}`)] : [];
}

/** Texto que el usuario envía a soporte. Solo datos del reporte, sin montos. */
export function textoReporteSoporte({
  reporte,
  empresa,
  usuario,
  email,
}: DatosReporteSoporte): string {
  const nombre = limpio(usuario, 80);
  const correo = limpio(email, 120);
  const quien = nombre && correo ? `${nombre} (${correo})` : nombre || correo || "No indicado";
  return [
    "Hola, soporte de Powip. Reporto una falla desde Pau, agente IA de Powip.",
    `Reporte: ${limpio(reporte.numero, 20)}${reporte.urgente ? " (URGENTE)" : ""}`,
    `Empresa: ${limpio(empresa, 120) || "No indicada"}`,
    `Usuario: ${quien}`,
    `Pantalla: ${limpio(reporte.pantalla, 120) || "No indicada"}`,
    `Qué falló: ${limpio(reporte.resumen, 1500) || "No indicado"}`,
    ...evidencia(reporte.evidencia),
  ].join("\n");
}

/** Enlace wa.me con el reporte ya escrito. Abrirlo no envía nada: el usuario toca Enviar en WhatsApp. */
export function urlReporteSoporte(datos: DatosReporteSoporte): string {
  return `https://wa.me/${SOPORTE_WHATSAPP_NUMERO}?text=${encodeURIComponent(textoReporteSoporte(datos))}`;
}
