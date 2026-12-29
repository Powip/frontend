/**
 * Tests: fix 5.3 de «Powip manda» — productos retenidos a 0 y su confirmación.
 *
 * 1. Solo aparece en modo powip con una corrida powip que retuvo ceros.
 * 2. Admin confirma con un diálogo y se manda la corrida mostrada; al terminar se refresca.
 * 3. Quien no es admin no ve el botón. Con la confirmación vigente se muestra el estado.
 * 4. Un 409 (corrida vieja) muestra el mensaje y refresca.
 * 5. Una confirmación de más de 24 h ya no vale: vuelve el botón.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { acknowledgeShopifyStockZeros, type ShopifyStockRun, type ShopifyStockShop } from "@/services/shopifyStockService";
import ShopifyStockZeroHold, { heldZeroOf, zeroAckActive } from "../ShopifyStockZeroHold";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/services/shopifyStockService", () => ({ acknowledgeShopifyStockZeros: jest.fn() }));

const mockAck = jest.mocked(acknowledgeShopifyStockZeros);

const run = (over: Partial<ShopifyStockRun> = {}, held = 25): ShopifyStockRun =>
  ({
    id: "run-1",
    mode: "powip",
    status: "ok",
    startedAt: "2026-12-29T15:00:00.000Z",
    finishedAt: "2026-12-29T15:01:00.000Z",
    error: null,
    stockLocationId: null,
    inventoryId: null,
    writeBlockedReason: null,
    counters: { held_zero: held } as ShopifyStockRun["counters"],
    ...over,
  }) as ShopifyStockRun;

const shop = (over: Partial<ShopifyStockShop> = {}): ShopifyStockShop => ({
  id: "shop-1",
  shopUrl: "tienda.myshopify.com",
  storeId: null,
  inventoryId: null,
  stockMode: "powip",
  stockLocationId: null,
  isActive: true,
  healthStatus: "ok",
  needsReauthorization: false,
  stockPublishError: null,
  stockPublishErrorAt: null,
  stockAckOnlineLocations: null,
  lastRun: run(),
  zeroHoldRun: { id: "run-1", heldZero: 25, finishedAt: "2026-12-29T15:01:00.000Z" },
  runningRun: null,
  ...over,
});

describe("ShopifyStockZeroHold (fix 5.3)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("heldZeroOf: solo cuenta en powip, con la última corrida powip", () => {
    expect(heldZeroOf(shop())).toBe(25);
    expect(heldZeroOf(shop({ stockMode: "reporte" }))).toBe(0);
    expect(heldZeroOf(shop({ zeroHoldRun: { id: "run-1", heldZero: 0, finishedAt: null } }))).toBe(0);
    expect(heldZeroOf(shop({ zeroHoldRun: null }))).toBe(0);
    expect(heldZeroOf(shop({ zeroHoldRun: undefined }))).toBe(0); // backend viejo
  });

  it("un reporte a pedido posterior (lastRun en modo reporte) no esconde el aviso", () => {
    const s = shop({ lastRun: run({ id: "run-2", mode: "reporte" }, 0) });
    expect(heldZeroOf(s)).toBe(25);
  });

  it("sin ceros retenidos no muestra nada", () => {
    const { container } = render(
      <ShopifyStockZeroHold shop={shop({ zeroHoldRun: null })} isAdmin onOpenReport={jest.fn()} onConfirmed={jest.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("admin confirma en el diálogo con la corrida mostrada y se refresca", async () => {
    mockAck.mockResolvedValue({} as never);
    const onConfirmed = jest.fn();
    render(<ShopifyStockZeroHold shop={shop()} isAdmin onOpenReport={jest.fn()} onConfirmed={onConfirmed} />);
    expect(screen.getByText("25 productos bajarían a 0 en Shopify")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Publicar los ceros" }));
    expect(mockAck).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Sí, publicar los ceros" }));

    await waitFor(() => expect(mockAck).toHaveBeenCalledWith("shop-1", "run-1"));
    await waitFor(() => expect(onConfirmed).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalled();
  });

  it("cancelar no confirma", async () => {
    render(<ShopifyStockZeroHold shop={shop()} isAdmin onOpenReport={jest.fn()} onConfirmed={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Publicar los ceros" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));
    expect(mockAck).not.toHaveBeenCalled();
  });

  it("quien no es admin no ve el botón", () => {
    render(<ShopifyStockZeroHold shop={shop()} isAdmin={false} onOpenReport={jest.fn()} onConfirmed={jest.fn()} />);
    expect(screen.queryByRole("button", { name: "Publicar los ceros" })).not.toBeInTheDocument();
    expect(screen.getByText("Un administrador de la empresa tiene que confirmarlo.")).toBeInTheDocument();
  });

  it("con la confirmación vigente muestra el estado y no el botón", () => {
    render(
      <ShopifyStockZeroHold
        shop={shop({ stockZeroAckAt: new Date(Date.now() - 60_000).toISOString(), stockZeroAckCount: 25 })}
        isAdmin
        onOpenReport={jest.fn()}
        onConfirmed={jest.fn()}
      />,
    );
    expect(screen.getByText(/se ponen en 0 en la próxima corrida/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publicar los ceros" })).not.toBeInTheDocument();
  });

  it("una confirmación vencida (más de 24 h) ya no cuenta: vuelve el botón", () => {
    const old = new Date(Date.now() - 25 * 3_600_000).toISOString();
    render(
      <ShopifyStockZeroHold
        shop={shop({ stockZeroAckAt: old, stockZeroAckCount: 25 })}
        isAdmin
        onOpenReport={jest.fn()}
        onConfirmed={jest.fn()}
      />,
    );
    expect(screen.queryByText(/se ponen en 0 en la próxima corrida/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publicar los ceros" })).toBeInTheDocument();
  });

  it("zeroAckActive: vigente, vencida, sin fecha y que no cubre todos", () => {
    const now = Date.parse("2026-12-29T12:00:00.000Z");
    const at = (h: number) => new Date(now - h * 3_600_000).toISOString();
    expect(zeroAckActive(shop({ stockZeroAckAt: at(23), stockZeroAckCount: 25 }), 25, now)).toBe(true);
    expect(zeroAckActive(shop({ stockZeroAckAt: at(25), stockZeroAckCount: 25 }), 25, now)).toBe(false);
    expect(zeroAckActive(shop({ stockZeroAckAt: null, stockZeroAckCount: 25 }), 25, now)).toBe(false);
    expect(zeroAckActive(shop({ stockZeroAckAt: at(1), stockZeroAckCount: 20 }), 25, now)).toBe(false);
  });

  it("un 409 muestra el mensaje del backend y refresca", async () => {
    mockAck.mockRejectedValue({ response: { status: 409, data: { message: "Esa corrida ya no es la última" } } });
    const onConfirmed = jest.fn();
    render(<ShopifyStockZeroHold shop={shop()} isAdmin onOpenReport={jest.fn()} onConfirmed={onConfirmed} />);
    fireEvent.click(screen.getByRole("button", { name: "Publicar los ceros" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sí, publicar los ceros" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Esa corrida ya no es la última"));
    expect(onConfirmed).toHaveBeenCalled();
  });
});
