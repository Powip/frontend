import type { PauAgente, PauEstado, PauResumen } from "./pauSeguridadService";

export type PauTono = "success" | "info" | "warning" | "error" | "tag";

export const PAU_NOMBRE: Record<PauAgente, string> = {
  interna: "Pau principal",
  crm: "Pau CRM",
};

const ETIQUETA: Record<PauEstado, { label: string; tono: PauTono }> = {
  activa: { label: "Activa", tono: "success" },
  en_prueba: { label: "En prueba gratis", tono: "info" },
  apagada: { label: "Apagada", tono: "tag" },
  sin_consentimiento: { label: "Sin consentimiento firmado", tono: "warning" },
  prueba_vencida: { label: "Prueba terminada", tono: "error" },
};

export function pauEtiqueta(estado: PauEstado) {
  return ETIQUETA[estado];
}

/** Frase simple de qué pasa con esta Pau hoy. */
export function pauExplicacion(r: PauResumen): string {
  switch (r.estado) {
    case "activa":
      return r.agente === "crm"
        ? "Pau CRM está trabajando con tu CRM."
        : "La Pau principal está trabajando con los datos de tu empresa.";
    case "en_prueba": {
      const d = r.prueba?.diasRestantes;
      if (d === null || d === undefined) return "Está en su prueba gratis de 3 días.";
      return d <= 0 ? "Hoy es el último día de la prueba gratis." : `Le quedan ${d} ${d === 1 ? "día" : "días"} de prueba gratis.`;
    }
    case "apagada":
      return r.apagado?.motivo ? `Está apagada: ${r.apagado.motivo}` : "Está apagada y no hace nada.";
    case "sin_consentimiento":
      return "No trabaja hasta que la empresa firme el consentimiento de datos.";
    case "prueba_vencida":
      return "Terminaron los 3 días de prueba gratis. Para seguir, activa el plan de pago.";
  }
}

/**
 * ¿El interruptor puede encenderla? Solo si hay firma y no se acabó la prueba. El apagado global
 * lo quita Powip, no la empresa. Si el apagado cubre a las dos Pau, el interruptor lo quita igual.
 */
export function pauPuedeEncender(r: PauResumen): boolean {
  return r.estado === "apagada" && r.apagado?.nivel === "empresa";
}

export function pauPuedeApagar(r: PauResumen): boolean {
  return r.estado === "activa" || r.estado === "en_prueba";
}

/** Texto corto del resultado del registro. */
export function pauResultadoLabel(resultado: string): { label: string; tono: PauTono } {
  const mapa: Record<string, { label: string; tono: PauTono }> = {
    ejecutada: { label: "Hecho", tono: "success" },
    propuesta: { label: "Esperando confirmar", tono: "info" },
    confirmada: { label: "Confirmado", tono: "success" },
    cancelada: { label: "Cancelado", tono: "tag" },
    negada: { label: "Bloqueado", tono: "error" },
    detectado: { label: "Intento detectado", tono: "warning" },
    error: { label: "Falló", tono: "error" },
    apagado: { label: "Se apagó", tono: "warning" },
    encendido: { label: "Se encendió", tono: "success" },
    permiso: { label: "Permiso cambiado", tono: "info" },
    consentimiento: { label: "Consentimiento", tono: "info" },
    prueba: { label: "Prueba gratis", tono: "info" },
  };
  return mapa[resultado] ?? { label: resultado.replace(/_/g, " "), tono: "tag" };
}

export function pauFecha(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("es-PE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
