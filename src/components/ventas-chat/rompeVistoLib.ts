import type { RvPhase, RvSender } from "@/types/crmRompeVisto";

/** Textos de «Quién lo envía» (mockup v16, WHO16). */
export const RV_SENDER_LABEL: Record<RvSender, string> = {
  seller: "La vendedora asignada lo envía (si el chat es de Pau, lo envía Pau)",
  auto: "Pau lo envía siempre (o plantilla si no hay Pau)",
  suggest: "Pau lo sugiere y la vendedora aprueba",
};

export const RV_MAX_STEPS = 3;
export const RV_PLACEHOLDERS = "{nombre}, {producto}, {precio}, {envio}, {regalo}, {vigencia}";

export const RV_KIND_ICON: Record<string, string> = { photo: "🖼️", video: "🎬", audio: "🎤", pdf: "📄" };
export const RV_KIND_LABEL: Record<string, string> = { photo: "Foto", video: "Video", audio: "Audio", pdf: "PDF" };

const money = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

/** Igual que `renderRv` de ms-crm: llena las variables del mensaje. */
export function renderRvText(
  template: string,
  v: { customerName: string | null; productName: string; price: number; freeShipping: boolean; giftName: string | null; validHours: number },
): string {
  const first = (v.customerName ?? "").trim().split(/\s+/)[0] || "";
  return template
    .replace(/\{nombre\}/g, first)
    .replace(/\{producto\}/g, v.productName)
    .replace(/\{precio\}/g, money(v.price))
    .replace(/\{envio\}/g, v.freeShipping ? " + envío gratis" : "")
    .replace(/\{regalo\}/g, v.giftName ? ` + de regalo ${v.giftName}` : "")
    .replace(/\{vigencia\}/g, String(v.validHours))
    .replace(/ {2,}/g, " ")
    .trim();
}

export function rvOfferText(price: number, freeShipping: boolean, giftName: string | null): string {
  return `S/ ${money(price)}${freeShipping ? " + envío gratis" : ""}${giftName ? ` + regalo ${giftName}` : ""}`;
}

/** «Hoy 22:52», «Mañana 10:00» o «En 3 días · 10:00». */
export function rvWhen(iso: string | null, now = new Date()): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const hh = d.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false });
  const day = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
  const diff = Math.round((day(d) - day(now)) / 86_400_000);
  if (diff <= 0) return `Hoy ${hh}`;
  if (diff === 1) return `Mañana ${hh}`;
  return `En ${diff} días · ${hh}`;
}

export function rvPhaseText(phase: RvPhase, dueAt: string | null, lateMinutes: number): string {
  switch (phase) {
    case "due":
      return "Toca ahora";
    case "late":
      return `Atrasado ${lateMinutes} min`;
    case "paused":
      return "Pausado";
    case "replied":
      return "El cliente respondió: se detuvo";
    case "done":
      return "Ya salieron todos";
    default:
      return `Sale ${rvWhen(dueAt)}`;
  }
}

export const rvIsDue = (phase: RvPhase) => phase === "due" || phase === "late";

export interface RvStepDraft {
  afterHours: number;
  price: number;
  minPrice: number | null;
  validHours: number;
  message: string;
}

/** Igual que `stepsError` de ms-crm: cada descuento más barato y más tarde que el anterior. */
export function rvStepsError(steps: RvStepDraft[], basePrice: number | null, canLowerPrice: boolean): string | null {
  if (steps.length > RV_MAX_STEPS) return `Máximo ${RV_MAX_STEPS} descuentos por producto.`;
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    const n = i + 1;
    if (!Number.isInteger(s.afterHours) || s.afterHours < 1 || s.afterHours > 168) return `Descuento ${n}: «Después de» va de 1 a 168 horas.`;
    if (!Number.isInteger(s.validHours) || s.validHours < 1 || s.validHours > 72) return `Descuento ${n}: la vigencia va de 1 a 72 horas.`;
    if (!(s.price > 0)) return `Descuento ${n}: el precio debe ser mayor que 0.`;
    const prev = i ? steps[i - 1].price : basePrice;
    if (prev !== null && s.price >= prev) return `Descuento ${n}: el precio debe ser menor que S/ ${money(prev)}.`;
    if (i && s.afterHours <= steps[i - 1].afterHours) return `Descuento ${n}: debe salir después del descuento ${i}.`;
    if (canLowerPrice && s.minPrice != null && (!(s.minPrice > 0) || s.minPrice > s.price)) {
      return `Descuento ${n}: el precio mínimo debe estar entre 0 y S/ ${money(s.price)}.`;
    }
    const msg = s.message.trim();
    if (!msg) return `Descuento ${n}: escribe el mensaje.`;
    if (msg.length > 1000) return `Descuento ${n}: el mensaje pasa de 1000 caracteres.`;
  }
  return null;
}

/** Mensajes de ejemplo del mockup para cada nuevo descuento. */
export const RV_DEFAULT_MESSAGES = [
  "Hola {nombre} 👋 Solo por hoy te dejo {producto} a S/ {precio}{envio}{regalo}. La oferta vence en {vigencia} h. ¿Te lo separo?",
  "{nombre}, última oportunidad: {producto} a S/ {precio}{envio}{regalo}. Vence en {vigencia} h 🙌",
  "{nombre}, te guardé {producto} a S/ {precio}{envio}{regalo}. Es el mejor precio que puedo darte. ¿Lo cerramos?",
];
