import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { TrackingKeyViewsDialog } from "../TrackingKeyViewsDialog";

const mockGate = { isOwner: true };
jest.mock("@/hooks/useShippingKeyGate", () => ({ useShippingKeyGate: () => mockGate }));
const mockFetch = jest.fn();
jest.mock("@/lib/shippingKeyAccess", () => ({ fetchTrackingKeyViews: (...a: unknown[]) => mockFetch(...a) }));

describe("TrackingKeyViewsDialog", () => {
  beforeEach(() => mockFetch.mockReset());

  it("no pinta nada para quien no es dueño", () => {
    mockGate.isOwner = false;
    const { container } = render(<TrackingKeyViewsDialog orderId="o1" orderNumber="ORD-1" />);
    expect(container).toBeEmptyDOMElement();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("el dueño ve cuenta y anónimo", async () => {
    mockGate.isOwner = true;
    mockFetch.mockResolvedValue([
      { id: "1", orderId: "o1", orderNumber: "ORD-1", ip: "1.1.1.1", userAgent: "UA", userId: "u", userEmail: "a@b.pe", createdAt: "2026-12-03T10:00:00Z" },
      { id: "2", orderId: "o1", orderNumber: "ORD-1", ip: "2.2.2.2", userAgent: null, userId: null, userEmail: null, createdAt: "2026-12-03T11:00:00Z" },
    ]);
    render(<TrackingKeyViewsDialog orderId="o1" orderNumber="ORD-1" />);
    fireEvent.click(screen.getByText("Visitas al link"));
    await waitFor(() => expect(screen.getByText("a@b.pe")).toBeInTheDocument());
    expect(screen.getByText("Anónimo")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("o1");
  });

  it("avisa si el servidor falla", async () => {
    mockGate.isOwner = true;
    mockFetch.mockRejectedValue(new Error("403"));
    render(<TrackingKeyViewsDialog orderId="o1" />);
    fireEvent.click(screen.getByText("Visitas al link"));
    await waitFor(() => expect(screen.getByText("No se pudo cargar el registro.")).toBeInTheDocument());
  });
});
