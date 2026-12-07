import type {
  CampanaMetrica,
  ComisionTipo,
  EquipoArea,
  EquipoFuncion,
  EquipoMetrica,
  EstadoMeta,
  MiembroResumen,
} from "@/services/equipoService";

export const METRICAS: EquipoMetrica[] = [
  "pedidos",
  "facturacion",
  "unidades",
  "upsell",
  "confirmaciones",
  "devoluciones",
];

export const METRICA_LABEL: Record<CampanaMetrica, string> = {
  pedidos: "Pedidos vendidos",
  facturacion: "Facturación total S/",
  unidades: "Unidades vendidas",
  upsell: "Upsell",
  confirmaciones: "Confirmaciones call",
  devoluciones: "Devoluciones (máximo)",
  despachos: "Despachos (total del equipo)",
};

export const METRICA_CORTA: Record<CampanaMetrica, string> = {
  pedidos: "pedidos",
  facturacion: "S/",
  unidades: "unidades",
  upsell: "upsell",
  confirmaciones: "confirmaciones",
  devoluciones: "devoluciones",
  despachos: "despachos",
};

export const AREA_LABEL: Record<EquipoArea, string> = {
  ventas: "Ventas",
  call: "Call",
  operaciones: "Operaciones",
};

export const FUNCIONES: Array<{ id: EquipoFuncion; nombre: string; detalle: string }> = [
  { id: "venta_organica", nombre: "Venta orgánica", detalle: "Registra pedidos manualmente" },
  { id: "upsell", nombre: "Upsell", detalle: "Agrega upsell al confirmar pedidos" },
  {
    id: "confirmacion_call",
    nombre: "Confirmación call",
    detalle: "Confirma pedidos de Shopify por llamada",
  },
  { id: "despacho", nombre: "Despacho", detalle: "Prepara y despacha pedidos" },
  { id: "gestion_guias", nombre: "Gestión de guías", detalle: "Arma y cierra guías de courier" },
];

export const COMISION_TIPOS: Array<{ id: ComisionTipo; nombre: string; unidad: "%" | "S/" }> = [
  { id: "pct_ventas", nombre: "% de ventas", unidad: "%" },
  { id: "monto_pedido", nombre: "Monto por pedido", unidad: "S/" },
  { id: "pct_upsell", nombre: "% del upsell", unidad: "%" },
  { id: "monto_confirmacion", nombre: "Monto por confirmación", unidad: "S/" },
];

export const ESTADO_META: Record<
  EstadoMeta,
  { label: string; variant: "success" | "info" | "warning" | "error" | "outline" }
> = {
  completada: { label: "Completada", variant: "success" },
  en_ruta: { label: "En ruta", variant: "info" },
  atencion: { label: "Atención", variant: "warning" },
  en_riesgo: { label: "En riesgo", variant: "error" },
  sin_meta: { label: "Sin meta", variant: "outline" },
};

const soles = new Intl.NumberFormat("es-PE", {
  style: "currency",
  currency: "PEN",
  minimumFractionDigits: 2,
});
const entero = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 1 });

export const formatSoles = (valor: number | null | undefined) => soles.format(valor ?? 0);

export const formatNumero = (valor: number | null | undefined) => entero.format(valor ?? 0);

/** Valor de una métrica con su unidad («S/ 1 200,00» o «12»). */
export const formatMetrica = (metrica: CampanaMetrica, valor: number | null | undefined) =>
  metrica === "facturacion" ? formatSoles(valor) : formatNumero(valor);

export const formatPct = (valor: number | null | undefined) =>
  valor === null || valor === undefined ? "—" : `${formatNumero(valor)} %`;

/** Periodo AAAA-MM de una fecha AAAA-MM-DD (o de hoy en Lima). */
export const periodoDe = (dia: string) => dia.slice(0, 7);

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];

export const formatPeriodo = (periodo: string) => {
  const [anio, mes] = periodo.split("-");
  return `${MESES[Number(mes) - 1] ?? mes} ${anio}`;
};

export const formatDia = (dia: string) => {
  const [, mes, d] = dia.split("-");
  return `${Number(d)} ${MESES[Number(mes) - 1] ?? mes}`;
};

export const iniciales = (nombre: string) =>
  nombre
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0]?.toUpperCase() ?? "")
    .join("") || "?";

/** Comparación del día contra ayer en la métrica principal: «+2», «-1» o «=». */
export const comparaHoyAyer = (m: Pick<MiembroResumen, "hoy" | "ayer" | "metricaPrincipal">) => {
  const clave = m.metricaPrincipal;
  const diff = Math.round((m.hoy[clave] - m.ayer[clave]) * 100) / 100;
  if (diff === 0) return { texto: "=", tono: "igual" as const };
  return {
    texto: `${diff > 0 ? "+" : ""}${formatMetrica(clave, diff)}`,
    tono: diff > 0 ? ("sube" as const) : ("baja" as const),
  };
};

/**
 * Nombre visible de quien hizo un cambio o envió una nota. ms-ventas guarda el correo del token;
 * se muestra el nombre si la persona está en la lista y nunca el correo a secas.
 */
export function autorTexto(valor: string | null | undefined, personas: PersonaEmpresa[] = []) {
  if (!valor) return "Administrador";
  const p = personas.find((x) => x.email === valor || x.userId === valor);
  if (p) return p.nombre;
  return valor.includes("@") ? "Administrador" : valor;
}

/** Persona de la empresa tal como la entrega ms-auth (/auth/company/:id/users). */
export interface PersonaEmpresa {
  userId: string;
  nombre: string;
  email: string | null;
  rol: string | null;
  activo: boolean;
}

type UsuarioAuth = {
  id?: string;
  name?: string | null;
  surname?: string | null;
  email?: string | null;
  roleName?: string | null;
  role?: { name?: string | null } | null;
  status?: boolean;
  isActive?: boolean;
};

/** Normaliza la lista de ms-auth: `roleName` (respuesta actual) o `role.name` (interfaz IUser). */
export function personasDeUsuarios(usuarios: UsuarioAuth[]): PersonaEmpresa[] {
  return usuarios
    .filter((u): u is UsuarioAuth & { id: string } => typeof u.id === "string" && u.id.length > 0)
    .map((u) => ({
      userId: u.id,
      nombre: [u.name, u.surname].filter(Boolean).join(" ").trim() || u.email || u.id,
      email: u.email ?? null,
      rol: u.roleName ?? u.role?.name ?? null,
      activo: u.isActive !== false && u.status !== false,
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

/** Área de trabajo según el rol de ms-auth (misma tabla que ms-ventas `AREA_POR_ROL`). */
export function areaDeRol(rol: string | null | undefined): EquipoArea | null {
  const clave = (rol ?? "").trim().toUpperCase();
  if (["VENTAS", "VENDEDOR", "VENDEDORA"].includes(clave)) return "ventas";
  if (["AGENTES", "CALL", "CALLCENTER"].includes(clave)) return "call";
  if (["ALMACEN", "OPERACIONES", "LOGISTICA", "DESPACHO"].includes(clave)) return "operaciones";
  return null;
}

/** CSV del resumen del equipo (botón «Exportar»): una fila por colaborador, separador «;» para Excel en español. */
export function resumenACsv(miembros: MiembroResumen[], periodo: string): string {
  const celda = (valor: unknown) => {
    const texto = valor === null || valor === undefined ? "" : String(valor);
    return /[";\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
  };
  const filas = [
    [
      "Periodo",
      "Colaborador",
      "Área",
      "Métrica principal",
      "Meta",
      "Avance %",
      "Proyección %",
      "Estado",
      "Pedidos",
      "Facturación S/",
      "Unidades",
      "Upsell",
      "Confirmaciones",
      "Comisión S/",
    ],
    ...miembros.map((m) => [
      periodo,
      m.nombre,
      AREA_LABEL[m.area],
      METRICA_LABEL[m.metricaPrincipal],
      m.metas[m.metricaPrincipal] ?? "",
      m.avance ?? "",
      m.proyeccion ?? "",
      ESTADO_META[m.estado].label,
      m.mes.pedidos,
      m.mes.facturacion.toFixed(2),
      m.mes.unidades,
      m.mes.upsell,
      m.mes.confirmaciones,
      m.comision.monto.toFixed(2),
    ]),
  ];
  return filas.map((fila) => fila.map(celda).join(";")).join("\n");
}

export function descargarCsv(nombre: string, contenido: string) {
  const blob = new Blob([`﻿${contenido}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  URL.revokeObjectURL(url);
}

/** Días entre dos fechas AAAA-MM-DD, ambos incluidos. */
export const diasEntre = (desde: string, hasta: string) =>
  Math.max(0, Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000) + 1);
