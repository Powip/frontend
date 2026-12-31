import type {
  AnticipoItem,
  AnticipoTipo,
  CierreTipo,
  EstadoVisibleCodigo,
  Frecuencia,
  MetodoAbono,
  Pestana,
  ReglasAnticipo,
} from "@/services/anticiposService";

// Textos, cálculos de vista previa y mensajes de WhatsApp del módulo Anticipos.
// Los cálculos reales los hace ms-ventas; aquí solo se repiten para mostrar la vista previa del formulario.

export const money = (v: number | string | null | undefined) =>
  `S/ ${Number(v || 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const round2 = (v: number) => Math.round((Number(v) || 0) * 100) / 100;

const DAY_MS = 86_400_000;
const TZ = "America/Lima";

export function fecha(iso: string | null | undefined, withYear = false) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("es-PE", {
    day: "2-digit",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: TZ,
  });
}
export function fechaHora(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("es-PE", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  });
}
/** yyyy-mm-dd en hora de Lima (para inputs date). */
export function isoDia(d: Date) {
  return new Date(d.getTime() - 5 * 3_600_000).toISOString().slice(0, 10);
}

export const TIPO_LABEL: Record<AnticipoTipo, string> = {
  PRODUCTO: "Producto en stock",
  PREVENTA: "Preventa",
  LIBRE: "Saldo libre",
};
export const TIPO_CHIP: Record<AnticipoTipo, string> = {
  PRODUCTO: "bg-slate-100 text-slate-700",
  PREVENTA: "bg-amber-50 text-amber-700",
  LIBRE: "bg-primary/10 text-primary",
};
export const TIPO_AYUDA: Record<AnticipoTipo, string> = {
  PRODUCTO: "El cliente separa un producto que ya tienes. Se reserva stock según tus reglas.",
  PREVENTA: "Producto que aún no llega. Abona mientras tanto y se le avisa cuando esté disponible.",
  LIBRE: "Ahorra un monto sin producto definido. Lo elige cuando quiera canjear.",
};

export const FREC_DIAS: Record<Exclude<Frecuencia, "LIBRE">, number> = {
  SEMANAL: 7,
  QUINCENAL: 15,
  MENSUAL: 30,
};
export const FREC_LABEL: Record<Frecuencia, string> = {
  SEMANAL: "Semanal",
  QUINCENAL: "Quincenal",
  MENSUAL: "Mensual",
  LIBRE: "Libre",
};
const FREC_PLURAL: Record<Frecuencia, string> = {
  SEMANAL: "semanales",
  QUINCENAL: "quincenales",
  MENSUAL: "mensuales",
  LIBRE: "libres",
};

export const METODO_LABEL: Record<MetodoAbono, string> = {
  EFECTIVO: "Efectivo",
  YAPE: "Yape",
  PLIN: "Plin",
  TRANSFERENCIA: "Transferencia",
  TARJETA_POS: "Tarjeta (POS)",
  PASARELA: "Pasarela",
};
export const METODOS_TIENDA: MetodoAbono[] = [
  "EFECTIVO",
  "YAPE",
  "PLIN",
  "TRANSFERENCIA",
  "TARJETA_POS",
];

export const MOTIVOS_RECHAZO = [
  "No encontramos el pago",
  "Monto no coincide",
  "Captura ilegible",
  "N° de operación incorrecto",
  "Pagó a otra cuenta",
] as const;

export const TABS: Array<{ id: Pestana; label: string; hint?: string }> = [
  {
    id: "activos",
    label: "Activos",
    hint: "Abonando con normalidad. Valida los abonos que reportan desde su link.",
  },
  { id: "riesgo", label: "En riesgo" },
  {
    id: "meta",
    label: "Meta alcanzada",
    hint: "Ya pagaron todo. Convierte en venta para despachar o entregar en tienda.",
  },
  { id: "convertidos", label: "Convertidos", hint: "Ya pasaron a Ventas con su orden." },
  { id: "cerrados", label: "Cerrados", hint: "Cancelados: devueltos o pasados a saldo a favor." },
  { id: "todos", label: "Todos" },
];
export function hintRiesgo(dias: number) {
  return `Sin abonos hace más de ${dias} días o con el plazo vencido. Escríbeles o decide qué hacer.`;
}

export const CHIP_ESTADO: Record<EstadoVisibleCodigo, string> = {
  CONVERTIDO: "bg-emerald-50 text-emerald-700 border-emerald-200",
  SALDO_A_FAVOR: "bg-primary/10 text-primary border-primary/20",
  DEVUELTO: "bg-slate-100 text-slate-600 border-slate-200",
  CONFIRMO_COMPRA: "bg-emerald-50 text-emerald-700 border-emerald-200",
  META_ALCANZADA: "bg-emerald-50 text-emerald-700 border-emerald-200",
  POR_VALIDAR: "bg-amber-50 text-amber-700 border-amber-200",
  VENCIDO: "bg-red-50 text-red-700 border-red-200",
  EN_RIESGO: "bg-red-50 text-red-700 border-red-200",
  ATRASADO: "bg-amber-50 text-amber-700 border-amber-200",
  AL_DIA: "bg-sky-50 text-sky-700 border-sky-200",
};

export function reglaTexto(r: ReglasAnticipo) {
  return {
    precio:
      r.precio === "CONGELADO"
        ? "Precio congelado al crear"
        : "Se cobra el precio del día al convertir",
    stock:
      r.stock === "NO"
        ? "No se reserva stock"
        : r.stock === "PRIMER"
          ? "Reserva de stock desde el primer abono"
          : r.stock === "PCT"
            ? `Reserva de stock al llegar al ${r.stock_pct}% abonado`
            : "El stock se descuenta al convertir",
    desiste:
      r.desiste === "TOTAL"
        ? "Si desiste: se devuelve todo"
        : r.desiste === "PENALIDAD"
          ? `Si desiste: se devuelve con penalidad de ${r.penalidad_pct}%`
          : "Si desiste: queda como saldo a favor",
    vence:
      r.vence === "EXTENDER"
        ? `Si vence: se extiende ${r.ext_dias} días automáticamente`
        : r.vence === "SALDO"
          ? "Si vence: sin abonos se cierra; con abonos decide la tienda y se mantiene la reserva"
          : r.vence === "DEVOLVER"
            ? "Si vence: se devuelve lo abonado"
            : "Si vence: decide la tienda",
    comp:
      r.comprobante === "CONSTANCIA"
        ? "Cada abono: constancia de abono (no tributaria)"
        : "Cada abono: boleta/factura electrónica de anticipo",
  };
}
export function reglaDesisteCorta(r: ReglasAnticipo) {
  return r.desiste === "TOTAL"
    ? "si desiste se devuelve todo"
    : r.desiste === "PENALIDAD"
      ? `si desiste se devuelve con ${r.penalidad_pct}% de penalidad`
      : "si desiste queda como saldo a favor";
}
export const CIERRE_LABEL: Record<CierreTipo, string> = {
  TOTAL: "Devolver todo",
  PENALIDAD: "Devolver con penalidad",
  SALDO: "Saldo a favor",
};

// ---------- Cálculos de vista previa (mismas fórmulas que ms-ventas) ----------

export function calcCuotas(meta: number, n: number): number[] {
  if (!n || n < 1 || meta <= 0) return [];
  const cuota = Math.ceil(round2((meta / n) * 10)) / 10;
  const out: number[] = [];
  for (let i = 0; i < n - 1; i++) out.push(round2(cuota));
  out.push(round2(meta - cuota * (n - 1)));
  return out;
}
export function fechaLimiteSugerida(
  tipo: AnticipoTipo,
  frec: Frecuencia,
  n: number,
  plazoMax: number,
  base = new Date(),
) {
  const dias =
    tipo === "LIBRE" || frec === "LIBRE" || !n
      ? Math.min(60, plazoMax)
      : Math.min(n * FREC_DIAS[frec], plazoMax);
  return new Date(base.getTime() + dias * DAY_MS);
}
export function cronogramaPrevio(frec: Frecuencia, n: number, meta: number, base = new Date()) {
  if (frec === "LIBRE" || !n) return [];
  const dias = FREC_DIAS[frec];
  return calcCuotas(meta, n).map((monto, i) => ({
    numero: i + 1,
    monto,
    fecha: new Date(base.getTime() + i * dias * DAY_MS).toISOString(),
  }));
}
export function planTexto(
  frec: Frecuencia,
  n: number | null | undefined,
  cuota: number | null | undefined,
) {
  if (frec === "LIBRE" || !n) return "Abonos libres";
  return `${n} abonos ${FREC_PLURAL[frec]} de ~${money(cuota)}`;
}
export function calcCancelacion(tipo: CierreTipo, abonado: number, pct: number) {
  const a = round2(abonado);
  if (tipo === "SALDO") return { devuelto: 0, retenido: 0, saldo_a_favor: a };
  if (tipo === "TOTAL") return { devuelto: a, retenido: 0, saldo_a_favor: 0 };
  const retenido = round2((a * (Number(pct) || 0)) / 100);
  return { devuelto: round2(a - retenido), retenido, saldo_a_favor: 0 };
}

// ---------- Personas ----------

export function iniciales(nombre: string | null | undefined) {
  const p = (nombre || "?").trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] || "?") + (p[1]?.[0] || "")).toUpperCase();
}
export function primerNombre(nombre: string | null | undefined) {
  const n = (nombre || "").trim().split(/\s+/)[0] || "";
  return n ? n[0].toUpperCase() + n.slice(1).toLowerCase() : "";
}
export function telefonoBonito(t: string | null | undefined) {
  const d = (t || "").replace(/\D/g, "").replace(/^51(?=\d{9}$)/, "");
  return d.length === 9 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : t || "—";
}
export function waUrl(telefono: string | null | undefined, texto: string) {
  let d = (telefono || "").replace(/\D/g, "");
  if (d.length === 9) d = `51${d}`;
  return `https://wa.me/${d}?text=${encodeURIComponent(texto)}`;
}
export function nuevaClave() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

// ---------- Mensajes de WhatsApp ----------

export function productoTexto(a: Pick<AnticipoItem, "tipo" | "lineas">) {
  if (a.tipo === "LIBRE" || !a.lineas.length) return "tu saldo para compras";
  return a.lineas
    .map((l) => (l.variante_texto ? `${l.nombre} (${l.variante_texto})` : l.nombre))
    .join(" + ");
}
function firma(a: AnticipoItem, tienda: string | null | undefined) {
  const v = primerNombre(a.vendedor.nombre);
  const t = (tienda || "").trim().split(/\s+/)[0] || "";
  return v || t ? `\n\n— ${[v, t].filter(Boolean).join(", ")}` : "";
}

export function msgPlan(a: AnticipoItem, link: string, tienda: string | null | undefined) {
  const n = primerNombre(a.cliente.nombre);
  return (
    `Hola ${n} 👋 Listo tu anticipo en ${tienda || "la tienda"} para ${productoTexto(a)}.\n\n` +
    `Meta: ${money(a.avance.meta)}\nPlan: ${a.plan_texto}\nFecha límite: ${fecha(a.fecha_limite, true)}\n` +
    `Ya abonaste: ${money(a.avance.abonado)}\n\n` +
    `Cada abono tiene su comprobante. Sigue tu avance y abona aquí 👉 ${link}` +
    firma(a, tienda)
  );
}
export function msgRecordatorio(a: AnticipoItem, link: string, tienda: string | null | undefined) {
  const n = primerNombre(a.cliente.nombre);
  const prox = a.proxima_cuota?.monto ?? a.cuota_sugerida ?? a.avance.saldo;
  return (
    `Hola ${n} 👋 Te recordamos tu abono para ${productoTexto(a)}.\n\n` +
    `Llevas ${money(a.avance.abonado)} de ${money(a.avance.meta)} (${a.avance.pct}%). ` +
    `Tu próximo abono sugerido es ${money(Math.min(prox, a.avance.saldo))}.\n\n` +
    `Abona aquí y sube tu captura 👉 ${link}` +
    firma(a, tienda)
  );
}
export function msgComprobante(
  a: AnticipoItem,
  link: string,
  tienda: string | null | undefined,
  abono: { numero: number | null; monto: number; codigo: string | null },
) {
  const n = primerNombre(a.cliente.nombre);
  const cierre = a.avance.completa
    ? "¡Completaste tu meta! 🎉 Confirma tu compra en tu link."
    : `Te faltan ${money(a.avance.saldo)}.`;
  return (
    `Hola ${n}, recibimos tu abono N° ${abono.numero ?? "—"} de ${money(abono.monto)} ✅\n\n` +
    `Comprobante: ${abono.codigo || "—"}\nLlevas ${money(a.avance.abonado)} de ${money(a.avance.meta)} (${a.avance.pct}%). ${cierre}\n\n` +
    `Descárgalo y sigue tu avance 👉 ${link}` +
    firma(a, tienda)
  );
}
export function msgEstadoCuenta(a: AnticipoItem, link: string, tienda: string | null | undefined) {
  const n = primerNombre(a.cliente.nombre);
  return (
    `Hola ${n}, te comparto tu estado de cuenta del anticipo ${a.codigo}: llevas ${money(a.avance.abonado)} de ${money(a.avance.meta)}.\n\n` +
    `Detalle y comprobantes 👉 ${link}` +
    firma(a, tienda)
  );
}

/** Link del cliente: si la API lo trae se usa; si no, se arma con el origen actual. */
export function linkCliente(a: Pick<AnticipoItem, "token"> & { link?: string }) {
  if (a.link) return a.link;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/a/${a.token}`;
}
