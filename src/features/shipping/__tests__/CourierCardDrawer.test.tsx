import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import CourierCardDrawer from "../couriers/CourierCardDrawer";
import { createTariffVersion, getCourierCard, listDestinations, listShippingZones, setDestinationAdjustment } from "../shippingService";
import { limaToday } from "../couriers/format";
import { card, tariff } from "./courierFixtures";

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

const open = (tab: "datos" | "tarifa" | "cargos" | "liquida" | "historial" = "tarifa") =>
  render(<CourierCardDrawer companyId="co-1" courierId="c1" initialTab={tab} open onOpenChange={jest.fn()} onChanged={jest.fn()} />);

beforeEach(() => {
  jest.clearAllMocks();
  (listShippingZones as jest.Mock).mockResolvedValue({ zones: [], capabilities: { canManage: true } });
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
});
