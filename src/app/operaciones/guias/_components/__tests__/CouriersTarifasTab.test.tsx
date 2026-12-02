import { render, screen } from "@testing-library/react";
import CouriersTarifasTab from "../CouriersTarifasTab";

const table = jest.fn();
jest.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("tab=config&courier=abc") }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { company: { id: "co-1" }, user: { email: "ops@empresa.pe" } } }) }));
jest.mock("@/features/shipping/couriers/CourierCardsTable", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    table(props);
    return <div>Couriers y tarifas</div>;
  },
}));
jest.mock("../CourierStatusMappingTable", () => ({ __esModule: true, default: () => null }));
jest.mock("../WhatsAppNotificationsSection", () => ({ __esModule: true, default: () => null }));

it("con ?courier= abre la ficha de ese courier", () => {
  render(<CouriersTarifasTab />);
  expect(screen.getByText("Couriers y tarifas")).toBeInTheDocument();
  expect(table).toHaveBeenCalledWith(expect.objectContaining({ companyId: "co-1", initialCourierId: "abc" }));
});
