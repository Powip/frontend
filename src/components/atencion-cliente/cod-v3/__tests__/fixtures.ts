import type { AsesoraCod, ConfigCod, ContextoCod, FichaCod, LeadCod, PromoCod, PromoOfrecida, ResumenCod } from "@/services/codService";

export const T1 = "11111111-1111-4111-8111-111111111111";
export const T2 = "22222222-2222-4222-8222-222222222222";
export const YO = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const NICOL = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const estado = (id: string, nombre: string, tipo: "entrada" | "gestion" | "ganado" | "perdido", extra = {}) =>
  ({ id, codigo: id, nombre, tipo, color: "#2563EB", orden: 1, cuentaIntento: false, pideFecha: false, esSistema: false, ...extra });

export const ESTADOS = [
  estado("e-pc", "Por confirmar", "entrada"),
  estado("e-co", "Contactado", "gestion"),
  estado("e-ep", "Esperando pago", "gestion", { codigo: "esperando_pago" }),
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
  anteriores: 40, correcciones: 2,
  equipo: rol === "gestor" ? [{ id: NICOL, nombre: "Nicol Vargas", conectada: true, recibeLeads: true, abiertos: 7, vencidos: 1, seguimientosVencidos: 2, confirmadosHoy: 3, efectividadHoy: 60 }] : null,
  reparto: { modo: "auto", reasignar: true, reasignarMin: 30, reasignarDestino: "siguiente", conectadas: ["Nicol Vargas"], ausente: false },
  alertas: { total: 0, items: [] }, avisos: { sonar: [], sinAsignar: 0, pagosVencidos: 0, pagoVenceH: 48 }, ...extra,
});

export const COU_SH = "33333333-3333-4333-8333-333333333333";
export const COU_MO = "44444444-4444-4444-8444-444444444444";
export const couriers = [{ id: COU_MO, nombre: "Motorizado Lima", tipo: "otro" as const }, { id: COU_SH, nombre: "Shalom", tipo: "shalom" as const }];

export const ficha = (extra: Partial<FichaCod> = {}): FichaCod => {
  const { cliente: _c, items: _i, faltan: _f, ...fila } = lead();
  return {
    ...fila, tiendaNombre: "KUNCA", recurrente: null,
    cliente: { nombre: "Rosa Quispe", telefono: "51953448082", dni: "45678912", departamento: "Cusco", provincia: "Cusco", distrito: "Wanchaq", direccion: "Av. La Cultura 100", referencia: null },
    envio: { metodo: "agencia", courier: "Shalom", courierId: COU_SH, agencia: "Wanchaq", agenciaId: "12", registro: null, fechaEntrega: null },
    productos: [
      { id: "it-1", variantId: "v-m", nombre: "Casaca", variante: "M", sku: "CAS-M", cantidad: 1, precio: 150, subtotal: 150, upsell: false, cambiada: false, imagen: null, agregadoPor: null },
      { id: "it-2", variantId: "g-u", nombre: "Gorra", variante: null, sku: "GOR", cantidad: 1, precio: 39, subtotal: 39, upsell: true, cambiada: false, imagen: null, agregadoPor: "Nicol Vargas" },
    ],
    montos: { original: 150, upsell: 39, envio: 0, total: 189 },
    pagos: [{ id: "p-1", monto: 30, metodo: "YAPE", operacion: "778812", comprobanteUrl: "https://x.test/c.jpg", estado: "por_validar" }],
    checklist: { faltan: [], adelantoRequerido: 30, adelantoPagado: 30 }, sinAdelanto: null,
    historial: [{ tipo: "creado", detalle: {}, quien: null, at: new Date().toISOString() }],
    puede: { gestionar: true, tomar: false, asignar: false, sinAdelanto: false, reabrir: false }, ...extra,
  };
};

export const CONFIG: ConfigCod = {
  repartoModo: "auto", soloConectadas: true, recurrenteMismaAsesora: true, reasignarActivo: true, reasignarMin: 30, reasignarDestino: "siguiente", reasignarMax: 2,
  reqDni: true, reqDireccion: true, reqReferencia: false, reqAdelanto: true, adelantoMonto: 30, reqComprobante: true, permitirPagoPorValidar: true, reqAgencia: true, reqRegistroCourier: false,
  maxIntentos: 3, estadoAlAgotar: null, alertaVencidoH: 24, segAvisoAsesora: true, segAvisoSupervisorMin: 30, segPagoRecordatorio: false, segPagoCadaH: 3, segPagoMax: 2, segPagoVenceH: 48, segPagoAnularAuto: false, llamadasOpsActivo: true,
};
export const asesora = (extra: Partial<AsesoraCod> = {}): AsesoraCod => ({
  id: NICOL, nombre: "Nicol Vargas", recibeLeads: true, topeAbiertos: 40, tiendas: null, supervisora: false, ausente: false, conectada: true, abiertos: 7, ultimoPedidoAt: null, ...extra,
});
export const promo = (extra: Partial<PromoCod> = {}): PromoCod => ({
  id: "pr-1", tienda: { id: T1, nombre: "KUNCA" }, productoId: "prod-1", variantId: null, producto: "Gorra Andina", variante: null, precioNormal: 39, precio: 29, mensaje: "Va en el mismo envío", activa: true, agregadosMes: 4, ...extra,
});
export const promoFicha = (extra: Partial<PromoOfrecida> = {}): PromoOfrecida => ({
  id: "pr-1", nombre: "Gorra Andina", mensaje: "Va en el mismo envío", precio: 29, agregado: false, imagen: null,
  variantes: [{ variantId: "g-1", nombre: "Gorra Andina", variante: "Negro", sku: "G1", precio: 39, stock: 0, imagen: null }, { variantId: "g-2", nombre: "Gorra Andina", variante: "Rojo", sku: "G2", precio: 39, stock: 5, imagen: null }], ...extra,
});
