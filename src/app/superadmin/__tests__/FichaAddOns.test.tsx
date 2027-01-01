/**
 * Tests: tarjetas «Suscripción» y «Add-ons del negocio» de la ficha del cliente (FEAT-37 T4-2). Desde T5-1 el estado,
 * el uso y el ingreso de cada add-on llegan en `row.addOns` de `admin/insights`: acá se prueba que se pintan; cómo se
 * calculan se prueba en ms-subscription. Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AdminClient, AdminClients, AdminOffer, InsightsRow, UserSummary } from "@/lib/superadmin/types";
import type { ClavePestaña } from "@/lib/superadmin/perfil";
import { ofrecerAddOn } from "@/services/superadminActions";
import { AddOnsDelNegocio, SuscripcionFicha } from "../_components/FichaAddOns";
import { PerfilEmpresa } from "../_components/PerfilEmpresa";
import { addOn, addOnsBase, clienteAdmin, fila as filaBase, usuario } from "./fixtures/insights";

jest.mock("@/services/superadminActions", () => ({ ofrecerAddOn: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const mockHooks: Record<string, unknown> = {};
jest.mock("@/hooks/useSuperadminData", () => ({
  useOffers: () => mockHooks.offers,
  // Solo para montar la ficha entera.
  useClientPayments: () => mockHooks.vacio,
  useAdminActions: () => mockHooks.vacio,
  useUsersSummary: () => mockHooks.vacio,
  // T5-4: «Operación (30 días)» tiene sus pruebas en OperacionFicha.test.tsx; acá se queda cargando.
  useCompanyProfile: () => ({ data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() }),
  useComprobantesEmpresa: () => ({ data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() }),
  // T5-3: el bloque «Activación» tiene sus pruebas en ActivacionFicha.test.tsx; acá se queda cargando.
  useActivacionDe: () => ({ data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() }),
  // T5-5: «Facturación» y «Avisos de cobro» se prueban en FacturacionFicha.test.tsx; acá se quedan cargando.
  useFacturasCliente: () => ({ data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() }),
  useAvisosCliente: () => ({ data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() }),
  useCobrosFlow: () => ({ data: undefined, isPending: true, isError: false, isFetching: false, error: null, refetch: jest.fn() }),
}));

const mockOfrecer = ofrecerAddOn as jest.Mock;

const NOW = new Date("2026-12-10T15:00:00Z");

const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });
const fallo = () => ({
  data: undefined,
  isPending: false,
  isError: true,
  isFetching: false,
  error: { response: { status: 500 } },
  refetch: jest.fn(),
});

const cliente = (over: Partial<AdminClient> = {}): AdminClient =>
  clienteAdmin("u1", { plan: "Plan Base", planMrr: 99, addOnsMrr: 0, durationDays: 30, subscriptionId: "s1", ...over });

const dueño: UserSummary = usuario("u1", { name: "Dueño", surname: "Prueba", phoneNumber: "+51 999 888 777", companyId: "c1" });

/** La fila de la empresa c1 tal como la manda el backend; por defecto con las cinco filas de add-ons sin nada. */
const fila = (client: AdminClient | null, over: Partial<InsightsRow> = {}): InsightsRow =>
  filaBase("c1", { owner: dueño, client, state: client?.state ?? "NEVER_PAID", ...over });

/** Las cinco filas del catálogo con los cambios dados por clave. */
const addOns = (cambios: Partial<Record<string, Partial<ReturnType<typeof addOn>>>>) =>
  addOnsBase().map((a) => (cambios[a.key] ? { ...a, ...cambios[a.key] } : a));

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
  mockHooks.offers = ok([]);
  mockHooks.vacio = ok([]);
});

const pintar = (row: InsightsRow) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SuscripcionFicha row={row} />
      <AddOnsDelNegocio row={row} />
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
        // D5-6: el total lo suma el backend (sin RUC extra); el mrr de 168 incluye un RUC extra de 20.
        monthlyTotal: 148,
        mrr: 168,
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
    expect(s.getByText("Estado").nextElementSibling).toHaveTextContent("Activo");
  });

  it("el total mensual es el del backend (monthlyTotal), no la suma en el navegador", () => {
    pintar(fila(cliente({ planMrr: 99, addOnsMrr: 49, monthlyTotal: 150, mrr: 170 })));
    expect(tarjeta("Suscripción").getByText("Total mensual").nextElementSibling).toHaveTextContent(/^S\/ 150\.00$/);
  });

  it("con un ms-subscription viejo (sin monthlyTotal) el total sale del MRR", () => {
    pintar(fila(cliente({ planMrr: 99, addOnsMrr: 49, mrr: 148 })));
    expect(tarjeta("Suscripción").getByText("Total mensual").nextElementSibling).toHaveTextContent(/^S\/ 148\.00$/);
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

  it("sin datos de suscripciones (estado null) no dice «Sin suscripción»", () => {
    pintar(fila(null, { state: null }));
    expect(tarjeta("Suscripción").getByText("sin datos de suscripciones")).toBeInTheDocument();
  });
});

describe("tarjeta «Add-ons del negocio»", () => {
  it("pinta el estado, el uso y el ingreso que trae la fila, en el orden en que llegan", () => {
    pintar(
      fila(cliente(), {
        addOns: addOns({
          courier: { status: "CONTRATADO", usage: 12, usageText: "12 guías / 30 d", monthlyIncome: 49, owned: true, offerable: false },
          sunat: { status: "SIN_COBRAR", usage: 7, usageText: "7 comprobantes / 30 d" },
          marketplace: { usage: 0, usageText: "0 pedidos / 30 d" },
        }),
      }),
    );

    expect(tarjeta("Add-ons del negocio").getByText("contratado contra uso real")).toBeInTheDocument();
    const tabla = within(screen.getByRole("table", { name: "Add-ons del negocio" }));
    expect(tabla.getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["Add-on", "Estado", "Uso real", "Ingreso por mes"]);
    const nombres = tabla.getAllByRole("row").slice(1).map((r) => r.querySelector("td")?.textContent ?? "");
    expect(nombres.map((n) => n.replace(/S\/.*$/, "").trim())).toEqual([
      "🚚 Courier (Shalom/Olva)",
      "🧾 Facturación Electrónica",
      "🛒 Marketplace",
      "🤖 Agentes IA",
      "⚡ POWIP Payment",
    ]);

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

  it("las que no se pueden vender dicen «Próximamente» sin precio; las demás muestran el del catálogo", () => {
    pintar(fila(cliente(), { addOns: addOns({ ia: { monthlyPrice: 119 } }) }));
    for (const nombre of ["Agentes IA", "POWIP Payment"]) {
      const f = filaDe(nombre);
      expect(f.getByText("Próximamente")).toBeInTheDocument();
      // El catálogo tiene un precio provisional para Agentes IA: no se muestra.
      expect(f.queryByText(/S\//)).not.toBeInTheDocument();
      expect(f.queryByRole("button", { name: /Ofrecer/ })).not.toBeInTheDocument();
    }
    expect(filaDe("Courier (Shalom/Olva)").getByText("S/ 49.00 /mes")).toBeInTheDocument();
  });

  it("un add-on regalado muestra «S/ 0» de ingreso", () => {
    pintar(fila(cliente(), { addOns: addOns({ sunat: { status: "SIN_COBRAR", monthlyIncome: 0, owned: true, offerable: false } }) }));
    const sunat = filaDe("Facturación Electrónica");
    expect(sunat.getByText("Sin cobrar")).toBeInTheDocument();
    expect(sunat.getByText("S/ 0")).toBeInTheDocument();
    expect(sunat.queryByRole("button", { name: /Ofrecer/ })).not.toBeInTheDocument();
  });

  it("avisoSinCobrar", () => {
    pintar(fila(cliente(), { addOns: addOns({ sunat: { status: "SIN_COBRAR", usage: 3, usageText: "3 comprobantes / 30 d" } }) }));
    expect(
      screen.getByText("⚠ Tiene add-ons que no estás cobrando: revisá si son de regalo o cargalos a la suscripción."),
    ).toBeInTheDocument();
    expect(screen.queryByText("⚠ Paga add-ons que no usa: riesgo de baja.")).not.toBeInTheDocument();
  });

  it("avisoPagaYNoUsa", () => {
    pintar(
      fila(cliente(), {
        addOns: addOns({
          courier: { status: "CONTRATADO", usage: 0, usageText: "0 guías / 30 d", monthlyIncome: 49, notUsed: true, owned: true, offerable: false },
        }),
      }),
    );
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

  it("un uso que no se pudo medir llega como «—» y no se dice que no lo usa", () => {
    pintar(
      fila(cliente(), {
        addOns: addOns({ sunat: { status: "CONTRATADO", usageText: "—", usageUnknown: true, monthlyIncome: 39, owned: true, offerable: false } }),
      }),
    );
    const sunat = filaDe("Facturación Electrónica");
    expect(sunat.getByText("Contratado")).toBeInTheDocument();
    expect(sunat.getByText("—")).toBeInTheDocument();
    expect(sunat.queryByText("No lo usa")).not.toBeInTheDocument();
    expect(screen.queryByText(/riesgo de baja/)).not.toBeInTheDocument();
  });

  it("sin datos de add-ons (el backend no pudo leer el catálogo) lo dice, sin tabla, y la suscripción sigue", () => {
    pintar(fila(cliente(), { addOns: null }));
    expect(tarjeta("Add-ons del negocio").getByText("sin datos de add-ons")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Add-ons del negocio" })).not.toBeInTheDocument();
    expect(tarjeta("Suscripción").getByText("Plan actual")).toBeInTheDocument();
  });

  it("sin dueño no hay botones «Ofrecer»", () => {
    pintar(fila(cliente(), { ownerId: null, addOns: addOns({ sunat: { status: "SIN_COBRAR" } }) }));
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
    expect(mockOfrecer).toHaveBeenCalledWith("u1", expect.objectContaining({ companyId: "c1", addOnCode: "courier", channel: "WHATSAPP" }));
    expect(await within(dialogo).findByRole("link", { name: "Abrir WhatsApp" })).toHaveAttribute(
      "href",
      expect.stringContaining("https://wa.me/51999888777?text="),
    );

    fireEvent.click(within(dialogo).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("si no se conoce el teléfono del dueño la oferta se registra sin enlace", async () => {
    pintar(fila(cliente(), { owner: null, team: [] }));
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
  const pintarFicha = (row: InsightsRow, clients: AdminClients, pestañaInicial: ClavePestaña = "suscripcion") =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <PerfilEmpresa row={row} clients={clients} now={NOW} empresasDelDueño={[]} pestañaInicial={pestañaInicial} />
      </QueryClientProvider>,
    );

  const titulos = (ficha: HTMLElement) =>
    within(ficha)
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.firstChild?.textContent);

  it("las tarjetas van arriba de «Acceso y detalle», que ya no repite la suscripción", () => {
    const c = cliente({ scheduled: { plan: "Plan Pro", startDate: "2026-12-25", amount: 149 } });
    pintarFicha(fila(c), fuente([c]));
    const ficha = screen.getByRole("region", { name: "Perfil 360" });

    // En el Perfil 360 cada tarjeta vive en su pestaña: «Suscripción» y «Acceso y detalle» en Suscripción, «Add-ons del
    // negocio» en Integraciones y «Datos y contacto» en Salud.
    const orden = titulos(ficha);
    expect(orden).not.toContain("Suscripción y acceso");
    expect(orden.indexOf("Suscripción")).toBeGreaterThanOrEqual(0);
    expect(orden.indexOf("Suscripción")).toBeLessThan(orden.indexOf("Acceso y detalle"));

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

  it("«Add-ons del negocio» está en la pestaña Integraciones y «Datos y contacto» en Salud, ya no en una sola columna", () => {
    const c = cliente();
    const { unmount } = pintarFicha(fila(c), fuente([c]), "integraciones");
    const enIntegraciones = titulos(screen.getByRole("region", { name: "Perfil 360" }));
    expect(enIntegraciones).toContain("Add-ons del negocio");
    expect(enIntegraciones).not.toContain("Suscripción");
    unmount();

    pintarFicha(fila(c), fuente([c]), "salud");
    expect(titulos(screen.getByRole("region", { name: "Perfil 360" }))).toContain("Datos y contacto");
  });

  it("sin suscripción, «Acceso y detalle» solo dice el acceso a la app, si lo hay", () => {
    const sinSuscripcion = { ...fuente([]), accessDeadline: "2026-12-31", accessWithoutSubscription: "AVISO" as const };
    const { unmount } = pintarFicha(fila(null, { access: "Aviso" }), sinSuscripcion);
    let ficha = screen.getByRole("region", { name: "Perfil 360" });
    expect(within(ficha).getByText("Sin suscripción registrada.")).toBeInTheDocument();
    expect(within(ficha).getByText("Acceso a la app: Aviso.")).toBeInTheDocument();
    unmount();

    pintarFicha(fila(null), fuente([]));
    ficha = screen.getByRole("region", { name: "Perfil 360" });
    expect(within(ficha).getByText("Sin suscripción registrada.")).toBeInTheDocument();
    expect(titulos(ficha)).not.toContain("Acceso y detalle");
  });
});
