import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StoreNotificationNumberSection } from "../StoreNotificationNumberSection";

const getNumber = jest.fn();
const saveNumber = jest.fn();
jest.mock("@/features/whatsapp/api/notification-number.api", () => ({
  getWhatsAppNotificationNumber: (...args: unknown[]) => getNumber(...args),
  saveWhatsAppNotificationNumber: (...args: unknown[]) => saveNumber(...args),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const OPTION = { id: "n-1", phone: "+51930896651", storeId: "tienda-a" };

function renderSection(canManage = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <StoreNotificationNumberSection storeId="tienda-b" storeName="Tienda B" canManage={canManage} />
    </QueryClientProvider>,
  );
}

describe("StoreNotificationNumberSection", () => {
  beforeEach(() => jest.clearAllMocks());

  it("no muestra nada si la tienda tiene número propio", async () => {
    getNumber.mockResolvedValue({ hasOwnNumber: true, current: OPTION, chosenId: null, options: [OPTION] });
    const { container } = renderSection();
    await waitFor(() => expect(getNumber).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("sin número y sin elegir: avisa claro y deja elegir y guardar", async () => {
    getNumber.mockResolvedValue({ hasOwnNumber: false, current: null, chosenId: null, options: [OPTION] });
    saveNumber.mockResolvedValue({ hasOwnNumber: false, current: OPTION, chosenId: "n-1", options: [OPTION] });
    renderSection();
    expect(await screen.findByText("Esta tienda no tiene número para los avisos")).toBeInTheDocument();
    const guardar = screen.getByRole("button", { name: "Guardar" });
    expect(guardar).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText("Número para los avisos"), "n-1");
    await userEvent.click(guardar);
    await waitFor(() => expect(saveNumber).toHaveBeenCalledWith("tienda-b", "n-1"));
    expect(await screen.findByText(/salen por \+51930896651/)).toBeInTheDocument();
  });

  it("sin permiso no deja guardar", async () => {
    getNumber.mockResolvedValue({ hasOwnNumber: false, current: null, chosenId: null, options: [OPTION] });
    renderSection(false);
    await screen.findByText("Esta tienda no tiene número para los avisos");
    expect(screen.getByLabelText("Número para los avisos")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
  });
});
