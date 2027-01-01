import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import CourierCardDrawer from "../couriers/CourierCardDrawer";
import { createTariffVersion, getCourierCard, listDestinations, listShippingZones, saveCourierProfile, setDestinationAdjustment } from "../shippingService";
import { dayLabel, limaToday } from "../couriers/format";
import { card, tariff } from "./courierFixtures";

const mockGuiasV23 = jest.fn(() => false);
jest.mock("@/hooks/useGuiasV23", () => ({ useGuiasV23: () => mockGuiasV23() }));
jest.mock("../shippingService", () => ({
  ...jest.requireActual("../shippingService"),
  getCourierCard: jest.fn(),
  listShippingZones: jest.fn(),
  createTariffVersion: jest.fn(),
  saveCourierProfile: jest.fn(),
  listDestinations: jest.fn(),
  setDestinationAdjustment: jest.fn(),
  syncCourierTariffs: jest.fn(),
  estimateCourierCost: jest.fn(),
}));
jest.mock("@/services/courierService", () => ({ updateCourier: jest.fn() }));
jest.mock("@/components/shalom/ShalomAgencyField", () => ({ ShalomAgencyField: ({ label }: { label: string }) => <div>{label}</div> }));
// FEAT-39 T6 (6.12): la ficha de Olva elige la sede de origen entre las de Olva.
const mockHeadquarters = jest.fn();
jest.mock("@/features/olva/olva-catalog/hooks/use-olva-headquarters", () => ({ useOlvaHeadquarters: () => mockHeadquarters() }));
const HEADQUARTERS = [
  { id: "12", headquarterName: "Olva Courier Miraflores" },
  { id: "13", headquarterName: "Olva Courier Surco" },
];

const open = (tab: "datos" | "tarifa" | "cargos" | "liquida" | "historial" = "tarifa") =>
  render(<CourierCardDrawer companyId="co-1" courierId="c1" initialTab={tab} open onOpenChange={jest.fn()} onChanged={jest.fn()} />);

beforeEach(() => {
  jest.clearAllMocks();
  (listShippingZones as jest.Mock).mockResolvedValue({ zones: [], capabilities: { canManage: true } });
  mockHeadquarters.mockReturnValue({ data: HEADQUARTERS, isPending: false, isError: false, isSuccess: true });
});

describe("Ficha del courier", () => {
  it("guarda una tarifa Lima / Callao / Provincia con Callao vacío", async () => {
    (getCourierCard as jest.Mock).mockResolvedValue(card());
    (createTariffVersion as jest.Mock).mockResolvedValue(card({ tariff: tariff({ model: "REGION", limaCents: 800, provinceCents: 1800, flatCents: null }) }));
    open();
    fireEvent.click(await screen.findByRole("radio", { name: /Lima \/ Callao \/ Provincia/ }));
    fireEvent.change(screen.getByLabelText("Lima (S/)"), { target: { value: "8" } });
    fireEvent.change(screen.getByLabelText("Provincia (S/)"), { target: { value: "18" } });
    fireEvent.click(screen.getByRole("button", { name: /Guardar tarifa \(rige desde/ }));
    await waitFor(() =>
      expect(createTariffVersion).toHaveBeenCalledWith(
        "co-1",
        "c1",
        expect.objectContaining({ model: "REGION", lima: 8, callao: null, province: 18, validFrom: limaToday() }),
      ),
    );
  });

  it("en un courier por API ajusta el precio de una agencia", async () => {
    const apiTariff = tariff({ model: "API", flatCents: null, discountBp: 0 });
    const shalom = card({
      id: "c1",
      name: "Shalom",
      profile: { ...card().profile, integration: "SHALOM", courierClass: "EMPRESA", deliveryMode: "AGENCIA" },
      tariff: apiTariff,
      history: [apiTariff],
      tariffSummary: "1 agencia · S/ 15.00",
    });
    (getCourierCard as jest.Mock).mockResolvedValue(shalom);
    (listDestinations as jest.Mock).mockResolvedValue({
      destinations: [
        { id: "d1", destinationKey: "101", agencyId: "101", agencyName: "Piura Centro", department: "PIURA", province: "PIURA", district: "PIURA", apiCents: 1500, adjustmentCents: null, status: "ACTIVA", syncedAt: "2026-12-02T10:00:00.000Z", finalCents: 1500 },
      ],
      stats: { count: 1, minCents: 1500, maxCents: 1500 },
      discountBp: 0,
    });
    (setDestinationAdjustment as jest.Mock).mockResolvedValue({ id: "d1", adjustmentCents: 1200, finalCents: 1200 });
    open();
    const input = await screen.findByLabelText("Ajuste de Piura Centro (S/)");
    fireEvent.change(input, { target: { value: "12" } });
    fireEvent.blur(input);
    await waitFor(() => expect(setDestinationAdjustment).toHaveBeenCalledWith("co-1", "c1", "d1", 12));
    expect(screen.getByRole("button", { name: "Actualizar ahora" })).toBeInTheDocument();
  });

  it("sin permiso todo es de solo lectura", async () => {
    (getCourierCard as jest.Mock).mockResolvedValue(card({ capabilities: { canManage: false } }));
    open();
    expect(await screen.findByRole("radio", { name: /Tarifa plana/ })).toBeDisabled();
    expect(screen.getByLabelText("Monto (S/)")).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Guardar/ })).not.toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Cargos" }));
    fireEvent.click(screen.getByRole("tab", { name: "Cargos" }));
    expect(await screen.findByLabelText("Entrega fallida (S/)")).toBeDisabled();
  });

  it("el historial lista las versiones con sus fechas", async () => {
    const older = tariff({ id: "t0", flatCents: 250, validFrom: "2026-10-01", validTo: "2026-10-31" });
    (getCourierCard as jest.Mock).mockResolvedValue(card({ history: [tariff(), older] }));
    open("historial");
    const list = await screen.findByRole("list", { name: "Versiones de la tarifa" });
    expect(within(list).getByText(/Plana S\/ 2.50/)).toBeInTheDocument();
    expect(within(list).getByText(/01\/10\/2026 al 31\/10\/2026/)).toBeInTheDocument();
    expect(within(list).getByText(/Desde el 01\/11\/2026 · vigente/)).toBeInTheDocument();
  });

  describe("revisión final", () => {
    const goTo = async (name: string) => {
      const tab = await screen.findByRole("tab", { name });
      fireEvent.mouseDown(tab);
      fireEvent.click(tab);
    };
    const daysAgo = (days: number) => {
      const [y, m, d] = limaToday().split("-").map(Number);
      return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
    };

    it("peso y medidas aceptan decimales con punto o coma", async () => {
      const olva = card({ profile: { ...card().profile, integration: "OLVA", courierClass: "EMPRESA" } });
      (getCourierCard as jest.Mock).mockResolvedValue(olva);
      (saveCourierProfile as jest.Mock).mockResolvedValue(olva);
      open("liquida");
      const weight = await screen.findByLabelText("Peso (kg)");
      fireEvent.change(weight, { target: { value: "0." } });
      expect(weight).toHaveValue("0.");
      fireEvent.change(weight, { target: { value: "1," } });
      expect(weight).toHaveValue("1,");
      fireEvent.change(weight, { target: { value: "1,5" } });
      fireEvent.change(screen.getByLabelText("Alto (cm)"), { target: { value: "10.5" } });
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() =>
        expect(saveCourierProfile).toHaveBeenCalledWith("co-1", "c1", expect.objectContaining({ proDefaults: { weightKg: 1.5, heightCm: 10.5 } })),
      );
    });

    it("un peso con 3 decimales no se guarda y dice por qué", async () => {
      const olva = card({ profile: { ...card().profile, integration: "OLVA", courierClass: "EMPRESA" } });
      (getCourierCard as jest.Mock).mockResolvedValue(olva);
      open("liquida");
      fireEvent.change(await screen.findByLabelText("Peso (kg)"), { target: { value: "1.255" } });
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Peso (kg): escribe un número con hasta 2 decimales");
      expect(saveCourierProfile).not.toHaveBeenCalled();
    });

    it.each([
      ["Callao (S/)", "S/ 10", "Callao (S/): escribe solo el monto, por ejemplo 8.50"],
      ["Provincia (S/)", "-5", "Provincia (S/): escribe solo el monto, por ejemplo 8.50"],
      ["Lima (S/)", "8.555", "Lima (S/): escribe solo el monto, por ejemplo 8.50"],
    ])("un monto inválido en %s no se guarda como «sin monto»", async (label, value, message) => {
      (getCourierCard as jest.Mock).mockResolvedValue(card());
      open();
      fireEvent.click(await screen.findByRole("radio", { name: /Lima \/ Callao \/ Provincia/ }));
      fireEvent.change(screen.getByLabelText("Lima (S/)"), { target: { value: "8" } });
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
      fireEvent.click(screen.getByRole("button", { name: /Guardar tarifa/ }));
      expect(await screen.findByRole("alert")).toHaveTextContent(message);
      expect(createTariffVersion).not.toHaveBeenCalled();
    });

    it("un cargo o un descuento inválido tampoco se guarda", async () => {
      (getCourierCard as jest.Mock).mockResolvedValue(card());
      open("cargos");
      fireEvent.change(await screen.findByLabelText("Entrega fallida (S/)"), { target: { value: "cinco" } });
      fireEvent.click(screen.getByRole("button", { name: /Guardar tarifa/ }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Entrega fallida (S/): escribe solo el monto, por ejemplo 8.50");
      expect(createTariffVersion).not.toHaveBeenCalled();
    });

    it("guardar la tarifa no pierde lo que se estaba editando en otra pestaña", async () => {
      (getCourierCard as jest.Mock).mockResolvedValue(card());
      (createTariffVersion as jest.Mock).mockResolvedValue(card({ tariff: tariff({ flatCents: 900 }), history: [tariff({ flatCents: 900 })] }));
      open("liquida");
      fireEvent.change(await screen.findByLabelText("Plazo para rendir (días)"), { target: { value: "15" } });
      await goTo("Tarifa que te cobra");
      fireEvent.change(screen.getByLabelText("Monto (S/)"), { target: { value: "9" } });
      fireEvent.click(screen.getByRole("button", { name: /Guardar tarifa/ }));
      await waitFor(() => expect(createTariffVersion).toHaveBeenCalled());
      await goTo("Cómo liquida");
      expect(screen.getByLabelText("Plazo para rendir (días)")).toHaveValue("15");
    });

    it("guardar Cómo liquida no pierde la tarifa sin guardar", async () => {
      (getCourierCard as jest.Mock).mockResolvedValue(card());
      (saveCourierProfile as jest.Mock).mockResolvedValue(card({ paymentTermDays: 5 }));
      open();
      fireEvent.change(await screen.findByLabelText("Monto (S/)"), { target: { value: "9" } });
      await goTo("Cómo liquida");
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() => expect(saveCourierProfile).toHaveBeenCalled());
      await goTo("Tarifa que te cobra");
      expect(screen.getByLabelText("Monto (S/)")).toHaveValue("9");
    });

    it("FEAT-43: cuándo paga el negocio y si acepta que pague el cliente, solo con la versión 2.3", async () => {
      (getCourierCard as jest.Mock).mockResolvedValue(card({ profile: { ...card().profile, integration: "SHALOM" } }));
      (saveCourierProfile as jest.Mock).mockResolvedValue(card({ profile: { ...card().profile, integration: "SHALOM" } }));
      const { unmount } = open("liquida");
      await screen.findByRole("button", { name: "Guardar" });
      expect(screen.queryByText("Si el negocio asume el envío, ¿cuándo lo paga?")).not.toBeInTheDocument();
      unmount();
      mockGuiasV23.mockReturnValue(true);
      try {
        open("liquida");
        expect(await screen.findByText("Si el negocio asume el envío, ¿cuándo lo paga?")).toBeInTheDocument();
        const acepta = screen.getByRole("checkbox", { name: /cliente/i });
        expect(acepta).toBeChecked();
        fireEvent.click(acepta);
        fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
        await waitFor(() =>
          expect(saveCourierProfile).toHaveBeenCalledWith("co-1", "c1", expect.objectContaining({ proDefaults: expect.objectContaining({ aceptaClientePaga: false }) })),
        );
      } finally {
        mockGuiasV23.mockReturnValue(false);
      }
    });

    it("«Cobra solo la diferencia» se ve y se guarda en Cómo liquida", async () => {
      (getCourierCard as jest.Mock).mockResolvedValue(card({ collectDifference: true }));
      (saveCourierProfile as jest.Mock).mockResolvedValue(card({ collectDifference: false }));
      open("liquida");
      const box = await screen.findByRole("checkbox", { name: /Cobra solo la diferencia/ });
      expect(box).toBeChecked();
      fireEvent.click(box);
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
      await waitFor(() => expect(saveCourierProfile).toHaveBeenCalledWith("co-1", "c1", expect.objectContaining({ collectDifference: false })));
    });

    it("la primera tarifa rige por defecto desde hace 60 días (para las guías abiertas)", async () => {
      (getCourierCard as jest.Mock).mockResolvedValue(card({ tariff: null, history: [], hasTariff: false, tariffSummary: "Sin tarifa" }));
      (createTariffVersion as jest.Mock).mockResolvedValue(card());
      open();
      const date = await screen.findByLabelText("Rige desde");
      expect(date).toHaveValue(daysAgo(60));
      expect(date).toHaveAttribute("min", daysAgo(60));
      fireEvent.change(screen.getByLabelText("Monto (S/)"), { target: { value: "7" } });
      fireEvent.click(screen.getByRole("button", { name: `Guardar tarifa (rige desde ${dayLabel(daysAgo(60))})` }));
      await waitFor(() => expect(createTariffVersion).toHaveBeenCalledWith("co-1", "c1", expect.objectContaining({ validFrom: daysAgo(60) })));
    });

    it("con una tarifa vigente, la nueva rige desde hoy y no deja elegir días pasados", async () => {
      (getCourierCard as jest.Mock).mockResolvedValue(card());
      open();
      const date = await screen.findByLabelText("Rige desde");
      expect(date).toHaveValue(limaToday());
      expect(date).toHaveAttribute("min", limaToday());
    });

    it("con una versión programada, la nueva rige por defecto desde esa fecha", async () => {
      const scheduled = tariff({ id: "t2", flatCents: 500, validFrom: "2099-01-01" });
      (getCourierCard as jest.Mock).mockResolvedValue(card({ upcoming: scheduled, history: [scheduled, tariff({ validTo: "2098-12-31" })] }));
      open();
      const date = await screen.findByLabelText("Rige desde");
      expect(date).toHaveValue("2099-01-01");
      expect(date).toHaveAttribute("min", "2099-01-01");
    });
  });
});

describe("FEAT-39 T6: Shalom Pro y Olva en la ficha", () => {
  const withPro = (integration: "SHALOM" | "OLVA", proDefaults: Record<string, unknown>) =>
    card({ profile: { ...card().profile, integration, courierClass: "EMPRESA", proDefaults } });
  const saveAndGetPro = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(saveCourierProfile).toHaveBeenCalled());
    return (saveCourierProfile as jest.Mock).mock.calls[0][2].proDefaults;
  };

  beforeEach(() => {
    (saveCourierProfile as jest.Mock).mockImplementation(async (_co, _id, input) => withPro("SHALOM", input.proDefaults));
  });

  it("Shalom: Mercadería, Modalidad y Declaración jurada son selects con los valores de Shalom", async () => {
    (getCourierCard as jest.Mock).mockResolvedValue(withPro("SHALOM", {}));
    open("liquida");

    const content = (await screen.findByLabelText("Mercadería")) as HTMLSelectElement;
    const declaracion = screen.getByLabelText("Declaración jurada") as HTMLSelectElement;
    expect(content.tagName).toBe("SELECT");
    expect(declaracion.tagName).toBe("SELECT");
    expect(Array.from(declaracion.options).map((o) => o.text)).toEqual([
      "Ninguna",
      "Documentos (Uso personal)",
      "Ropa (Uso personal)",
      "Electrodomésticos (Uso personal)",
      "Calzado (Uso personal)",
      "Repuestos (Uso personal)",
      "Juguetes (Uso personal)",
      "Cosméticos / Bisutería (Uso personal)",
      "Herramientas / Ferretería (Uso personal)",
    ]);
    expect(declaracion.value).toBe("");
    expect(Array.from(content.options).map((o) => o.value)).toEqual(
      expect.arrayContaining(["", "SOBRE", "PAQUETE XXS", "PAQUETE S"]),
    );
    expect(Array.from(content.options).map((o) => o.value)).not.toContain("MERCADERIA");

    fireEvent.change(content, { target: { value: "PAQUETE S" } });
    fireEvent.change(declaracion, { target: { value: "Ropa (Uso personal)" } });
    fireEvent.change(screen.getByLabelText("Modalidad"), { target: { value: "AEREO" } });

    expect(await saveAndGetPro()).toEqual({ content: "PAQUETE S", declaracionTipo: "Ropa (Uso personal)", aereo: true });
  });

  it("Shalom: «Ninguna» se guarda como declaración vacía", async () => {
    (getCourierCard as jest.Mock).mockResolvedValue(withPro("SHALOM", { declaracionTipo: "Ropa (Uso personal)" }));
    open("liquida");

    fireEvent.change(await screen.findByLabelText("Declaración jurada"), { target: { value: "" } });

    expect(await saveAndGetPro()).toEqual({ declaracionTipo: "" });
  });

  it("ficha vieja con «sí» sin tipo: «Elegir tipo» con la nota, y guardar sin tocar no cambia nada", async () => {
    const old = { declaracionJurada: true, content: "Ropa variada" };
    (getCourierCard as jest.Mock).mockResolvedValue(withPro("SHALOM", old));
    open("liquida");

    const declaracion = (await screen.findByLabelText("Declaración jurada")) as HTMLSelectElement;
    expect(declaracion.selectedOptions[0].text).toBe("Elegir tipo");
    expect(screen.getByText("La ficha decía sí; elige cuál.")).toBeInTheDocument();
    const content = screen.getByLabelText("Mercadería") as HTMLSelectElement;
    expect(content.selectedOptions[0].text).toBe("Ropa variada (no es un tipo de Shalom)");

    expect(await saveAndGetPro()).toEqual(old);
  });

  it("ficha vieja: al elegir un tipo se guarda el tipo y deja de mandar el sí/no", async () => {
    (getCourierCard as jest.Mock).mockResolvedValue(withPro("SHALOM", { declaracionJurada: true }));
    open("liquida");

    fireEvent.change(await screen.findByLabelText("Declaración jurada"), { target: { value: "Documentos (Uso personal)" } });
    expect(screen.queryByText("La ficha decía sí; elige cuál.")).not.toBeInTheDocument();

    expect(JSON.parse(JSON.stringify(await saveAndGetPro()))).toEqual({ declaracionTipo: "Documentos (Uso personal)" });
  });

  it("ficha vieja con «no»: se ve «Ninguna»", async () => {
    (getCourierCard as jest.Mock).mockResolvedValue(withPro("SHALOM", { declaracionJurada: false, content: "paquete s" }));
    open("liquida");

    expect(((await screen.findByLabelText("Declaración jurada")) as HTMLSelectElement).value).toBe("");
    expect((screen.getByLabelText("Mercadería") as HTMLSelectElement).value).toBe("PAQUETE S");
  });

  it("Olva: «Sede de origen» lista las sedes de Olva y se guarda", async () => {
    (getCourierCard as jest.Mock).mockResolvedValue(withPro("OLVA", {}));
    open("liquida");

    const sede = (await screen.findByLabelText("Sede de origen (Olva)")) as HTMLSelectElement;
    expect(Array.from(sede.options).map((o) => o.text)).toEqual(["Sin definir", "Olva Courier Miraflores", "Olva Courier Surco"]);
    fireEvent.change(sede, { target: { value: "13" } });

    expect(await saveAndGetPro()).toEqual({ originHeadquarterId: "13" });
  });

  it("Olva: una sede guardada que ya no está en Olva se dice solo cuando las sedes cargaron", async () => {
    (getCourierCard as jest.Mock).mockResolvedValue(withPro("OLVA", { originHeadquarterId: "99" }));
    open("liquida");

    const sede = (await screen.findByLabelText("Sede de origen (Olva)")) as HTMLSelectElement;
    expect(Array.from(sede.options).map((o) => o.text)).toContain("Sede 99 (ya no está en Olva)");
  });

  it("Olva: mientras cargan las sedes no dice que la guardada ya no está", async () => {
    mockHeadquarters.mockReturnValue({ data: undefined, isPending: true, isError: false, isSuccess: false });
    (getCourierCard as jest.Mock).mockResolvedValue(withPro("OLVA", { originHeadquarterId: "13" }));
    open("liquida");

    const sede = (await screen.findByLabelText("Sede de origen (Olva)")) as HTMLSelectElement;
    expect(Array.from(sede.options).map((o) => o.text)).toEqual(["Cargando sedes…", "Sede 13"]);
  });

  it("Olva: si las sedes no cargan, se dice y se puede guardar igual sin tocar la sede", async () => {
    mockHeadquarters.mockReturnValue({ data: undefined, isPending: false, isError: true, isSuccess: false });
    (getCourierCard as jest.Mock).mockResolvedValue(withPro("OLVA", { originHeadquarterId: "12", weightKg: 2 }));
    open("liquida");

    expect(await screen.findByText("No se pudieron cargar las sedes de Olva.")).toBeInTheDocument();
    const sede = screen.getByLabelText("Sede de origen (Olva)") as HTMLSelectElement;
    expect(sede.value).toBe("12");

    expect(await saveAndGetPro()).toEqual({ originHeadquarterId: "12", weightKg: 2 });
  });
});
