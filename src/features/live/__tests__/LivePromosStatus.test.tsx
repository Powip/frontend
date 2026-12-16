import { render, screen, waitFor } from "@testing-library/react";
import LivePromosStatus from "../LivePromosStatus";
import { getLivePromos } from "../liveService";

jest.mock("../liveService", () => ({
  ...jest.requireActual("../liveService"),
  getLivePromos: jest.fn(),
}));
beforeEach(() => jest.clearAllMocks());

const promo = (id: string, name: string, state: string, endsAt: string | null = null) => ({
  id,
  name,
  type: "VOLUME",
  state,
  startsAt: null,
  endsAt,
});

describe("LivePromosStatus", () => {
  it("explica por qué una promo no entra al live: sin canal y vencida", async () => {
    (getLivePromos as jest.Mock).mockResolvedValue([
      promo("a", "Descuento live", "IN_LIVE"),
      promo("b", "Aclari 3x199", "MISSING_CHANNEL"),
      promo("c", "Navidad", "EXPIRED", "2026-12-01T12:00:00.000Z"),
    ]);
    render(<LivePromosStatus storeId="store-1" />);
    expect(await screen.findByText("Descuento live")).toBeInTheDocument();
    expect(screen.getByText("Activa en el live")).toBeInTheDocument();
    expect(screen.getByText("No está en el live")).toBeInTheDocument();
    expect(screen.getByText(/marca el canal «Live Powip»/)).toBeInTheDocument();
    expect(screen.getByText("Vencida")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir a Packs y promos" })).toHaveAttribute("href", "/packs-promos");
  });

  it("sin promociones no muestra nada", async () => {
    (getLivePromos as jest.Mock).mockResolvedValue([]);
    const { container } = render(<LivePromosStatus storeId="store-1" />);
    await waitFor(() => expect(getLivePromos).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
