import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import CourierCardsTable from "../couriers/CourierCardsTable";
import { getCourierCard, listCourierCards, listShippingZones } from "../shippingService";
import { createCourier } from "@/services/courierService";
import { card } from "./courierFixtures";

jest.mock("../shippingService", () => ({
  ...jest.requireActual("../shippingService"),
  listCourierCards: jest.fn(),
  getCourierCard: jest.fn(),
  listShippingZones: jest.fn(),
}));
jest.mock("@/services/courierService", () => ({ createCourier: jest.fn(), deleteCourier: jest.fn(), fetchCourierGuides: jest.fn(), updateCourier: jest.fn() }));
jest.mock("@/components/modals/GuideDetailsModal", () => ({ __esModule: true, default: () => null }));

const moto = card();
const indriver = card({ id: "c2", name: "Indriver 1", tariff: null, tariffSummary: "Sin tarifa", hasTariff: false, history: [] });
const market = card({ id: "c3", name: "Mercado Libre", profile: { ...moto.profile, courierClass: "MARKETPLACE" } });

beforeEach(() => {
  jest.clearAllMocks();
  (listShippingZones as jest.Mock).mockResolvedValue({ zones: [], capabilities: { canManage: true } });
});

describe("Couriers y lo que te cobran", () => {
  it("muestra la tarifa de cada courier y avisa los que no tienen", async () => {
    (listCourierCards as jest.Mock).mockResolvedValue({ couriers: [moto, indriver, market], capabilities: { canManage: true } });
    render(<CourierCardsTable companyId="co-1" />);
    expect(await screen.findByText("Plana S/ 3.00")).toBeInTheDocument();
    expect(screen.getByText("Sin tarifa")).toBeInTheDocument();
    expect(screen.getByText(/1 courier sin tarifa: Indriver 1/)).toBeInTheDocument();
    expect(screen.getByText(/Lo que tú cobras al cliente se configura por canal en la pestaña Envíos/)).toBeInTheDocument();
    expect(screen.queryByText("Mercado Libre")).not.toBeInTheDocument();
    expect(screen.getByText(/1 marcado como marketplace/)).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /Moto Juan/ })).getByText("Manual")).toBeInTheDocument();
  });

  it("al crear un courier abre su ficha en la pestaña de la tarifa", async () => {
    (listCourierCards as jest.Mock).mockResolvedValue({ couriers: [moto], capabilities: { canManage: true } });
    (createCourier as jest.Mock).mockResolvedValue({ id: "c-new", name: "Rayo" });
    (getCourierCard as jest.Mock).mockResolvedValue(card({ id: "c-new", name: "Rayo", tariff: null, tariffSummary: "Sin tarifa", hasTariff: false, history: [] }));
    render(<CourierCardsTable companyId="co-1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Nuevo Courier" }));
    const form = await screen.findByRole("dialog");
    const name = within(form).getByLabelText("Nombre / Razón social");
    expect(name).toHaveAttribute("autoComplete", "off");
    fireEvent.change(name, { target: { value: "Rayo" } });
    fireEvent.click(within(form).getByRole("button", { name: "Crear courier" }));
    await waitFor(() => expect(createCourier).toHaveBeenCalledWith({ name: "Rayo", phone: "", email: "", companyId: "co-1" }));
    expect(await screen.findByRole("tab", { name: "Tarifa que te cobra", selected: true })).toBeInTheDocument();
    expect(getCourierCard).toHaveBeenCalledWith("co-1", "c-new", expect.anything());
  });

  it("abre la ficha del courier que viene en el enlace", async () => {
    (listCourierCards as jest.Mock).mockResolvedValue({ couriers: [moto], capabilities: { canManage: true } });
    (getCourierCard as jest.Mock).mockResolvedValue(moto);
    render(<CourierCardsTable companyId="co-1" initialCourierId="c1" />);
    expect(await screen.findByRole("tab", { name: "Tarifa que te cobra", selected: true })).toBeInTheDocument();
    expect(getCourierCard).toHaveBeenCalledWith("co-1", "c1", expect.anything());
  });
});
