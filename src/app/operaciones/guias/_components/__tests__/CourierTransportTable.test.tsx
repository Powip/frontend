import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CourierTransportTable from "../CourierTransportTable";
import type { RatesResponse } from "@/services/courierLiquidationsService";

const api = {
  fetchCouriers: jest.fn(),
  updateCourier: jest.fn(),
  createCourier: jest.fn(),
  getCourierRates: jest.fn(),
  updateCourierRate: jest.fn(),
  createCourierRate: jest.fn(),
  saveCourierSettings: jest.fn(),
};
jest.mock("@/services/courierService", () => ({
  fetchCouriers: (...a: unknown[]) => api.fetchCouriers(...a),
  updateCourier: (...a: unknown[]) => api.updateCourier(...a),
  createCourier: (...a: unknown[]) => api.createCourier(...a),
}));
jest.mock("@/services/courierLiquidationsService", () => ({
  getCourierRates: (...a: unknown[]) => api.getCourierRates(...a),
  updateCourierRate: (...a: unknown[]) => api.updateCourierRate(...a),
  createCourierRate: (...a: unknown[]) => api.createCourierRate(...a),
  saveCourierSettings: (...a: unknown[]) => api.saveCourierSettings(...a),
  liquidationErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { company: { id: "company-1" } } }) }));
jest.mock("@/contexts/OperationsRoleContext", () => ({
  useOperationsRole: () => ({ can: () => true }),
  OPS_PERMISSIONS: { MANAGE_TARIFARIO: "OPS_MANAGE_TARIFARIO" },
}));
jest.mock("@/components/liquidaciones-courier/RatesDialog", () => ({
  defaultValidFrom: (hasRates: boolean) => new Date(Date.now() - 5 * 3600_000 - (hasRates ? 0 : 60) * 86400_000).toISOString().slice(0, 10),
  RatesDialog: ({ open }: { open: boolean }) => (open ? <div role="dialog">Tarifas por zona abiertas</div> : null),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const juan = { id: "c1", name: "Motorizado Juan", phone: "987", companyId: "company-1", isActive: true, created_at: "2026-01-01" };
const rate = (over: Partial<RatesResponse["rates"][number]> = {}): RatesResponse["rates"][number] => ({
  id: "r1",
  courierId: "c1",
  zone: null,
  district: null,
  deliveryFee: 8,
  failedFee: 4,
  returnFee: 6,
  codCommissionPct: 2,
  validFrom: "2026-01-01",
  isActive: true,
  notes: null,
  ...over,
});
const rates = (list: RatesResponse["rates"], paymentTermDays = 2): RatesResponse => ({
  capabilities: { canApprove: true, canManageRates: true },
  defaultPaymentTermDays: 3,
  couriers: [{ id: "c1", name: "Motorizado Juan", phone: null, isActive: true, settings: { courierId: "c1", collectDifference: true, paymentTermDays } }],
  rates: list,
});

const daysAgo = (days: number) => new Date(Date.now() - 5 * 3600_000 - days * 86400_000).toISOString().slice(0, 10);
const today = daysAgo(0);

beforeEach(() => jest.clearAllMocks());

it("una tarifa creada hoy se corrige en el lugar", async () => {
  api.fetchCouriers.mockResolvedValue([juan]);
  api.getCourierRates.mockResolvedValue(rates([rate({ validFrom: today })]));
  api.updateCourier.mockResolvedValue(juan);
  api.updateCourierRate.mockResolvedValue(rates([rate({ validFrom: today, deliveryFee: 9 })]));
  const user = userEvent.setup();
  render(<CourierTransportTable />);
  await user.click(await screen.findByRole("button", { name: /Editar/ }));
  await user.clear(screen.getByLabelText("Tarifa base"));
  await user.type(screen.getByLabelText("Tarifa base"), "9");
  await user.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(api.updateCourierRate).toHaveBeenCalledWith("company-1", "r1", { deliveryFee: "9", codCommissionPct: "2" }));
  expect(api.createCourierRate).not.toHaveBeenCalled();
});

it("si falla la tarifa de un courier nuevo, reintentar no crea otro courier", async () => {
  api.fetchCouriers.mockResolvedValue([]);
  api.getCourierRates.mockResolvedValue(rates([]));
  api.createCourier.mockResolvedValue({ ...juan, id: "c2", name: "Nuevo" });
  api.updateCourier.mockResolvedValue({ ...juan, id: "c2", name: "Nuevo" });
  api.createCourierRate.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(rates([rate({ courierId: "c2" })]));
  const user = userEvent.setup();
  render(<CourierTransportTable />);
  await user.click(await screen.findByRole("button", { name: /Nuevo courier/ }));
  await user.type(screen.getByPlaceholderText(/nombre/i), "Nuevo");
  await user.type(screen.getByLabelText("Tarifa base"), "7");
  await user.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(api.createCourierRate).toHaveBeenCalledTimes(1));
  expect(api.createCourierRate).toHaveBeenCalledWith("company-1", expect.objectContaining({ courierId: "c2", validFrom: today }));
  await user.click(await screen.findByRole("button", { name: "Guardar" }));
  await waitFor(() => expect(api.createCourierRate).toHaveBeenCalledTimes(2));
  expect(api.createCourier).toHaveBeenCalledTimes(1);
});

it("muestra la tarifa general, la comisión, el plazo y las zonas con tarifa propia de Liquidaciones", async () => {
  api.fetchCouriers.mockResolvedValue([juan]);
  api.getCourierRates.mockResolvedValue(rates([rate(), rate({ id: "r2", zone: "LIMA_NORTE", deliveryFee: 10 })]));
  render(<CourierTransportTable />);

  const row = (await screen.findByText("Motorizado Juan")).closest("tr")!;
  expect(within(row).getByText("S/ 8.00")).toBeInTheDocument();
  expect(within(row).getByText("2%")).toBeInTheDocument();
  expect(within(row).getByText("2 días")).toBeInTheDocument();
  expect(within(row).getByText(/Lima Norte/)).toBeInTheDocument();

  await userEvent.setup().click(screen.getByRole("button", { name: /Tarifas por zona/ }));
  expect(screen.getByRole("dialog")).toHaveTextContent("Tarifas por zona abiertas");
});

it("al editar guarda la tarifa base y el plazo en ms-courier", async () => {
  api.fetchCouriers.mockResolvedValue([juan]);
  api.getCourierRates.mockResolvedValue(rates([rate()]));
  api.updateCourier.mockResolvedValue(juan);
  api.createCourierRate.mockResolvedValue(rates([rate(), rate({ id: "r9", deliveryFee: 9.5, validFrom: today })]));
  api.saveCourierSettings.mockResolvedValue(rates([rate(), rate({ id: "r9", deliveryFee: 9.5, validFrom: today })], 5));
  const user = userEvent.setup();
  render(<CourierTransportTable />);

  await user.click(await screen.findByRole("button", { name: /Editar/ }));
  const base = screen.getByLabelText("Tarifa base");
  await user.clear(base);
  await user.type(base, "9.5");
  const plazo = screen.getByLabelText("Plazo de rendición");
  await user.clear(plazo);
  await user.type(plazo, "5");
  await user.click(screen.getByRole("button", { name: "Guardar" }));

  await waitFor(() => expect(api.saveCourierSettings).toHaveBeenCalledWith("company-1", { courierId: "c1", collectDifference: true, paymentTermDays: 5 }));
  // Una tarifa de antes no se pisa (recalcularía lo ya liquidado): se agrega otra desde hoy con los mismos fallo y retorno.
  expect(api.updateCourierRate).not.toHaveBeenCalled();
  expect(api.createCourierRate).toHaveBeenCalledWith("company-1", {
    courierId: "c1", deliveryFee: "9.5", failedFee: "4", returnFee: "6", codCommissionPct: "2", validFrom: today,
  });
  expect(await screen.findByText("5 días")).toBeInTheDocument();
  expect(screen.getByText("S/ 9.50")).toBeInTheDocument();
});

it("sin tarifa general la crea al guardar una tarifa base", async () => {
  api.fetchCouriers.mockResolvedValue([juan]);
  api.getCourierRates.mockResolvedValue(rates([]));
  api.updateCourier.mockResolvedValue(juan);
  api.createCourierRate.mockResolvedValue(rates([rate({ deliveryFee: 7, codCommissionPct: 0, failedFee: 0, returnFee: 0 })]));
  const user = userEvent.setup();
  render(<CourierTransportTable />);

  await user.click(await screen.findByRole("button", { name: /Editar/ }));
  await user.type(screen.getByLabelText("Tarifa base"), "7");
  await user.click(screen.getByRole("button", { name: "Guardar" }));
  await waitFor(() =>
    expect(api.createCourierRate).toHaveBeenCalledWith(
      "company-1",
      expect.objectContaining({ courierId: "c1", deliveryFee: "7", failedFee: "0", returnFee: "0", codCommissionPct: "0", validFrom: daysAgo(60) }),
    ),
  );
});
