import type { ContextoCod, LeadCod, ResumenCod } from "@/services/codService";

export const T1 = "11111111-1111-4111-8111-111111111111";
export const T2 = "22222222-2222-4222-8222-222222222222";
export const YO = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const NICOL = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const estado = (id: string, nombre: string, tipo: "entrada" | "gestion" | "ganado" | "perdido", extra = {}) =>
  ({ id, codigo: id, nombre, tipo, color: "#2563EB", orden: 1, cuentaIntento: false, pideFecha: false, esSistema: false, ...extra });

export const ESTADOS = [
  estado("e-pc", "Por confirmar", "entrada"),
  estado("e-co", "Contactado", "gestion"),
  estado("e-re", "Reprogramado", "gestion", { pideFecha: true }),
  estado("e-ok", "Confirmado", "ganado"),
  estado("e-an", "Duplicado", "perdido"),
];

export const contexto = (rol: "gestor" | "asesora"): ContextoCod => ({
  habilitado: true, usuarioId: YO, nombre: "Anthuane Díaz", rol, estados: ESTADOS,
  tiendas: [{ id: T1, nombre: "KUNCA", color: null, integraciones: ["shopify"] }, { id: T2, nombre: "LIVII", color: null, integraciones: ["shopify"] }],
});

export const lead = (extra: Partial<LeadCod> = {}): LeadCod => ({
  id: "lead-1", numero: "ORD-163800", externo: "#2001", canal: "shopify_cod", tiendaId: T1, llegoAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
  abierto: true, tipo: "entrada", estado: { id: "e-pc", nombre: "Por confirmar", color: "#DC2626" },
  cliente: { nombre: "Rosa Quispe", telefono: "953448082", departamento: "Cusco" }, faltan: ["DNI"], recurrente: { id: "o-9", numero: "ORD-1500", estado: "ENTREGADO" },
  items: [{ nombre: "Casaca", cantidad: 1, upsell: false }, { nombre: "Gorra", cantidad: 1, upsell: true }],
  total: 189, pagado: 30, porValidar: 30, intentos: 1, maxIntentos: 3, asesora: { id: YO, nombre: "Anthuane Díaz" }, reasignaciones: 0,
  reasignaAt: null, confirmadoPor: null, seguimiento: null, ...extra,
});

export const resumen = (rol: "gestor" | "asesora", extra: Partial<ResumenCod> = {}): ResumenCod => ({
  kpis: { porGestionar: 12, sinAsignar: 3, vencidos: 4, alertaVencidoH: 24, agendaHoy: 5, agendaVencidos: 2, esperandoAdelanto: 1, confirmadosHoy: 6, gestionadosHoy: 8, efectividadHoy: 75, facturacionHoy: 1200, upsellHoy: 90 },
  vistas: rol === "gestor" ? { libres: 3, equipo: 12, agenda: 5, agendaVencidos: 2 } : { mios: 12, agenda: 5, agendaVencidos: 2 },
  chips: { abiertos: 12, confirmados: 6, perdidos: 1, estados: { "e-pc": 9, "e-co": 3 } },
  anteriores: 40,
  equipo: rol === "gestor" ? [{ id: NICOL, nombre: "Nicol Vargas", conectada: true, recibeLeads: true, abiertos: 7, vencidos: 1, seguimientosVencidos: 2, confirmadosHoy: 3, efectividadHoy: 60 }] : null,
  reparto: { modo: "auto", reasignar: true, reasignarMin: 30, reasignarDestino: "siguiente", conectadas: ["Nicol Vargas"], ausente: false },
  alertas: { total: 0, items: [] }, ...extra,
});
