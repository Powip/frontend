import type { AsesoraCod, CierreCod, ConfigCod, ContextoCod, FichaCod, LeadCod, MovimientosCod, PromoCod, PromoOfrecida, ResumenCod, UpsellCod } from "@/services/codService";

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
  total: 189, pagado: 0, porValidar: 30, intentos: 1, maxIntentos: 3, asesora: { id: YO, nombre: "Anthuane Díaz" }, reasignaciones: 0,
  reasignaAt: null, confirmadoPor: null, seguimiento: null, ...extra,
});

export const resumen = (rol: "gestor" | "asesora", extra: Partial<ResumenCod> = {}): ResumenCod => ({
  kpis: { porGestionar: 12, sinAsignar: 3, sinAsignarVencidos: 1, vencidos: 4, alertaVencidoH: 24, agendaHoy: 5, agendaVencidos: 2, esperandoAdelanto: 1, confirmadosHoy: 6, gestionadosHoy: 8, efectividadHoy: 75, facturacionHoy: 1200, upsellHoy: 90 },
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
      { id: "it-1", variantId: "v-m", nombre: "Casaca", variante: "M", sku: "CAS-M", cantidad: 1, precio: 150, pvp: 150, subtotal: 150, upsell: false, cambiada: false, imagen: null, agregadoPor: null },
      { id: "it-2", variantId: "g-u", nombre: "Gorra", variante: null, sku: "GOR", cantidad: 1, precio: 39, pvp: 39, subtotal: 39, upsell: true, cambiada: false, imagen: null, agregadoPor: "Nicol Vargas" },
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

export const movimientos = (extra: Partial<MovimientosCod> = {}): MovimientosCod => ({
  kpis: { facturacion: 1200, confirmados: 8, pendienteMonto: 900, pendientes: 6, anteriores: 0, porCobrar: 450, perdidas: 2, perdidasMonto: 180, ticket: 150 },
  embudo: { ingresados: 20, gestionados: 16, confirmados: 8, despachados: 6, entregados: 3 },
  distribucion: { entrada: 4, gestion: 6, ganado: 8, perdido: 2 }, operaciones: { porDespachar: 2, enRuta: 2, entregado: 3, rechazado: 1 }, antiguedad: [2, 1, 2, 1],
  asesoras: [{ id: YO, nombre: "Anthuane Díaz", asignados: 12, gestionados: 10, confirmados: 5, efectividad: 50, conUpsell: 2, upsell: 60, facturacion: 800, ticket: 160 }],
  tiendas: [{ id: T1, nombre: "KUNCA", ingresados: 20, confirmados: 8, efectividad: 40, facturacion: 1200, ticketBase: 140, ticket: 150, upsell: 80, pendientes: 6, pendienteMonto: 900 }],
  intentos: [5, 2, 1, 0], perdidas: [{ nombre: "Duplicado", n: 2 }], ...extra,
});

export const cierre = (extra: Partial<CierreCod> = {}): CierreCod => ({
  ingresados: 10, confirmadosDeIngresados: 5, perdidos: 1, enGestion: 4, ventas: 6, facturacion: 1000,
  estados: [{ nombre: "Por confirmar", color: "#DC2626", n: 4 }, { nombre: "Confirmado", color: "#16A34A", n: 5 }, { nombre: "Duplicado", color: "#6B7180", n: 1 }],
  upsell: { pedidos: 2, monto: 100, ticketSin: 150, ticketCon: 166.67 }, verCostos: true, costo: 400, ventasSinCosto: 0,
  productos: [
    { producto: "Casaca", tienda: "KUNCA", porConfirmar: 4, enGestion: 0, confirmadas: 5, despachadas: 2, entregadas: 1, perdidas: 1, upsell: 0, ingreso: 750, costo: 300 },
    { producto: "Gorra", tienda: "KUNCA", porConfirmar: 0, enGestion: 0, confirmadas: 2, despachadas: 0, entregadas: 0, perdidas: 0, upsell: 2, ingreso: 100, costo: null },
  ], guardado: null, ...extra,
});

export const upsell = (extra: Partial<UpsellCod> = {}): UpsellCod => ({
  kpis: { monto: 90, unidades: 3, pedidos: 2, confirmados: 8, facturacion: 900 },
  detalle: [{ pedidoId: "lead-1", numero: "ORD-163800", cliente: "Rosa Quispe", confirmadoAt: "2026-12-22T15:00:00.000Z", producto: "Gorra", cantidad: 3, precio: 30, subtotal: 90, agrego: "Nicol Vargas", confirmo: "Nicol Vargas", tienda: "KUNCA" }],
  ranking: [{ id: NICOL, nombre: "Nicol Vargas", pedidos: 2, confirmados: 4, monto: 90 }], productos: [{ producto: "Gorra", unidades: 3, monto: 90 }], ...extra,
});
