import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ShippingRulesTab from "../ShippingRulesTab";
import { deleteShippingRule, listShippingRules, quoteShipping, saveShippingRule } from "../../shippingService";
import type { ShippingRule, ShippingRulesList } from "../../types";

const mockGuiasV23 = jest.fn(() => false);
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => mockGuiasV23() }));
jest.mock("../../shippingService", () => ({
  ...jest.requireActual("../../shippingService"),
  listShippingRules: jest.fn(),
  saveShippingRule: jest.fn(),
  deleteShippingRule: jest.fn(),
  quoteShipping: jest.fn(),
}));
jest.mock("@/components/shalom/ShalomAgencyField", () => ({
  ShalomAgencyField: ({ label, onSelect }: { label: string; onSelect: (a: Record<string, string>) => void }) => (
    <button type="button" onClick={() => onSelect({ id_agencia: "77", nombre_agencia: "LUYA", api_name: "LUYA" })}>
      {label}: elegir LUYA
    </button>
  ),
}));

const storeRule: ShippingRule = {
  mode: "LIMA_PROV",
  fixedAmount: null,
  limaAmount: 10,
  callaoAmount: null,
  provinciaAmount: 15,
  extraAmount: null,
  freeFrom: null,
  courierIds: ["c-moto"],
  zones: [],
  exceptions: [],
  marketplaceMode: null,
  marketplaceCourierId: null,
  marketplacePoint: null,
  marketplacePointKey: null,
  updatedAt: "2026-12-03 10:00:00+00",
};

const list = (patch: Partial<ShippingRulesList> = {}, rule: ShippingRule | null = storeRule): ShippingRulesList => ({
  stores: [
    {
      storeId: "s1",
      storeName: "Tienda Centro",
      cards: [
        { storeId: "s1", channelId: null, channelType: null, label: "Toda la tienda", rule, usesStoreRule: false },
        { storeId: "s1", channelId: "ch-web", channelType: "WEB", label: "Web", rule: null, usesStoreRule: true },
        {
          storeId: "s1",
          channelId: "ch-wa",
          channelType: "WHATSAPP",
          label: "WhatsApp ventas",
          rule: { ...storeRule, mode: "FREE", limaAmount: null, provinciaAmount: null, courierIds: [] },
          usesStoreRule: false,
        },
      ],
    },
  ],
  withoutRule: rule ? [] : [{ storeId: "s1", storeName: "Tienda Centro", channelId: null, label: "Toda la tienda" }],
  couriers: [
    { courierId: "c-moto", name: "Moto Juan", integration: null, deliveryMode: "DOMICILIO", tariffKind: "MANUAL" },
    { courierId: "c-shalom", name: "Shalom", integration: "SHALOM", deliveryMode: "AGENCIA", tariffKind: "API" },
    { courierId: "c-nuevo", name: "Nuevo", integration: null, deliveryMode: null, tariffKind: "SIN_TARIFA" },
  ],
  zones: [{ zoneId: "z1", name: "Lima Top" }],
  capabilities: { canManage: true, canSeeCosts: true },
  ...patch,
});
const card = (name: string) => screen.findByRole("article", { name: `Tienda Centro · ${name}` });

beforeEach(() => jest.clearAllMocks());

describe("Envíos por canal (FEAT-39 T3)", () => {
  it("muestra una tarjeta por tienda y canal; un canal sin regla propia usa la de la tienda", async () => {
    (listShippingRules as jest.Mock).mockResolvedValue(list());
    render(<ShippingRulesTab companyId="co-1" />);
    const store = await card("Toda la tienda");
    expect(store).toHaveTextContent("Lima S/ 10.00 · Callao igual que Lima · Provincia S/ 15.00");
    expect(store).toHaveTextContent("Couriers: Moto Juan");
    const web = await card("Web");
    expect(web).toHaveTextContent("Usa la regla de «Toda la tienda»");
    expect(web).toHaveTextContent("Lima S/ 10.00");
    expect(within(web).queryByRole("button", { name: /Quitar regla/ })).not.toBeInTheDocument();
    expect(await card("WhatsApp ventas")).toHaveTextContent("Envío gratis");
    expect(screen.queryByRole("status", { name: "Canales sin regla" })).not.toBeInTheDocument();
  });

  it("avisa las tarjetas sin regla y «Configurar» abre el editor; guarda la regla de la tienda", async () => {
    (listShippingRules as jest.Mock).mockResolvedValue(list({}, null));
    (saveShippingRule as jest.Mock).mockResolvedValue(list());
    render(<ShippingRulesTab companyId="co-1" />);
    const warning = await screen.findByRole("status", { name: "Canales sin regla" });
    expect(warning).toHaveTextContent("1 tarjeta sin regla");
    fireEvent.click(within(warning).getByRole("button", { name: "Configurar Tienda Centro · Toda la tienda" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("radio", { name: "Lima / Provincia" }));
    fireEvent.change(within(dialog).getByLabelText("Lima (S/)"), { target: { value: "10" } });
    fireEvent.change(within(dialog).getByLabelText("Provincia (S/)"), { target: { value: "15,50" } });
    fireEvent.change(within(dialog).getByLabelText("Envío gratis desde (S/)"), { target: { value: "150" } });
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /Moto Juan/ }));
    expect(within(dialog).getByRole("checkbox", { name: /Nuevo/ })).toHaveAccessibleName(/Sin tarifa/);
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    await waitFor(() =>
      expect(saveShippingRule).toHaveBeenCalledWith("co-1", "s1", null, {
        mode: "LIMA_PROV",
        fixedAmount: null,
        limaAmount: 10,
        callaoAmount: null,
        provinciaAmount: 15.5,
        extraAmount: null,
        freeFrom: 150,
        courierIds: ["c-moto"],
        zones: [],
        exceptions: [],
        marketplaceMode: null,
        marketplaceCourierId: null,
        marketplacePoint: null,
        marketplacePointKey: null,
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("FEAT-43: «Cliente paga al recibir» solo se ofrece con la versión 2.3, se guarda, y un courier que no acepta no se elige", async () => {
    (listShippingRules as jest.Mock).mockResolvedValue(
      list({ couriers: [
        { courierId: "c-moto", name: "Moto Juan", integration: null, deliveryMode: "DOMICILIO", tariffKind: "MANUAL", aceptaClientePaga: false },
        { courierId: "c-shalom", name: "Shalom", integration: "SHALOM", deliveryMode: "AGENCIA", tariffKind: "API", aceptaClientePaga: true },
      ] as ShippingRulesList["couriers"] }, null),
    );
    (saveShippingRule as jest.Mock).mockResolvedValue(list());
    const abrir = async () => {
      const aviso = await screen.findByRole("status", { name: "Canales sin regla" });
      fireEvent.click(within(aviso).getByRole("button", { name: "Configurar Tienda Centro · Toda la tienda" }));
      return screen.findByRole("dialog");
    };
    const { unmount } = render(<ShippingRulesTab companyId="co-1" />);
    expect(within(await abrir()).queryByRole("radio", { name: /Cliente paga al recibir/ })).not.toBeInTheDocument();
    unmount();
    mockGuiasV23.mockReturnValue(true);
    try {
      render(<ShippingRulesTab companyId="co-1" />);
      const dialog = await abrir();
      fireEvent.click(within(dialog).getByRole("radio", { name: /Cliente paga al recibir/ }));
      expect(within(dialog).getByRole("checkbox", { name: /Moto Juan/ })).toBeDisabled();
      fireEvent.click(within(dialog).getByRole("checkbox", { name: /Shalom/ }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(saveShippingRule).toHaveBeenCalledWith("co-1", "s1", null, expect.objectContaining({ mode: "CUSTOMER", freeFrom: null, courierIds: ["c-shalom"] })),
      );
    } finally {
      mockGuiasV23.mockReturnValue(false);
    }
  });

  it("un canal sin regla empieza con la de la tienda; agrega excepciones por distritos y por agencia", async () => {
    (listShippingRules as jest.Mock).mockResolvedValue(list());
    (saveShippingRule as jest.Mock).mockResolvedValue(list());
    render(<ShippingRulesTab companyId="co-1" />);
    fireEvent.click(within(await card("Web")).getByRole("button", { name: "Configurar Tienda Centro · Web" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Hoy este canal usa la regla de «Toda la tienda»");
    expect(within(dialog).getByLabelText("Lima (S/)")).toHaveValue("10");
    const save = within(dialog).getByRole("button", { name: "Guardar" });

    fireEvent.click(within(dialog).getByRole("button", { name: "Excepción por distritos" }));
    expect(save).toBeDisabled();
    expect(dialog).toHaveTextContent("Excepción 1: elige al menos un distrito");
    const first = within(dialog).getByRole("group", { name: "Excepción 1" });
    // Los distritos se eligen en su propia ventana (no estiran el editor).
    fireEvent.click(within(first).getByRole("button", { name: "Elegir distritos" }));
    const picker = await screen.findByRole("dialog", { name: "Distritos de la excepción 1" });
    fireEvent.change(within(picker).getByRole("searchbox"), { target: { value: "san isidro" } });
    fireEvent.click(within(within(picker).getByRole("group", { name: "Distritos de Lima / Lima" })).getByRole("checkbox", { name: "San Isidro" }));
    fireEvent.click(within(picker).getByRole("button", { name: "Listo" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Distritos de la excepción 1" })).not.toBeInTheDocument());
    expect(within(first).getByRole("button", { name: "Cambiar distritos" })).toBeInTheDocument();
    fireEvent.change(within(first).getByLabelText("Monto (S/)"), { target: { value: "5" } });

    fireEvent.click(within(dialog).getByRole("button", { name: "Excepción por agencia" }));
    const second = within(dialog).getByRole("group", { name: "Excepción 2" });
    expect(within(second).getByLabelText("Courier")).toHaveValue("c-shalom");
    fireEvent.click(within(second).getByRole("button", { name: "Agencia Shalom: elegir LUYA" }));
    fireEvent.change(within(second).getByLabelText("Qué pasa"), { target: { value: "NO_SHIPPING" } });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() => expect(saveShippingRule).toHaveBeenCalledTimes(1));
    const [, storeId, channelId, body] = (saveShippingRule as jest.Mock).mock.calls[0];
    expect([storeId, channelId]).toEqual(["s1", "ch-web"]);
    expect(body).toMatchObject({ mode: "LIMA_PROV", limaAmount: 10, provinciaAmount: 15, courierIds: ["c-moto"] });
    expect(body.exceptions).toEqual([
      { kind: "DISTRICTS", courierId: null, districtKeys: ["LIMA|LIMA|SAN ISIDRO"], agencyKey: null, agencyName: null, action: "CHARGE", amount: 5 },
      { kind: "AGENCY", courierId: "c-shalom", districtKeys: [], agencyKey: "77", agencyName: "LUYA", action: "NO_SHIPPING", amount: null },
    ]);
  });

  it("copia la regla de otra tarjeta y muestra el error del servidor dentro del editor", async () => {
    (listShippingRules as jest.Mock).mockResolvedValue(list());
    (saveShippingRule as jest.Mock).mockRejectedValue({ response: { status: 400, data: { message: "Uno de los couriers no es de tu empresa" } } });
    render(<ShippingRulesTab companyId="co-1" />);
    fireEvent.click(within(await card("Toda la tienda")).getByRole("button", { name: "Configurar Tienda Centro · Toda la tienda" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Copiar de otra tarjeta"), { target: { value: "s1|ch-wa" } });
    expect(within(dialog).getByRole("radio", { name: "Envío gratis" })).toBeChecked();
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Uno de los couriers no es de tu empresa");
    expect((saveShippingRule as jest.Mock).mock.calls[0][3]).toMatchObject({ mode: "FREE", courierIds: [] });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("quita la regla de un canal (vuelve a la de la tienda) con confirmación", async () => {
    (listShippingRules as jest.Mock).mockResolvedValue(list());
    (deleteShippingRule as jest.Mock).mockResolvedValue(list());
    render(<ShippingRulesTab companyId="co-1" />);
    fireEvent.click(within(await card("WhatsApp ventas")).getByRole("button", { name: "Quitar regla de Tienda Centro · WhatsApp ventas" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Este canal vuelve a usar la regla de «Toda la tienda».");
    fireEvent.click(screen.getByRole("button", { name: "Sí, quitar" }));
    await waitFor(() => expect(deleteShippingRule).toHaveBeenCalledWith("co-1", "s1", "ch-wa"));
  });

  it("sin permiso solo se ve: sin botones de edición", async () => {
    (listShippingRules as jest.Mock).mockResolvedValue(list({ capabilities: { canManage: false, canSeeCosts: false } }, null));
    render(<ShippingRulesTab companyId="co-1" />);
    expect(await card("Toda la tienda")).toHaveTextContent("Sin regla: por coordinar");
    expect(screen.getByText(/Solo puedes ver los envíos/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Configurar|Quitar regla/ })).not.toBeInTheDocument();
  });

  it("el simulador cotiza con lo que está en pantalla y muestra cobro, costo y margen", async () => {
    (listShippingRules as jest.Mock).mockResolvedValue(list());
    (quoteShipping as jest.Mock).mockResolvedValue({
      status: "OK",
      charged: 10,
      rule: { kind: "MODO", label: "Lima S/ 10.00", scope: "DRAFT" },
      region: "LIMA",
      zoneId: null,
      couriers: [
        { courierId: "c-moto", name: "Moto Juan", integration: null, deliveryMode: "DOMICILIO", status: "OK", noShipping: false, label: "Tarifa Lima", cost: 12 },
        { courierId: "c-nuevo", name: "Nuevo", integration: null, deliveryMode: null, status: "SIN_TARIFA", noShipping: false, label: "Sin tarifa", cost: null },
      ],
      estimate: { status: "OK", cost: 12, codCommission: null, source: "TARIFA", label: "Tarifa Lima" },
      margin: -2,
    });
    render(<ShippingRulesTab companyId="co-1" />);
    fireEvent.click(within(await card("Toda la tienda")).getByRole("button", { name: "Configurar Tienda Centro · Toda la tienda" }));
    const simulator = within(await screen.findByRole("dialog")).getByRole("region", { name: "Probar una venta" });
    expect(simulator).toHaveTextContent("Elige un distrito para ver cuánto se cobra.");
    fireEvent.change(within(simulator).getByLabelText("Distrito del cliente"), { target: { value: "miraflores" } });
    fireEvent.click(within(simulator).getByRole("option", { name: /^Miraflores, Lima \(Lima\)$/ }));
    fireEvent.change(within(simulator).getByLabelText("Courier"), { target: { value: "c-moto" } });
    await waitFor(() => expect(simulator).toHaveTextContent("Se le cobra al cliente: S/ 10.00"), { timeout: 2000 });
    expect(simulator).toHaveTextContent("Te cuesta: S/ 12.00");
    expect(simulator).toHaveTextContent("Margen: -S/ 2.00");
    expect(within(simulator).getByRole("list", { name: "Couriers para este destino" })).toHaveTextContent("NuevoSin tarifa");
    const [companyId, input] = (quoteShipping as jest.Mock).mock.calls.at(-1);
    expect(companyId).toBe("co-1");
    expect(input).toMatchObject({
      storeId: "s1",
      channelId: null,
      courierId: "c-moto",
      purchaseAmount: 100,
      cod: false,
      destination: { department: "Lima", province: "Lima", district: "Miraflores", agencyKey: null },
      draft: { mode: "LIMA_PROV", limaAmount: 10, provinciaAmount: 15 },
    });
  });

  it("revisión T3a: el simulador no queda en «Calculando…» si la regla deja de ser válida", async () => {
    (listShippingRules as jest.Mock).mockResolvedValue(list());
    (quoteShipping as jest.Mock).mockImplementation(() => new Promise(() => undefined));
    render(<ShippingRulesTab companyId="co-1" />);
    fireEvent.click(within(await card("Toda la tienda")).getByRole("button", { name: "Configurar Tienda Centro · Toda la tienda" }));
    const dialog = await screen.findByRole("dialog");
    const simulator = within(dialog).getByRole("region", { name: "Probar una venta" });
    fireEvent.change(within(simulator).getByLabelText("Distrito del cliente"), { target: { value: "miraflores" } });
    fireEvent.click(within(simulator).getByRole("option", { name: /^Miraflores, Lima \(Lima\)$/ }));
    await waitFor(() => expect(simulator).toHaveTextContent("Calculando…"));
    fireEvent.change(within(dialog).getByLabelText("Lima (S/)"), { target: { value: "abc" } });
    expect(simulator).toHaveTextContent("Corrige la regla para probarla.");
    expect(simulator).not.toHaveTextContent("Calculando…");
  });

  it("el simulador sin permiso de costos muestra solo el cobro y lo «por coordinar»", async () => {
    (listShippingRules as jest.Mock).mockResolvedValue(list({ capabilities: { canManage: true, canSeeCosts: false } }));
    (quoteShipping as jest.Mock).mockResolvedValue({
      status: "POR_COORDINAR",
      charged: null,
      rule: { kind: "MODO", label: "Provincia: por coordinar", scope: "DRAFT" },
      region: "PROVINCIA",
      zoneId: null,
      couriers: [],
    });
    render(<ShippingRulesTab companyId="co-1" />);
    fireEvent.click(within(await card("Toda la tienda")).getByRole("button", { name: "Configurar Tienda Centro · Toda la tienda" }));
    const simulator = within(await screen.findByRole("dialog")).getByRole("region", { name: "Probar una venta" });
    fireEvent.change(within(simulator).getByLabelText("Distrito del cliente"), { target: { value: "trujillo" } });
    fireEvent.click(within(simulator).getAllByRole("option", { name: /^Trujillo, Trujillo/ })[0]);
    await waitFor(() => expect(simulator).toHaveTextContent("Envío por coordinar"), { timeout: 2000 });
    expect(simulator).toHaveTextContent("Provincia: por coordinar · Provincia");
    expect(simulator).not.toHaveTextContent("Te cuesta");
    expect(simulator).not.toHaveTextContent("Margen");
  });
});
