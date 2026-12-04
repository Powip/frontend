/**
 * Tests: aviso de re-autorización de una tienda de Shopify (FEAT-23 T6, parte 4).
 *
 * 1. Tienda de la app pública (`authSource: "public_app"`) con re-autorización pendiente:
 *    muestra el texto para abrir Powip desde el admin de Shopify, no el botón, y no pide la URL
 *    de autorización aunque el usuario sea admin.
 * 2. Tienda de custom app o sin `authSource`: se mantiene el botón para admin y el texto de
 *    siempre para quien no es admin.
 */

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { requestShopifyAuthUrl, type ShopifyShopReauthorization, type ShopifyStockShop } from "@/services/shopifyStockService";
import ShopifyStockShopCard from "../ShopifyStockShopCard";

jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() },
}));
jest.mock("@/services/shopifyStockService", () => ({
  requestShopifyAuthUrl: jest.fn(),
  getShopifyStockReport: jest.fn(),
  getShopifyStockRun: jest.fn(),
  requestShopifyStockRun: jest.fn(),
  changeShopifyStockMode: jest.fn(),
  listShopifyStockShops: jest.fn(),
}));
jest.mock("@/lib/browserNavigation", () => ({ goToExternalPage: jest.fn() }));
jest.mock("@/services/warehousesService", () => ({ listWarehouses: jest.fn() }));

const mockAuthUrl = jest.mocked(requestShopifyAuthUrl);

// Texto a revisar (Octa): el mismo que muestra el componente.
const PUBLIC_APP_TEXT =
  "Esta tienda usa la app de Powip de la Shopify App Store. Para volver a autorizarla, abre Powip desde el admin de Shopify.";
const ADMIN_BUTTON = "Volver a autorizar en Shopify";
const NON_ADMIN_TEXT = "Un administrador de la empresa tiene que volver a autorizarla.";

const shop = (over: Partial<ShopifyStockShop> = {}): ShopifyStockShop => ({
  id: "shop-1",
  shopUrl: "tienda-prueba.myshopify.com",
  storeId: null,
  inventoryId: null,
  stockMode: "reporte",
  stockLocationId: null,
  isActive: true,
  healthStatus: "ok",
  needsReauthorization: true,
  stockPublishError: null,
  stockPublishErrorAt: null,
  stockAckOnlineLocations: null,
  lastRun: null,
  runningRun: null,
  ...over,
});

const reauth = (): ShopifyShopReauthorization => ({
  shopId: "shop-1",
  shopUrl: "tienda-prueba.myshopify.com",
  storeId: null,
  isActive: true,
  healthStatus: "token_revocado",
  tokenHealthy: false,
  grantedScopes: null,
  missingScopes: null,
  scopesCheckedAt: null,
  scopesSource: null,
  scopesError: null,
  needsReauthorization: true,
  reasons: ["token_revocado"],
});

function renderCard(s: ShopifyStockShop, isAdmin: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ShopifyStockShopCard
        shop={s}
        shops={[s]}
        reauthorization={reauth()}
        storeName={null}
        warehouseName={null}
        isAdmin={isAdmin}
        onRefresh={jest.fn()}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("ShopifyStockShopCard: re-autorización", () => {
  it("public_app con re-autorización pendiente: muestra el texto y no el botón, y no pide la URL aunque sea admin", async () => {
    const user = userEvent.setup();
    renderCard(shop({ authSource: "public_app" }), true);

    expect(screen.getByText(PUBLIC_APP_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ADMIN_BUTTON })).not.toBeInTheDocument();
    expect(screen.queryByText(NON_ADMIN_TEXT)).not.toBeInTheDocument();

    expect(mockAuthUrl).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: ADMIN_BUTTON })).not.toBeInTheDocument();
    await user.click(screen.getByText(PUBLIC_APP_TEXT));
    expect(mockAuthUrl).not.toHaveBeenCalled();
  });

  it("public_app para quien no es admin: muestra el mismo texto, sin el aviso de administrador", () => {
    renderCard(shop({ authSource: "public_app" }), false);

    expect(screen.getByText(PUBLIC_APP_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(NON_ADMIN_TEXT)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ADMIN_BUTTON })).not.toBeInTheDocument();
  });

  it("custom_app o sin authSource: el botón para admin y el texto de siempre para no admin", () => {
    const { unmount } = renderCard(shop({ authSource: "custom_app" }), true);
    expect(screen.getByRole("button", { name: ADMIN_BUTTON })).toBeInTheDocument();
    expect(screen.queryByText(PUBLIC_APP_TEXT)).not.toBeInTheDocument();
    unmount();

    const { unmount: unmountNoAuthSource } = renderCard(shop(), true);
    expect(screen.getByRole("button", { name: ADMIN_BUTTON })).toBeInTheDocument();
    expect(screen.queryByText(PUBLIC_APP_TEXT)).not.toBeInTheDocument();
    unmountNoAuthSource();

    renderCard(shop({ authSource: "custom_app" }), false);
    expect(screen.getByText(NON_ADMIN_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(PUBLIC_APP_TEXT)).not.toBeInTheDocument();
  });
});
