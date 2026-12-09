/**
 * Tests: tarjetas «Suscripción» y «Add-ons del negocio» de la ficha del cliente (FEAT-37 T4-2). Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { buildClientRows, type ClientRow } from "@/lib/superadmin/model";
import type { AdminClient, AdminClients, AdminOffer, PlatformUsage, UserSummary } from "@/lib/superadmin/types";
import { ofrecerAddOn } from "@/services/superadminActions";
import { ClienteFicha } from "../_components/ClienteFicha";
import { FichaAddOns } from "../_components/FichaAddOns";

jest.mock("@/services/superadminActions", () => ({ ofrecerAddOn: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const mockHooks: Record<string, unknown> = {};
jest.mock("@/hooks/useSuperadminData", () => ({
  useAdminOverview: () => mockHooks.overview,
  usePlatformUsage: () => mockHooks.usage,
  useSunatUsage: () => mockHooks.sunat,
  useOffers: () => mockHooks.offers,
  // Solo para montar la ficha entera.
  useClientPayments: () => mockHooks.vacio,
  useAdminActions: () => mockHooks.vacio,
  useUsersSummary: () => mockHooks.vacio,
}));

const mockOfrecer = ofrecerAddOn as jest.Mock;

const NOW = new Date("2026-12-10T15:00:00Z");

const ok = <T,>(data: T) => ({
  data,
  isPending: false,
  isError: false,
  isFetching: false,
  error: null,
  refetch: jest.fn(),
});
const cargando = () => ({
  data: undefined,
  isPending: true,
  isError: false,
  isFetching: true,
  error: null,
  refetch: jest.fn(),
});
const fallo = () => ({
  data: undefined,
  isPending: false,
  isError: true,
  isFetching: false,
  error: { response: { status: 500 } },
  refetch: jest.fn(),
});

const CATALOGO = [
  { code: "courier", name: "Courier", monthlyAmount: 49, active: true },
  { code: "sunat", name: "Facturación electrónica", monthlyAmount: 39, active: true },
  { code: "marketplace", name: "Marketplace", monthlyAmount: 29, active: true },
  // Apagado en el catálogo, con un precio provisional: la fila dice «Próximamente» y no muestra precio.
  { code: "crm_pau", name: "CRM chat + Pau", monthlyAmount: 119, active: false },
];

const usoDe = (over: Partial<PlatformUsage["rows"][number]> = {}): PlatformUsage => ({
  generatedAt: "",
  from: "2026-11-10",
  to: "2026-12-09",
  rows: [
    {
      companyId: "c1",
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
    },
  ],
});

const cliente = (over: Partial<AdminClient> = {}): AdminClient => ({
  userId: "u1",
  state: "PAYING",
  chargeInProgress: false,
  access: "OK",
  plan: "Plan Base",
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
  firstPaymentAt: null,
  lastPaymentAt: null,
  lastPaymentAmount: null,
  paymentsCount: 1,
  totalPaid: 99,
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

const dueño: UserSummary = {
  id: "u1",
  name: "Dueño",
  surname: "Prueba",
  email: "dueno@ejemplo.test",
  phoneNumber: "+51 999 888 777",
  companyId: "c1",
  roleName: "ADMINISTRADOR",
  status: true,
  createdAt: null,
  lastSignInAt: null,
};

const fuente = (clients: AdminClient[]): AdminClients => ({
  generatedAt: "",
  today: "2026-12-10",
  accessDeadline: null,
  pilotCompanyIds: [],
  exemptCompanyIds: [],
  suspendedCompanyIds: [],
  accessOverrides: [],
  accessWithoutSubscription: null,
  acquisitionChannels: [],
  clients,
});

function fila(client: AdminClient | null, over: { users?: UserSummary[]; conEmpresa?: boolean } = {}): ClientRow {
  const [row] = buildClientRows({
    companies: [{ id: "c1", name: "Empresa c1", userId: "u1", stores: [] }],
    clients: fuente(client ? [client] : []),
    users: over.users ?? [dueño],
    usage: null,
    now: NOW,
  });
  return row;
}

const oferta = (over: Partial<AdminOffer> = {}): AdminOffer => ({
  id: "o1",
  userId: "u1",
  companyId: "c1",
  addOnCode: "courier",
  channel: "WHATSAPP",
  discount: "NONE",
  message: "Hola",
  responsible: null,
  createdAt: "2026-12-08T15:00:00Z",
  createdBy: "admin1",
  ...over,
});

let uuids = 0;
beforeAll(() => {
  // jsdom no trae randomUUID; el navegador sí.
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}`,
  });
});

beforeEach(() => {
  mockOfrecer.mockReset().mockResolvedValue({ id: "o1" });
  mockHooks.overview = ok({ addOnCatalog: CATALOGO });
  mockHooks.usage = ok(usoDe());
  mockHooks.sunat = ok({ sunat: { ok: true, rows: [] } });
  mockHooks.offers = ok([]);
  mockHooks.vacio = ok([]);
});

const pintar = (row: ClientRow) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FichaAddOns row={row} />
    </QueryClientProvider>,
  );

/** La fila de la tabla de add-ons que lleva ese nombre. */
const filaDe = (nombre: string) => {
  const celda = within(screen.getByRole("table", { name: "Add-ons del negocio" })).getByText(nombre);
  return within(celda.closest("tr") as HTMLElement);
};

const tarjeta = (nombre: string) => within(screen.getByRole("region", { name: nombre }));

describe("tarjeta «Suscripción»", () => {
  it("muestraSuscripcionConTotal", () => {
    const row = fila(
      cliente({
        planMrr: 99,
        addOnsMrr: 49,
        mrr: 148,
        nextAmount: 148,
        nextChargeDate: "2026-12-25",
        addOns: [{ code: "courier", name: "Courier", amount: 49, endDate: "2027-01-24", manual: false }],
      }),
    );
    pintar(row);
    const s = tarjeta("Suscripción");
    expect(s.getByText("Plan actual").nextElementSibling).toHaveTextContent("Plan Base");
    expect(s.getByText("MRR del plan").nextElementSibling).toHaveTextContent("S/ 99.00");
    expect(s.getByText("Add-ons").nextElementSibling).toHaveTextContent("S/ 49.00 /mes");
    expect(s.getByText("Total mensual").nextElementSibling).toHaveTextContent("S/ 148.00");
    expect(s.getByText("Ciclo").nextElementSibling).toHaveTextContent("Mensual");
    expect(s.getByText("Próximo pago").nextElementSibling).toHaveTextContent("S/ 148.00 el 25-12-2026");
    expect(s.getByText("Método de pago").nextElementSibling).toHaveTextContent("Flow");
    expect(s.getByText("Estado").nextElementSibling).toHaveTextContent("Paga");
  });

  it("con un ms-subscription viejo (sin planMrr ni addOnsMrr) el total sale del MRR y el add-on dice «—» sin «/mes»", () => {
    const viejo = cliente({ mrr: 148 }) as Partial<AdminClient>;
    delete viejo.planMrr;
    delete viejo.addOnsMrr;
    pintar(fila(viejo as AdminClient));
    const s = tarjeta("Suscripción");
    expect(s.getByText("MRR del plan").nextElementSibling).toHaveTextContent(/^—$/);
    expect(s.getByText("Add-ons").nextElementSibling).toHaveTextContent(/^—$/);
    expect(s.getByText("Total mensual").nextElementSibling).toHaveTextContent(/^S\/ 148\.00$/);
    expect(s.queryByText(/NaN|undefined/)).not.toBeInTheDocument();
  });

  it("si ni el MRR se conoce, el total es «—» y no «NaN»", () => {
    const viejo = cliente() as Partial<AdminClient>;
    delete viejo.planMrr;
    delete viejo.addOnsMrr;
    delete viejo.mrr;
    pintar(fila(viejo as AdminClient));
    const s = tarjeta("Suscripción");
    expect(s.getByText("Total mensual").nextElementSibling).toHaveTextContent(/^—$/);
    expect(s.getByText("Add-ons").nextElementSibling).toHaveTextContent(/^—$/);
  });

  it("un plan de 365 días o más es anual", () => {
    pintar(fila(cliente({ durationDays: 365 })));
    expect(tarjeta("Suscripción").getByText("Ciclo").nextElementSibling).toHaveTextContent("Anual");
  });

  it("sin cobro programado el próximo pago es «—»", () => {
    pintar(fila(cliente({ nextAmount: null, nextChargeDate: null })));
    expect(tarjeta("Suscripción").getByText("Próximo pago").nextElementSibling).toHaveTextContent(/^—$/);
  });

  it("en mora dice lo que debe, no un próximo pago", () => {
    pintar(fila(cliente({ state: "OVERDUE", nextAmount: 99, nextChargeDate: "2026-12-01" })));
    const s = tarjeta("Suscripción");
    expect(s.getByText("Debe").nextElementSibling).toHaveTextContent("S/ 99.00 el 01-12-2026");
    expect(s.queryByText("Próximo pago")).not.toBeInTheDocument();
    expect(s.getByText("Estado").nextElementSibling).toHaveTextContent("En mora");
  });

  it("sin suscripción lo dice y la tarjeta de add-ons sigue", () => {
    pintar(fila(null));
    expect(tarjeta("Suscripción").getByText("Sin suscripción registrada.")).toBeInTheDocument();
    expect(tarjeta("Suscripción").queryByText("Plan actual")).not.toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Add-ons del negocio" })).toBeInTheDocument();
  });
});

describe("tarjeta «Add-ons del negocio»", () => {
  it("tablaConEstadosYUso", () => {
    mockHooks.usage = ok(usoDe({ shalomOlvaGuides: 12, marketplaceOrders: 0 }));
    mockHooks.sunat = ok({ sunat: { ok: true, rows: [{ companyId: "c1", count: 7 }] } });
    pintar(
      fila(
        cliente({
          planMrr: 99,
          addOnsMrr: 49,
          addOns: [{ code: "courier", name: "Courier", amount: 49, endDate: null, manual: false }],
        }),
      ),
    );

    const card = tarjeta("Add-ons del negocio");
    expect(card.getByText("contratado contra uso real")).toBeInTheDocument();
    expect(
      within(screen.getByRole("table", { name: "Add-ons del negocio" }))
        .getAllByRole("columnheader")
        .map((c) => c.textContent),
    ).toEqual(["Add-on", "Estado", "Uso real", "Ingreso por mes"]);

    const courier = filaDe("Courier (Shalom/Olva)");
    expect(courier.getByText("Contratado")).toBeInTheDocument();
    expect(courier.getByText("12 guías / 30 d")).toBeInTheDocument();
    expect(courier.getByText("S/ 49.00")).toBeInTheDocument();
    expect(courier.queryByRole("button", { name: /Ofrecer/ })).not.toBeInTheDocument();

    // Usa SUNAT sin tenerlo: Sin cobrar, con «Ofrecer» y sin ingreso.
    const sunat = filaDe("Facturación Electrónica");
    expect(sunat.getByText("Sin cobrar")).toBeInTheDocument();
    expect(sunat.getByText("7 comprobantes / 30 d")).toBeInTheDocument();
    expect(sunat.getByRole("button", { name: "Ofrecer Facturación Electrónica" })).toBeInTheDocument();
    expect(sunat.queryByText("S/ 0")).not.toBeInTheDocument();

    const marketplace = filaDe("Marketplace");
    expect(marketplace.getByText("No tiene")).toBeInTheDocument();
    expect(marketplace.getByText("0 pedidos / 30 d")).toBeInTheDocument();
    expect(marketplace.getByRole("button", { name: "Ofrecer Marketplace" })).toBeInTheDocument();
  });

  it("marketplaceViejo: con un ms-ventas viejo el uso de Marketplace es «—», no «undefined pedidos»", () => {
    const fila0 = { ...usoDe().rows[0] } as Partial<PlatformUsage["rows"][number]>;
    delete fila0.marketplaceOrders;
    mockHooks.usage = ok({ ...usoDe(), rows: [fila0 as PlatformUsage["rows"][number]] });
    pintar(fila(cliente({ addOns: [{ code: "marketplace", name: "Marketplace", amount: 29, endDate: null, manual: false }] })));
    const marketplace = filaDe("Marketplace");
    expect(marketplace.getByText("Contratado")).toBeInTheDocument();
    expect(marketplace.getByText("—")).toBeInTheDocument();
    expect(marketplace.queryByText("No lo usa")).not.toBeInTheDocument();
    expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Paga add-ons que no usa/)).not.toBeInTheDocument();
  });

  it("las filas van en el orden del jefe y las que no se pueden vender dicen «Próximamente» sin precio", () => {
    pintar(fila(cliente()));
    const nombres = within(screen.getByRole("table", { name: "Add-ons del negocio" }))
      .getAllByRole("row")
      .slice(1)
      .map((r) => r.querySelector("td")?.textContent ?? "");
    expect(nombres[0]).toContain("Courier (Shalom/Olva)");
    expect(nombres[1]).toContain("Facturación Electrónica");
    expect(nombres[2]).toContain("Marketplace");
    expect(nombres[3]).toContain("Agentes IA");
    expect(nombres[4]).toContain("POWIP Payment");

    for (const nombre of ["Agentes IA", "POWIP Payment"]) {
      const f = filaDe(nombre);
      expect(f.getByText("Próximamente")).toBeInTheDocument();
      // El catálogo tiene S/ 119 provisional para Agentes IA: no se muestra.
      expect(f.queryByText(/S\//)).not.toBeInTheDocument();
      expect(f.queryByRole("button", { name: /Ofrecer/ })).not.toBeInTheDocument();
    }
    // Las filas a la venta muestran el precio del catálogo.
    expect(filaDe("Courier (Shalom/Olva)").getByText("S/ 49.00 /mes")).toBeInTheDocument();
  });

  it("un add-on regalado muestra «S/ 0» de ingreso", () => {
    pintar(
      fila(
        cliente({
          addOns: [{ code: "sunat", name: "Facturación electrónica", amount: 0, endDate: null, manual: true }],
        }),
      ),
    );
    const sunat = filaDe("Facturación Electrónica");
    expect(sunat.getByText("Sin cobrar")).toBeInTheDocument();
    expect(sunat.getByText("S/ 0")).toBeInTheDocument();
    expect(sunat.queryByRole("button", { name: /Ofrecer/ })).not.toBeInTheDocument();
  });

  it("avisoSinCobrar", () => {
    mockHooks.sunat = ok({ sunat: { ok: true, rows: [{ companyId: "c1", count: 3 }] } });
    pintar(fila(cliente()));
    expect(
      screen.getByText("⚠ Tiene add-ons que no estás cobrando: revisá si son de regalo o cargalos a la suscripción."),
    ).toBeInTheDocument();
    expect(screen.queryByText("⚠ Paga add-ons que no usa: riesgo de baja.")).not.toBeInTheDocument();
  });

  it("avisoPagaYNoUsa", () => {
    // Paga el courier y no hizo ninguna guía.
    mockHooks.usage = ok(usoDe({ shalomOlvaGuides: 0 }));
    pintar(fila(cliente({ addOns: [{ code: "courier", name: "Courier", amount: 49, endDate: null, manual: false }] })));
    expect(screen.getByText("⚠ Paga add-ons que no usa: riesgo de baja.")).toBeInTheDocument();
    expect(screen.queryByText(/Tiene add-ons que no estás cobrando/)).not.toBeInTheDocument();
    const courier = filaDe("Courier (Shalom/Olva)");
    expect(courier.getByText("No lo usa")).toBeInTheDocument();
    expect(courier.getByText("No lo usa")).toHaveClass("text-pc-bad");
  });

  it("sin nada que avisar no hay avisos", () => {
    pintar(fila(cliente()));
    expect(screen.queryByText(/⚠/)).not.toBeInTheDocument();
  });

  it("usoNoDisponibleMuestraGuion", () => {
    mockHooks.sunat = ok({ sunat: { ok: false } });
    pintar(
      fila(
        cliente({
          addOns: [{ code: "sunat", name: "Facturación electrónica", amount: 39, endDate: null, manual: false }],
        }),
      ),
    );
    const sunat = filaDe("Facturación Electrónica");
    expect(sunat.getByText("Contratado")).toBeInTheDocument();
    expect(sunat.getByText("—")).toBeInTheDocument();
    // Sin poder medir el uso no se dice que no lo usa.
    expect(sunat.queryByText("No lo usa")).not.toBeInTheDocument();
    expect(screen.queryByText(/riesgo de baja/)).not.toBeInTheDocument();
  });

  it("si el uso de la plataforma o el de SUNAT todavía carga o falla, el uso es «—» y el resto se ve", () => {
    mockHooks.usage = fallo();
    mockHooks.sunat = cargando();
    pintar(fila(cliente()));
    expect(filaDe("Courier (Shalom/Olva)").getByText("—")).toBeInTheDocument();
    expect(filaDe("Facturación Electrónica").getByText("—")).toBeInTheDocument();
    expect(filaDe("Marketplace").getByText("—")).toBeInTheDocument();
    expect(filaDe("Marketplace").getByText("No tiene")).toBeInTheDocument();
  });

  it("mientras el catálogo carga la tarjeta muestra su estado de carga y la suscripción sigue", () => {
    mockHooks.overview = cargando();
    pintar(fila(cliente()));
    expect(screen.getByRole("status", { name: /Cargando/ })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Add-ons del negocio" })).not.toBeInTheDocument();
    expect(tarjeta("Suscripción").getByText("Plan actual")).toBeInTheDocument();
  });

  it("un servidor sin addOnCatalog no rompe la tarjeta: todo queda «Próximamente» y sin «Ofrecer»", () => {
    mockHooks.overview = ok({});
    pintar(fila(cliente()));
    expect(screen.getByRole("table", { name: "Add-ons del negocio" })).toBeInTheDocument();
    expect(filaDe("Courier (Shalom/Olva)").getByText("Próximamente")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ofrecer/ })).not.toBeInTheDocument();
  });

  it("clienteSinEmpresa: «—» en Uso real, sin «No lo usa» ni avisos de datos que faltan", () => {
    const [sinEmpresa] = buildClientRows({
      companies: [],
      clients: fuente([
        cliente({
          addOns: [
            { code: "courier", name: "Courier", amount: 49, endDate: null, manual: false },
            { code: "sunat", name: "Facturación electrónica", amount: 0, endDate: null, manual: true },
          ],
        }),
      ]),
      users: [dueño],
      usage: null,
      now: NOW,
    });
    expect(sinEmpresa.companyId).toBeNull();
    pintar(sinEmpresa);

    const courier = filaDe("Courier (Shalom/Olva)");
    expect(courier.getByText("Contratado")).toBeInTheDocument();
    expect(courier.getByText("—")).toBeInTheDocument();
    expect(courier.queryByText("No lo usa")).not.toBeInTheDocument();
    // Regalado: sin cobrar, S/ 0.
    const sunat = filaDe("Facturación Electrónica");
    expect(sunat.getByText("Sin cobrar")).toBeInTheDocument();
    expect(sunat.getByText("—")).toBeInTheDocument();
    expect(sunat.getByText("S/ 0")).toBeInTheDocument();
    // Sin add-on y sin uso que medir: «No tiene».
    const marketplace = filaDe("Marketplace");
    expect(marketplace.getByText("No tiene")).toBeInTheDocument();
    expect(marketplace.getByText("—")).toBeInTheDocument();

    expect(screen.queryByText(/Sin datos de uso/)).not.toBeInTheDocument();
    expect(screen.queryByText(/riesgo de baja/)).not.toBeInTheDocument();
    // Lo único que avisa es el add-on regalado.
    expect(screen.getByText(/Tiene add-ons que no estás cobrando/)).toBeInTheDocument();
  });

  it("si el catálogo falla lo dice dentro de la tarjeta", () => {
    mockHooks.overview = fallo();
    pintar(fila(cliente()));
    expect(screen.getByText(/No se pudo leer/)).toBeInTheDocument();
    expect(tarjeta("Suscripción").getByText("Plan actual")).toBeInTheDocument();
  });

  it("sin dueño no hay botones «Ofrecer»", () => {
    mockHooks.sunat = ok({ sunat: { ok: true, rows: [{ companyId: "c1", count: 3 }] } });
    const row = { ...fila(cliente()), ownerId: null };
    pintar(row);
    expect(filaDe("Facturación Electrónica").getByText("Sin cobrar")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ofrecer/ })).not.toBeInTheDocument();
  });

  it("ofrecerAbreElDialogo", async () => {
    pintar(fila(cliente()));
    fireEvent.click(screen.getByRole("button", { name: "Ofrecer Courier (Shalom/Olva)" }));
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByText("Ofrecer: Courier (Shalom/Olva)")).toBeInTheDocument();
    expect(within(dialogo).getByText("A: Empresa c1 · Oportunidad: Courier (Shalom/Olva)")).toBeInTheDocument();

    // Lleva la empresa, el dueño y su contacto.
    fireEvent.click(within(dialogo).getByRole("button", { name: "Registrar oferta" }));
    await waitFor(() => expect(mockOfrecer).toHaveBeenCalledTimes(1));
    expect(mockOfrecer).toHaveBeenCalledWith(
      "u1",
      expect.objectContaining({ companyId: "c1", addOnCode: "courier", channel: "WHATSAPP" }),
    );
    expect(await within(dialogo).findByRole("link", { name: "Abrir WhatsApp" })).toHaveAttribute(
      "href",
      expect.stringContaining("https://wa.me/51999888777?text="),
    );

    fireEvent.click(within(dialogo).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("si no se conoce el teléfono del dueño la oferta se registra sin enlace", async () => {
    pintar(fila(cliente(), { users: [] }));
    fireEvent.click(screen.getByRole("button", { name: "Ofrecer Courier (Shalom/Olva)" }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Registrar oferta" }));
    expect(await within(dialogo).findByText("Oferta registrada")).toBeInTheDocument();
    expect(within(dialogo).queryByRole("link", { name: "Abrir WhatsApp" })).not.toBeInTheDocument();
  });

  it("ofrecidoAntes", () => {
    mockHooks.offers = ok([
      oferta({ id: "viejo", createdAt: "2026-12-01T15:00:00Z", channel: "EMAIL" }),
      // Las 03:00 UTC del 06 son las 22:00 del 05 en Lima.
      oferta({ id: "nuevo", createdAt: "2026-12-06T03:00:00Z", channel: "CALL" }),
      // De otro dueño o de otro add-on: no cuentan.
      oferta({ id: "ajeno", userId: "u2", createdAt: "2026-12-09T15:00:00Z" }),
      oferta({ id: "otro-addon", addOnCode: "sunat", createdAt: "2026-12-09T15:00:00Z", channel: "EMAIL" }),
    ]);
    pintar(fila(cliente()));
    const courier = filaDe("Courier (Shalom/Olva)");
    expect(courier.getByText("Ofrecido el 05-12 (Llamada)")).toBeInTheDocument();
    expect(courier.getByRole("button", { name: "Ofrecer Courier (Shalom/Olva)" })).toBeInTheDocument();
    expect(filaDe("Facturación Electrónica").getByText("Ofrecido el 09-12 (Email)")).toBeInTheDocument();
    expect(filaDe("Marketplace").queryByText(/Ofrecido/)).not.toBeInTheDocument();
  });

  it("ofrecidoPorQuien: con responsable dice «por {quién}» antes del canal; sin él (o vacío) no lo inventa", () => {
    mockHooks.offers = ok([
      oferta({ id: "con", createdAt: "2026-12-05T15:00:00Z", channel: "CALL", responsible: "Alfa de ventas" }),
      oferta({ id: "vacio", addOnCode: "sunat", createdAt: "2026-12-06T15:00:00Z", channel: "EMAIL", responsible: "   " }),
      oferta({ id: "sin", addOnCode: "marketplace", createdAt: "2026-12-07T15:00:00Z", channel: "WHATSAPP", responsible: null }),
    ]);
    pintar(fila(cliente()));
    expect(filaDe("Courier (Shalom/Olva)").getByText("Ofrecido el 05-12 por Alfa de ventas (Llamada)")).toBeInTheDocument();
    expect(filaDe("Facturación Electrónica").getByText("Ofrecido el 06-12 (Email)")).toBeInTheDocument();
    expect(filaDe("Marketplace").getByText("Ofrecido el 07-12 (WhatsApp)")).toBeInTheDocument();
  });

  it("el código de la oferta se compara sin distinguir mayúsculas y el canal WhatsApp se nombra", () => {
    mockHooks.offers = ok([oferta({ addOnCode: "COURIER", channel: "WHATSAPP" })]);
    pintar(fila(cliente()));
    expect(filaDe("Courier (Shalom/Olva)").getByText("Ofrecido el 08-12 (WhatsApp)")).toBeInTheDocument();
  });

  it("si las ofertas no cargan, no se muestra nada de ofertas y la tabla sigue", () => {
    mockHooks.offers = fallo();
    pintar(fila(cliente()));
    expect(screen.queryByText(/Ofrecido/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ofrecer Courier (Shalom/Olva)" })).toBeInTheDocument();
  });
});

describe("en la ficha del cliente", () => {
  const pintarFicha = (row: ClientRow, clients: AdminClients) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ClienteFicha row={row} clients={clients} now={NOW} onOpenChange={jest.fn()} />
      </QueryClientProvider>,
    );

  const titulos = (ficha: HTMLElement) =>
    within(ficha)
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.firstChild?.textContent);

  it("las tarjetas van arriba de «Acceso y detalle», que ya no repite la suscripción", () => {
    const c = cliente({ scheduled: { plan: "Plan Pro", startDate: "2026-12-25", amount: 149 } });
    pintarFicha(fila(c), fuente([c]));
    const ficha = screen.getByRole("dialog");

    const orden = titulos(ficha);
    expect(orden).not.toContain("Suscripción y acceso");
    expect(orden.indexOf("Datos y contacto")).toBeLessThan(orden.indexOf("Suscripción"));
    expect(orden.indexOf("Suscripción")).toBeLessThan(orden.indexOf("Add-ons del negocio"));
    expect(orden.indexOf("Add-ons del negocio")).toBeLessThan(orden.indexOf("Acceso y detalle"));

    // Plan actual, pasarela, S/ por mes y próximo cobro viven solo en la tarjeta nueva.
    expect(within(ficha).getAllByText("Plan actual")).toHaveLength(1);
    for (const repetido of ["Pasarela", "S/ por mes", "Próximo cobro"]) {
      expect(within(ficha).queryByText(repetido)).not.toBeInTheDocument();
    }
    // Lo demás se queda donde estaba.
    for (const queda of ["Período", "Flow programada", "Pagos de plan", "Canal de adquisición"]) {
      expect(within(ficha).getByText(queda)).toBeInTheDocument();
    }
  });

  it("sin suscripción, «Acceso y detalle» solo dice el acceso a la app, si lo hay", () => {
    const sinSuscripcion = { ...fuente([]), accessDeadline: "2026-12-31", accessWithoutSubscription: "AVISO" as const };
    const { unmount } = pintarFicha(fila(null), sinSuscripcion);
    let ficha = screen.getByRole("dialog");
    expect(within(ficha).getByText("Sin suscripción registrada.")).toBeInTheDocument();
    expect(within(ficha).getByText("Acceso a la app: Aviso.")).toBeInTheDocument();
    unmount();

    pintarFicha(fila(null), fuente([]));
    ficha = screen.getByRole("dialog");
    expect(within(ficha).getByText("Sin suscripción registrada.")).toBeInTheDocument();
    expect(titulos(ficha)).not.toContain("Acceso y detalle");
  });
});
