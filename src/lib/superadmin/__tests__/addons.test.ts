/**
 * Tests: estado de cada add-on por cliente (FEAT-37 T4-2). Reglas puras: sin red ni React.
 */
import {
  addOnsDeCliente,
  addOnsDeFila,
  CANAL_OFERTA,
  datosParaOfrecer,
  mismoCodigo,
  ultimaOferta,
  usoSeMide,
  filasAddOns,
  mensual,
  textoEstado,
  usoDeEmpresa,
  type AddOnDeCliente,
  type FilaAddOn,
  type UsoEmpresa,
} from "../addons";
import type { ClientRow } from "../model";
import type { AdminClient, AdminOffer, AdminOverview, PlatformUsage, PlatformUsageRow } from "../types";

type Catalogo = AdminOverview["addOnCatalog"];

const CATALOGO: Catalogo = [
  { code: "courier", name: "Courier", monthlyAmount: 49, active: true },
  { code: "sunat", name: "SUNAT", monthlyAmount: 39, active: true },
  { code: "marketplace", name: "Marketplace", monthlyAmount: 59, active: true },
  { code: "crm_pau", name: "CRM chat + Pau", monthlyAmount: 119, active: false },
  { code: "crm", name: "CRM chat", monthlyAmount: 29, active: false },
];

const cliente = (over: Partial<AdminClient> = {}): AdminClient => ({
  userId: "u1",
  state: "PAYING",
  chargeInProgress: false,
  access: "OK",
  plan: "Basic",
  gateway: "FLOW",
  startDate: "2026-11-25",
  endDate: "2026-12-24",
  autoRenewal: true,
  mrr: 99,
  planMrr: 99,
  addOnsMrr: 0,
  nextChargeDate: "2026-12-25",
  nextAmount: 99,
  pendingPlan: null,
  scheduled: null,
  addOns: [],
  extraRucs: [],
  firstPaymentAt: "2026-10-25T10:00:00",
  lastPaymentAt: "2026-11-25T10:00:00",
  lastPaymentAmount: 99,
  paymentsCount: 2,
  totalPaid: 198,
  lastFailedAt: null,
  checkoutAttempts: 0,
  subscriptionId: "s1",
  flowCharging: null,
  durationDays: 30,
  acquisitionChannel: null,
  acquisitionPartnerCode: null,
  cancelRequestedAt: null,
  cancelReason: null,
  canUndoCancel: false,
  ...over,
});

const addOn = (code: string, amount: number, over: Partial<AdminClient["addOns"][number]> = {}) => ({
  code,
  name: code,
  amount,
  endDate: null,
  manual: false,
  ...over,
});

const SIN_USO: UsoEmpresa = { courier: 0, sunat: 0, marketplace: 0 };

const filas = (catalogo: Catalogo = CATALOGO) => filasAddOns(catalogo);

/** La fila de un add-on, por su clave. */
const de = (lista: AddOnDeCliente[], key: FilaAddOn["key"]): AddOnDeCliente => {
  const fila = lista.find((x) => x.fila.key === key);
  if (!fila) throw new Error(`no hay fila ${key}`);
  return fila;
};

const filaUso = (companyId: string, over: Partial<PlatformUsageRow> = {}): PlatformUsageRow => ({
  companyId,
  created: 0,
  leads: 0,
  worked: 0,
  workedPrev: 0,
  delivered: 0,
  deliveredAmount: 0,
  lastOrderAt: null,
  marketplaceOrders: 0,
  shalomOlvaGuides: 0,
  ...over,
});

/** Una fila como la manda un ms-ventas viejo: sin `marketplaceOrders`. */
const filaVieja = (companyId: string, over: Partial<PlatformUsageRow> = {}): PlatformUsageRow => {
  const fila: Partial<PlatformUsageRow> = filaUso(companyId, over);
  delete fila.marketplaceOrders;
  return fila as PlatformUsageRow;
};

const plataforma = (rows: PlatformUsageRow[]): PlatformUsage => ({
  generatedAt: "2026-12-08T15:00:00Z",
  from: "2026-11-09",
  to: "2026-12-08",
  rows,
});

describe("filasAddOns", () => {
  it("las filas salen en el orden y con los nombres del jefe", () => {
    const lista = filas([
      ...CATALOGO.slice(0, 3),
      { code: "crm_pau", name: "CRM chat + Pau", monthlyAmount: 119, active: true },
      { code: "crm", name: "CRM chat", monthlyAmount: 29, active: true },
    ]);
    expect(lista.map((f) => [f.key, f.label, f.icono, f.code])).toEqual([
      ["courier", "Courier (Shalom/Olva)", "🚚", "courier"],
      ["sunat", "Facturación Electrónica", "🧾", "sunat"],
      ["marketplace", "Marketplace", "🛒", "marketplace"],
      ["ia", "Agentes IA", "🤖", "crm_pau"],
      ["crm", "CRM chat", expect.any(String), "crm"],
      ["pay", "POWIP Payment", "⚡", null],
    ]);
  });

  it("toma el precio por mes y el estado activo del catálogo", () => {
    const lista = filas();
    expect(lista.find((f) => f.key === "courier")).toMatchObject({ precioMes: 49, activo: true });
    expect(lista.find((f) => f.key === "sunat")).toMatchObject({ precioMes: 39, activo: true });
    expect(lista.find((f) => f.key === "marketplace")).toMatchObject({ precioMes: 59, activo: true });
  });

  it("crmApagadoNoSeMuestra: el CRM chat no aparece mientras esté apagado", () => {
    expect(filas().some((f) => f.key === "crm")).toBe(false);
  });

  it("el CRM chat activo es una fila normal con el nombre del catálogo", () => {
    const lista = filas(CATALOGO.map((c) => (c.code === "crm" ? { ...c, name: "CRM chat nuevo", active: true } : c)));
    const crm = lista.find((f) => f.key === "crm");
    expect(crm).toMatchObject({ label: "CRM chat nuevo", code: "crm", precioMes: 29, activo: true });
  });

  it("Agentes IA apagado queda inactivo y, cuando se activa, usa el precio del catálogo", () => {
    expect(filas().find((f) => f.key === "ia")).toMatchObject({ code: "crm_pau", activo: false });
    const activo = filas(CATALOGO.map((c) => (c.code === "crm_pau" ? { ...c, active: true } : c)));
    expect(activo.find((f) => f.key === "ia")).toMatchObject({ precioMes: 119, activo: true });
  });

  it("POWIP Payment no tiene código ni precio y nunca está activo", () => {
    expect(filas().find((f) => f.key === "pay")).toMatchObject({ code: null, precioMes: null, activo: false });
  });

  it("un catálogo vacío deja las filas fijas sin activar", () => {
    const lista = filas([]);
    expect(lista.map((f) => f.key)).toEqual(["courier", "sunat", "marketplace", "ia", "pay"]);
    expect(lista.every((f) => !f.activo && f.precioMes === null)).toBe(true);
  });
});

describe("mensual", () => {
  it("anualSeLlevaAMes: un plan de 365 días divide en 12", () => {
    expect(mensual(360, 365)).toBe(30);
  });

  it("un plan de más de un año también divide en 12", () => {
    expect(mensual(120, 730)).toBe(10);
  });

  it("un plan de 30 días queda igual y uno de 60 va a la mitad", () => {
    expect(mensual(49, 30)).toBe(49);
    expect(mensual(100, 60)).toBe(50);
  });

  it("sin duración válida se asume 30 días, como el backend", () => {
    expect(mensual(49, 0)).toBe(49);
    expect(mensual(49, -5)).toBe(49);
    expect(mensual(49, Number.NaN)).toBe(49);
  });
});

describe("textoEstado", () => {
  it("cada estado tiene su texto y su tono", () => {
    expect(textoEstado("CONTRATADO")).toEqual({ texto: "Contratado", tono: "ok" });
    expect(textoEstado("SIN_COBRAR")).toEqual({ texto: "Sin cobrar", tono: "warn" });
    expect(textoEstado("NO_TIENE")).toEqual({ texto: "No tiene", tono: "neutro" });
    expect(textoEstado("PROXIMAMENTE")).toEqual({ texto: "Próximamente", tono: "info" });
  });
});

describe("usoDeEmpresa", () => {
  const sunatOk = { ok: true, rows: [{ companyId: "c1", count: 7 }] };

  it("lee el uso de la empresa en cada bloque", () => {
    const usage = plataforma([filaUso("c1", { marketplaceOrders: 4, shalomOlvaGuides: 12 })]);
    expect(usoDeEmpresa("c1", usage, sunatOk)).toEqual({ courier: 12, sunat: 7, marketplace: 4 });
  });

  it("empresaSinFilaEnUsoEsCero: sin fila en un bloque que sí llegó es 0", () => {
    const usage = plataforma([filaUso("otra", { marketplaceOrders: 9, shalomOlvaGuides: 3 })]);
    expect(usoDeEmpresa("c1", usage, { ok: true, rows: [{ companyId: "otra", count: 5 }] })).toEqual({
      courier: 0,
      sunat: 0,
      marketplace: 0,
    });
  });

  it("un bloque que llega vacío cuenta como 0 para todos", () => {
    expect(usoDeEmpresa("c1", plataforma([]), { ok: true, rows: [] })).toEqual({
      courier: 0,
      sunat: 0,
      marketplace: 0,
    });
  });

  it("un bloque que no llegó es null, no 0", () => {
    expect(usoDeEmpresa("c1", null, null)).toEqual({ courier: null, sunat: null, marketplace: null });
    expect(usoDeEmpresa("c1", null, sunatOk)).toEqual({ courier: null, sunat: 7, marketplace: null });
  });

  it("ms-sunat caído (ok false) deja SUNAT en null y no toca lo demás", () => {
    const usage = plataforma([filaUso("c1", { marketplaceOrders: 2, shalomOlvaGuides: 1 })]);
    expect(usoDeEmpresa("c1", usage, { ok: false })).toEqual({ courier: 1, sunat: null, marketplace: 2 });
  });

  it("un ok sin filas se trata como que no llegó", () => {
    expect(usoDeEmpresa("c1", plataforma([]), { ok: true }).sunat).toBeNull();
  });

  it("las guías null de la fila de la empresa son courier null", () => {
    const usage = plataforma([filaUso("c1", { shalomOlvaGuides: null, marketplaceOrders: 3 })]);
    expect(usoDeEmpresa("c1", usage, sunatOk)).toEqual({ courier: null, sunat: 7, marketplace: 3 });
  });

  it("guiasIlegiblesSonDesconocidasParaTodos: si cualquier fila trae guías null, courier es null para toda empresa", () => {
    const usage = plataforma([filaUso("c1", { shalomOlvaGuides: null }), filaUso("c2", { shalomOlvaGuides: null })]);
    // La que tiene fila, la que tiene guías 0 y la que no tiene fila.
    expect(usoDeEmpresa("c2", usage, sunatOk).courier).toBeNull();
    expect(usoDeEmpresa("sin-fila", usage, sunatOk).courier).toBeNull();
    const mezcla = plataforma([filaUso("c1", { shalomOlvaGuides: 5 }), filaUso("c2", { shalomOlvaGuides: null })]);
    expect(usoDeEmpresa("c1", mezcla, sunatOk).courier).toBeNull();
    // Marketplace y SUNAT no se contagian: la regla de «sin fila = 0» sigue valiendo.
    expect(usoDeEmpresa("sin-fila", usage, sunatOk)).toEqual({ courier: null, sunat: 0, marketplace: 0 });
  });

  it("marketplaceViejoEsDesconocidoParaTodos: un ms-ventas viejo (sin marketplaceOrders) deja Marketplace en null para toda empresa", () => {
    const usage = plataforma([filaVieja("c1", { shalomOlvaGuides: 4 }), filaVieja("c2", { shalomOlvaGuides: 0 })]);
    // La que tiene fila, la que no tiene fila: ninguna puede inventarse un 0 ni un «undefined».
    expect(usoDeEmpresa("c1", usage, sunatOk)).toEqual({ courier: 4, sunat: 7, marketplace: null });
    expect(usoDeEmpresa("sin-fila", usage, sunatOk)).toEqual({ courier: 0, sunat: 0, marketplace: null });
  });

  it("un marketplaceOrders null o que no es número también es desconocido, en una sola fila basta", () => {
    const mezcla = plataforma([
      filaUso("c1", { marketplaceOrders: 3 }),
      filaUso("c2", { marketplaceOrders: null as unknown as number }),
    ]);
    expect(usoDeEmpresa("c1", mezcla, sunatOk).marketplace).toBeNull();
    expect(usoDeEmpresa("sin-fila", mezcla, sunatOk).marketplace).toBeNull();
    // Con todas las filas bien, el 0 de «sin fila» sigue valiendo.
    expect(usoDeEmpresa("sin-fila", plataforma([filaUso("c1", { marketplaceOrders: 3 })]), sunatOk).marketplace).toBe(0);
  });

  it("sin empresa no hay a quién atribuirle el uso: todo es null", () => {
    const usage = plataforma([filaUso("c1", { marketplaceOrders: 4, shalomOlvaGuides: 12 })]);
    expect(usoDeEmpresa(null, usage, sunatOk)).toEqual({ courier: null, sunat: null, marketplace: null });
  });
});

describe("addOnsDeCliente", () => {
  it("devuelve una entrada por fila, en el orden de las filas", () => {
    const lista = addOnsDeCliente(cliente(), SIN_USO, filas());
    expect(lista.map((x) => x.fila.key)).toEqual(["courier", "sunat", "marketplace", "ia", "pay"]);
  });

  it("contratadoConUso: un add-on con monto y sin marca manual es Contratado, con su uso e ingreso", () => {
    const lista = addOnsDeCliente(cliente({ addOns: [addOn("courier", 49)] }), { ...SIN_USO, courier: 12 }, filas());
    expect(de(lista, "courier")).toMatchObject({
      estado: "CONTRATADO",
      uso: 12,
      usoTexto: "12 guías / 30 d",
      ingresoMes: 49,
      noLoUsa: false,
      tieneAddOn: true,
      ofrecible: false,
    });
  });

  it("regaladoEsSinCobrar: monto 0 es Sin cobrar, con ingreso 0", () => {
    const lista = addOnsDeCliente(cliente({ addOns: [addOn("sunat", 0)] }), { ...SIN_USO, sunat: 3 }, filas());
    expect(de(lista, "sunat")).toMatchObject({
      estado: "SIN_COBRAR",
      ingresoMes: 0,
      tieneAddOn: true,
      ofrecible: false,
      noLoUsa: false,
    });
  });

  it("regaladoEsSinCobrar: la marca manual es Sin cobrar aunque tenga monto", () => {
    const lista = addOnsDeCliente(cliente({ addOns: [addOn("sunat", 39, { manual: true })] }), SIN_USO, filas());
    expect(de(lista, "sunat")).toMatchObject({ estado: "SIN_COBRAR", ingresoMes: 0, tieneAddOn: true });
  });

  it("un regalado sin uso no es «No lo usa»: el aviso es solo de lo que se paga", () => {
    const lista = addOnsDeCliente(cliente({ addOns: [addOn("sunat", 0)] }), SIN_USO, filas());
    expect(de(lista, "sunat").noLoUsa).toBe(false);
  });

  it("usaSinAddOnEsSinCobrar: usa sin tenerlo es Sin cobrar, sin ingreso y ofrecible", () => {
    const lista = addOnsDeCliente(cliente(), { ...SIN_USO, courier: 12 }, filas());
    expect(de(lista, "courier")).toMatchObject({
      estado: "SIN_COBRAR",
      uso: 12,
      usoTexto: "12 guías / 30 d",
      tieneAddOn: false,
      ofrecible: true,
      ingresoMes: null,
      noLoUsa: false,
    });
  });

  it("noTieneSinUso: sin add-on y sin uso es No tiene, ofrecible", () => {
    const lista = addOnsDeCliente(cliente(), SIN_USO, filas());
    expect(de(lista, "marketplace")).toMatchObject({
      estado: "NO_TIENE",
      uso: 0,
      usoTexto: "0 pedidos / 30 d",
      ingresoMes: null,
      tieneAddOn: false,
      ofrecible: true,
      noLoUsa: false,
    });
  });

  it("contratadoSinUsoNoLoUsa: contratado con uso medido en 0 se marca «No lo usa»", () => {
    const lista = addOnsDeCliente(cliente({ addOns: [addOn("sunat", 39)] }), SIN_USO, filas());
    expect(de(lista, "sunat")).toMatchObject({
      estado: "CONTRATADO",
      uso: 0,
      usoTexto: "0 comprobantes / 30 d",
      noLoUsa: true,
      ingresoMes: 39,
    });
  });

  it("usoDesconocidoNoMarca: con uso null sigue Contratado sin «No lo usa»", () => {
    const lista = addOnsDeCliente(cliente({ addOns: [addOn("courier", 49)] }), { ...SIN_USO, courier: null }, filas());
    expect(de(lista, "courier")).toMatchObject({
      estado: "CONTRATADO",
      uso: null,
      usoTexto: "—",
      noLoUsa: false,
      ingresoMes: 49,
    });
  });

  it("usoDesconocidoNoMarca: con uso null y sin add-on es No tiene", () => {
    const lista = addOnsDeCliente(cliente(), { courier: null, sunat: null, marketplace: null }, filas());
    for (const key of ["courier", "sunat", "marketplace"] as const) {
      expect(de(lista, key)).toMatchObject({
        estado: "NO_TIENE",
        uso: null,
        usoTexto: "—",
        noLoUsa: false,
        ofrecible: true,
      });
    }
  });

  it("anualSeLlevaAMes: el ingreso de un plan anual se divide en 12", () => {
    const lista = addOnsDeCliente(cliente({ durationDays: 365, addOns: [addOn("courier", 360)] }), SIN_USO, filas());
    expect(de(lista, "courier").ingresoMes).toBe(30);
  });

  it("sin durationDays se asume un plan de 30 días", () => {
    const lista = addOnsDeCliente(
      cliente({ durationDays: undefined, addOns: [addOn("courier", 49)] }),
      SIN_USO,
      filas(),
    );
    expect(de(lista, "courier").ingresoMes).toBe(49);
  });

  it("iaApagadoProximamente: Agentes IA apagado es Próximamente, sin uso ni oferta", () => {
    const lista = addOnsDeCliente(cliente(), SIN_USO, filas());
    expect(de(lista, "ia")).toMatchObject({
      estado: "PROXIMAMENTE",
      uso: null,
      usoTexto: "—",
      ingresoMes: null,
      noLoUsa: false,
      ofrecible: false,
    });
  });

  it("Agentes IA activo es una fila normal: se ofrece con el precio del catálogo y su uso es «—»", () => {
    const activo = filas(CATALOGO.map((c) => (c.code === "crm_pau" ? { ...c, active: true } : c)));
    const sinEl = addOnsDeCliente(cliente(), SIN_USO, activo);
    expect(de(sinEl, "ia")).toMatchObject({ estado: "NO_TIENE", usoTexto: "—", tieneAddOn: false, ofrecible: true });
    const conEl = addOnsDeCliente(cliente({ addOns: [addOn("crm_pau", 119)] }), SIN_USO, activo);
    expect(de(conEl, "ia")).toMatchObject({
      estado: "CONTRATADO",
      uso: null,
      noLoUsa: false,
      ingresoMes: 119,
      ofrecible: false,
    });
  });

  it("crmApagadoNoSeMuestra: a un cliente que no lo tiene no le sale la fila del CRM chat apagado", () => {
    const lista = addOnsDeCliente(cliente({ addOns: [addOn("courier", 49)] }), SIN_USO, filas());
    expect(lista.some((x) => x.fila.key === "crm")).toBe(false);
  });

  it("crmApagadoPeroContratadoApareceParaEseCliente: la fila sale solo para quien lo tiene, entre IA y Payment", () => {
    const conEl = addOnsDeCliente(cliente({ addOns: [addOn("crm", 29, { name: "CRM chat" })] }), SIN_USO, filas());
    expect(conEl.map((x) => x.fila.key)).toEqual(["courier", "sunat", "marketplace", "ia", "crm", "pay"]);
    expect(de(conEl, "crm")).toMatchObject({
      fila: { label: "CRM chat", icono: "💬", code: "crm", activo: false },
      estado: "CONTRATADO",
      uso: null,
      usoTexto: "—",
      ingresoMes: 29,
      noLoUsa: false,
      tieneAddOn: true,
      ofrecible: false,
    });
    // Regalado: Sin cobrar con ingreso 0.
    const regalado = addOnsDeCliente(cliente({ addOns: [addOn("crm", 0)] }), SIN_USO, filas());
    expect(de(regalado, "crm")).toMatchObject({ estado: "SIN_COBRAR", ingresoMes: 0, tieneAddOn: true });
    // Otro cliente, con el mismo catálogo, no la ve.
    expect(addOnsDeCliente(cliente(), SIN_USO, filas()).some((x) => x.fila.key === "crm")).toBe(false);
    // El catálogo con el CRM activo no la duplica.
    const activo = filas(CATALOGO.map((c) => (c.code === "crm" ? { ...c, active: true } : c)));
    const unica = addOnsDeCliente(cliente({ addOns: [addOn("crm", 29)] }), SIN_USO, activo);
    expect(unica.filter((x) => x.fila.key === "crm")).toHaveLength(1);
  });

  it("iaApagadoPeroContratadoMuestraSuEstado: con el add-on, Agentes IA muestra su estado real aunque el catálogo lo apague", () => {
    const pago = addOnsDeCliente(cliente({ addOns: [addOn("crm_pau", 119)] }), SIN_USO, filas());
    expect(de(pago, "ia")).toMatchObject({
      estado: "CONTRATADO",
      uso: null,
      usoTexto: "—",
      ingresoMes: 119,
      noLoUsa: false,
      tieneAddOn: true,
      ofrecible: false,
    });
    const regalado = addOnsDeCliente(cliente({ addOns: [addOn("crm_pau", 0)] }), SIN_USO, filas());
    expect(de(regalado, "ia")).toMatchObject({ estado: "SIN_COBRAR", ingresoMes: 0, noLoUsa: false, ofrecible: false });
    // Quien no lo tiene sigue viendo «Próximamente».
    expect(de(addOnsDeCliente(cliente(), SIN_USO, filas()), "ia")).toMatchObject({
      estado: "PROXIMAMENTE",
      tieneAddOn: false,
      ofrecible: false,
    });
  });

  it("el CRM chat activo es una fila normal sin uso medible", () => {
    const activo = filas(CATALOGO.map((c) => (c.code === "crm" ? { ...c, active: true } : c)));
    const lista = addOnsDeCliente(cliente({ addOns: [addOn("crm", 29)] }), SIN_USO, activo);
    expect(de(lista, "crm")).toMatchObject({
      estado: "CONTRATADO",
      uso: null,
      usoTexto: "—",
      noLoUsa: false,
      ingresoMes: 29,
    });
  });

  it("paySiempreProximamente: POWIP Payment nunca se ofrece ni tiene uso", () => {
    const lista = addOnsDeCliente(
      cliente({ addOns: [addOn("pay", 10)] }),
      { courier: 9, sunat: 9, marketplace: 9 },
      filas(),
    );
    expect(de(lista, "pay")).toMatchObject({
      estado: "PROXIMAMENTE",
      uso: null,
      usoTexto: "—",
      ingresoMes: null,
      tieneAddOn: false,
      ofrecible: false,
      noLoUsa: false,
    });
  });

  it("una fila sin producto activo es Próximamente aunque el cliente use algo parecido", () => {
    const apagado = filas(CATALOGO.map((c) => (c.code === "courier" ? { ...c, active: false } : c)));
    const lista = addOnsDeCliente(cliente(), { ...SIN_USO, courier: 12 }, apagado);
    expect(de(lista, "courier")).toMatchObject({ estado: "PROXIMAMENTE", ofrecible: false });
  });

  it("empresaSinFilaEnUsoEsCero: el cero que sale de usoDeEmpresa deja «No lo usa» a un contratado", () => {
    const uso = usoDeEmpresa("c1", plataforma([filaUso("otra")]), { ok: true, rows: [] });
    const lista = addOnsDeCliente(cliente({ addOns: [addOn("marketplace", 59)] }), uso, filas());
    expect(de(lista, "marketplace")).toMatchObject({ estado: "CONTRATADO", uso: 0, noLoUsa: true });
  });

  it("el código del add-on se compara sin distinguir mayúsculas", () => {
    const lista = addOnsDeCliente(cliente({ addOns: [addOn("Courier", 49)] }), SIN_USO, filas());
    expect(de(lista, "courier")).toMatchObject({ estado: "CONTRATADO", tieneAddOn: true });
  });

  it("un add-on con código null no coincide con ninguna fila", () => {
    const lista = addOnsDeCliente(
      cliente({ addOns: [{ ...addOn("x", 49), code: null as unknown as string }] }),
      SIN_USO,
      filas(),
    );
    expect(lista.every((x) => !x.tieneAddOn)).toBe(true);
  });

  it("ofrecible pide fila activa, precio mayor que 0 y no tenerlo", () => {
    const gratis = filas(CATALOGO.map((c) => (c.code === "courier" ? { ...c, monthlyAmount: 0 } : c)));
    expect(de(addOnsDeCliente(cliente(), SIN_USO, gratis), "courier").ofrecible).toBe(false);
    expect(de(addOnsDeCliente(cliente(), SIN_USO, filas()), "courier").ofrecible).toBe(true);
    expect(de(addOnsDeCliente(cliente({ addOns: [addOn("courier", 0)] }), SIN_USO, filas()), "courier").ofrecible).toBe(
      false,
    );
  });

  it("sin cliente cargado, todo se decide por el uso", () => {
    const lista = addOnsDeCliente(null, { courier: 4, sunat: 0, marketplace: null }, filas());
    expect(de(lista, "courier")).toMatchObject({ estado: "SIN_COBRAR", tieneAddOn: false, ofrecible: true });
    expect(de(lista, "sunat")).toMatchObject({ estado: "NO_TIENE" });
    expect(de(lista, "marketplace")).toMatchObject({ estado: "NO_TIENE", usoTexto: "—" });
  });
});

describe("addOnsDeFila", () => {
  it("cruza el cliente de la fila con el uso de su empresa", () => {
    const uso: PlatformUsage = {
      generatedAt: "",
      from: "",
      to: "",
      rows: [
        { companyId: "c1", created: 0, leads: 0, worked: 0, workedPrev: 0, delivered: 0, deliveredAmount: 0, lastOrderAt: null, marketplaceOrders: 2, shalomOlvaGuides: 0 },
      ],
    };
    const row = { client: cliente({ addOns: [addOn("courier", 49)] }), companyId: "c1" };
    const lista = addOnsDeFila(row, filas(), uso, { ok: true, rows: [{ companyId: "c1", count: 3 }] });
    expect(de(lista, "courier")).toMatchObject({ estado: "CONTRATADO", noLoUsa: true });
    expect(de(lista, "sunat")).toMatchObject({ estado: "SIN_COBRAR", uso: 3 });
    expect(de(lista, "marketplace")).toMatchObject({ estado: "SIN_COBRAR", uso: 2 });
  });

  it("sin empresa el uso es «—» y nada se marca por uso", () => {
    const lista = addOnsDeFila({ client: cliente({ addOns: [addOn("courier", 49)] }), companyId: null }, filas(), null, null);
    expect(de(lista, "courier")).toMatchObject({ estado: "CONTRATADO", uso: null, noLoUsa: false });
  });

  it("sinEmpresaNoEsUsoDesconocido: sin uso que medir, sin sacar nada a la luz como falla", () => {
    const uso: PlatformUsage = { generatedAt: "", from: "", to: "", rows: [] };
    const sinEmpresa = {
      client: cliente({ addOns: [addOn("courier", 49), addOn("sunat", 0, { manual: true })] }),
      companyId: null,
    };
    const lista = addOnsDeFila(sinEmpresa, filas(), uso, { ok: true, rows: [] });
    // Lo que tiene muestra su estado, lo que no «No tiene»; el uso sigue siendo «—», nunca «No lo usa».
    expect(de(lista, "courier")).toMatchObject({ estado: "CONTRATADO", uso: null, usoTexto: "—", noLoUsa: false });
    expect(de(lista, "sunat")).toMatchObject({ estado: "SIN_COBRAR", uso: null, usoTexto: "—" });
    expect(de(lista, "marketplace")).toMatchObject({ estado: "NO_TIENE", uso: null, usoTexto: "—" });
    expect(lista.some((a) => a.usoDesconocido)).toBe(false);
  });

  it("marketplaceViejoNoDiceUndefined: con un ms-ventas viejo Marketplace es «—» y desconocido, nunca «undefined pedidos»", () => {
    const uso = plataforma([filaVieja("c1", { shalomOlvaGuides: 2 })]);
    const row = { client: cliente({ addOns: [addOn("marketplace", 59)] }), companyId: "c1" };
    const lista = addOnsDeFila(row, filas(), uso, { ok: true, rows: [] });
    expect(de(lista, "marketplace")).toMatchObject({
      estado: "CONTRATADO",
      uso: null,
      usoTexto: "—",
      noLoUsa: false,
      usoDesconocido: true,
    });
    // Lo demás sigue midiéndose.
    expect(de(lista, "courier")).toMatchObject({ uso: 2, usoDesconocido: false });
  });

  it("con empresa, el uso que no llegó sí es desconocido, pero solo donde se puede medir", () => {
    const row = { client: cliente(), companyId: "c1" };
    const sinUso = addOnsDeFila(row, filas(), null, null);
    expect(["courier", "sunat", "marketplace"].every((k) => de(sinUso, k as FilaAddOn["key"]).usoDesconocido)).toBe(true);
    // Agentes IA y POWIP Payment no tienen uso medible: «—» siempre, no es una falla.
    expect(de(sinUso, "ia").usoDesconocido).toBe(false);
    expect(de(sinUso, "pay").usoDesconocido).toBe(false);

    const conUso = addOnsDeFila(row, filas(), { generatedAt: "", from: "", to: "", rows: [] }, { ok: true, rows: [] });
    expect(conUso.some((a) => a.usoDesconocido)).toBe(false);
  });
});

describe("usoSeMide y mismoCodigo", () => {
  it("solo courier, sunat y marketplace tienen uso medible", () => {
    expect(["courier", "sunat", "marketplace"].every((k) => usoSeMide(k as FilaAddOn["key"]))).toBe(true);
    expect(["ia", "crm", "pay"].some((k) => usoSeMide(k as FilaAddOn["key"]))).toBe(false);
  });

  it("los códigos se comparan sin mayúsculas y sin código no hay coincidencia", () => {
    expect(mismoCodigo("Courier", "courier")).toBe(true);
    expect(mismoCodigo(null, "courier")).toBe(false);
    expect(mismoCodigo("courier", undefined)).toBe(false);
    expect(mismoCodigo(null, null)).toBe(false);
  });
});

describe("ultimaOferta", () => {
  const oferta = (over: Partial<AdminOffer> = {}): AdminOffer => ({
    id: "o1",
    userId: "u1",
    companyId: "c1",
    addOnCode: "courier",
    channel: "WHATSAPP",
    discount: "NONE",
    message: "Hola",
    responsible: null,
    createdAt: "2026-12-01T15:00:00Z",
    createdBy: "admin1",
    ...over,
  });

  it("devuelve la más reciente de ese dueño y ese add-on, sin distinguir mayúsculas", () => {
    const ofertas = [
      oferta({ id: "vieja" }),
      oferta({ id: "nueva", addOnCode: "COURIER", createdAt: "2026-12-06T15:00:00Z" }),
      oferta({ id: "ajena", userId: "u2", createdAt: "2026-12-09T15:00:00Z" }),
      oferta({ id: "otro", addOnCode: "sunat", createdAt: "2026-12-09T15:00:00Z" }),
    ];
    expect(ultimaOferta(ofertas, "u1", "courier")?.id).toBe("nueva");
    expect(ultimaOferta(ofertas, "u1", "marketplace")).toBeNull();
  });

  it("sin ofertas, dueño o código no hay nada", () => {
    expect(ultimaOferta(undefined, "u1", "courier")).toBeNull();
    expect(ultimaOferta([oferta()], null, "courier")).toBeNull();
    expect(ultimaOferta([oferta()], "u1", null)).toBeNull();
  });
});

describe("datosParaOfrecer y CANAL_OFERTA", () => {
  const fila = (over: Partial<ClientRow> = {}) =>
    ({
      key: "c1",
      companyId: "c1",
      name: "Empresa c1",
      ownerId: "u1",
      owner: { email: "dueno@ejemplo.test", phoneNumber: "+51 999 888 777" },
      company: { phone: "+51 111 111 111", billingEmail: "factura@ejemplo.test" },
      ...over,
    }) as unknown as ClientRow;

  it("la oferta es para el dueño: su teléfono y su correo, no los de la empresa", () => {
    expect(datosParaOfrecer(fila())).toEqual({
      empresa: "Empresa c1",
      companyId: "c1",
      userId: "u1",
      telefono: "+51 999 888 777",
      email: "dueno@ejemplo.test",
    });
  });

  it("sin dueño no hay a quién ofrecerle, y sin contacto va null", () => {
    expect(datosParaOfrecer(fila({ ownerId: null }))).toBeNull();
    expect(datosParaOfrecer(fila({ owner: null }))).toMatchObject({ telefono: null, email: null });
  });

  it("nombra los tres canales", () => {
    expect(CANAL_OFERTA).toEqual({ WHATSAPP: "WhatsApp", EMAIL: "Email", CALL: "Llamada" });
  });
});
