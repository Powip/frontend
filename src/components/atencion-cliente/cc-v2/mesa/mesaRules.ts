import type { MesaGrupo, MesaItem } from "@/services/atencionClienteService";

export type MesaTono = "red" | "green" | "amber" | "info" | "neutral" | "err";

/** Título, subtítulo y color de cada grupo (capítulo 22 del documento v16). */
export function grupoMeta(grupo: MesaGrupo, horas: number): { titulo: string; sub: string; tono: MesaTono } {
  switch (grupo) {
    case "llamar":
      return { titulo: "Llamar ahora", sub: `No pagó el adelanto en ${horas} h o Pau la derivó`, tono: "red" };
    case "listo":
      return { titulo: "Listos para confirmar", sub: "Pagó el adelanto · falta revisar datos", tono: "green" };
    case "val":
      return { titulo: "Pago por validar", sub: "Subió comprobante · lo valida Finanzas", tono: "amber" };
    case "agenda":
      return { titulo: "Rellamadas agendadas", sub: "Con hora acordada", tono: "info" };
    case "pau":
      return { titulo: "Pau esperando el adelanto", sub: "Pau ya lo pidió por WhatsApp", tono: "neutral" };
    case "nc":
      return { titulo: "No contesta", sub: "3 intentos → se anula o queda en seguimiento", tono: "err" };
  }
}

export const TONO_PILL: Record<MesaTono, string> = {
  red: "bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300",
  green: "bg-green-100 text-green-700 dark:bg-green-950/50 dark:text-green-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
  info: "bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300",
  neutral: "bg-gray-100 text-gray-700 dark:bg-slate-800 dark:text-slate-300",
  err: "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300",
};

/** Monto del adelanto que pide la tienda (0 = la tienda no lo pide). */
export function adelantoRequerido(policy: { depositEnabled?: boolean; depositAmount?: number } | null | undefined): number {
  if (!policy?.depositEnabled) return 0;
  const monto = Number(policy.depositAmount);
  return Number.isFinite(monto) && monto > 0 ? monto : 0;
}

/**
 * Regla de confirmación del capítulo 22: datos completos, envío listo y adelanto cubierto.
 * `adelanto_ok` = la tienda no pide adelanto o lo pagado (validado) alcanza lo pedido.
 */
export function faltaParaConfirmar(item: Pick<MesaItem, "faltan" | "adelanto">, requerido: number): string[] {
  const falta = [...item.faltan];
  if (!adelantoOk(item, requerido)) falta.push("adelanto");
  return falta;
}

export function adelantoOk(item: Pick<MesaItem, "adelanto">, requerido: number): boolean {
  if (requerido <= 0) return true;
  return item.adelanto.estado === "pagado" && item.adelanto.monto + 0.005 >= requerido;
}

export const soles = (n: number) => `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const primerNombre = (nombre?: string | null) => (nombre ?? "").trim().split(/\s+/)[0] || "";

/** Respuestas rápidas de la Mesa (textos de fábrica del mockup; se editan antes de enviar). */
export type RespuestaRapida = "adel" | "link" | "datos" | "agen" | "5min" | "ult";

export const RESPUESTAS_RAPIDAS: { key: RespuestaRapida; label: string }[] = [
  { key: "adel", label: "Pedir adelanto" },
  { key: "link", label: "Reenviar link" },
  { key: "datos", label: "Pedir DNI y dirección" },
  { key: "agen", label: "Agencias Shalom" },
  { key: "5min", label: "Te llamo en 5 min" },
  { key: "ult", label: "Último aviso hoy" },
];

export function textoRespuesta(
  key: RespuestaRapida,
  ctx: { nombre: string; pedido: string; adelanto: number; agencia?: string | null },
): string {
  const n = ctx.nombre ? ` ${ctx.nombre}` : "";
  const monto = soles(ctx.adelanto);
  switch (key) {
    case "adel":
      return `Hola${n} 😊 Para despachar hoy tu pedido ${ctx.pedido} solo falta el adelanto de ${monto}. El resto lo pagas al recibir. ¿Te envío el link de Yape?`;
    case "link":
      // Sin link por pedido todavía (Yape On Demand / POWIP Pay): la caller pega el link antes de enviar.
      return `Aquí tu link para pagar el adelanto de ${monto} con Yape o tarjeta: `;
    case "datos":
      return `${ctx.nombre || "Hola"}, para registrar tu envío me confirmas tu DNI, departamento, provincia, distrito y una referencia de tu dirección 📍`;
    case "agen":
      return ctx.agencia
        ? `Tu pedido irá a la agencia ${ctx.agencia}. ¿Te queda bien o prefieres otra agencia Shalom?`
        : "¿En qué distrito recoges tu pedido? Te busco la agencia Shalom más cercana.";
    case "5min":
      return `Hola${n}, te llamo en 5 minutos para confirmar tu pedido 📞`;
    case "ult":
      return `${ctx.nombre || "Hola"}, tu pedido ${ctx.pedido} se libera hoy si no recibimos el adelanto de ${monto}. ¿Lo separamos?`;
  }
}

/** Últimos 9 dígitos del teléfono (celular peruano) para buscar el chat en la Bandeja. */
export function telefonoBusqueda(phone?: string | null): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length > 9 ? digits.slice(-9) : digits;
}

/** El primero del grupo más prioritario (los items ya vienen ordenados del servidor). */
export function siguienteSeleccion(items: MesaItem[], actual: string | null, excluir?: string | null): string | null {
  const visibles = items.filter((i) => i.order.id !== excluir);
  if (actual && actual !== excluir && visibles.some((i) => i.order.id === actual)) return actual;
  return visibles[0]?.order.id ?? null;
}
