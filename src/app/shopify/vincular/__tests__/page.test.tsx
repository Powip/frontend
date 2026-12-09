/**
 * Tests: página /shopify/vincular. Un administrador elige la tienda y el almacén de Powip para la
 * tienda de Shopify que abrió la app. El código llega en el fragmento (#c=…) del enlace.
 */

import { StrictMode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { LINK_CODE_STORAGE_KEY } from "@/lib/shopifyLinkCode";
import { useAuth } from "@/contexts/AuthContext";
import { listWarehouses, type CompanyWarehouses } from "@/services/warehousesService";
import { claimShopifyBilling, linkShopifyApp } from "@/services/shopifyService";
import ShopifyVincularPage from "../page";

const CODE = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE";
const PRICING_URL = "https://admin.shopify.com/store/tienda-1/charges/powip/pricing_plans";

const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockRouter = { replace: mockReplace, push: mockPush };
type Session = Pick<ReturnType<typeof useAuth>, "auth" | "loading">;
let mockSession: Session;
const mockRefreshSession = jest.fn();

jest.mock("next/navigation", () => ({ useRouter: () => mockRouter }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ ...mockSession, refreshSession: mockRefreshSession }) }));
jest.mock("@/services/warehousesService", () => ({ listWarehouses: jest.fn() }));
jest.mock("@/services/shopifyService", () => ({ linkShopifyApp: jest.fn(), claimShopifyBilling: jest.fn() }));
jest.mock("@/components/shared/PowipPulseLoader", () => ({
  PowipPulseLoader: ({ label }: { label?: string }) => <p>{label ?? "Cargando"}</p>,
}));
jest.mock("../../components/shopify-sync-config-modal", () => ({
  ShopifySyncConfigModal: ({
    isOpen,
    onClose,
    shopUrl,
    companyId,
    storeId,
    storeOptions,
  }: {
    isOpen: boolean;
    onClose: () => void;
    shopUrl: string;
    companyId: string;
    storeId: string;
    storeOptions?: { id: string }[];
  }) =>
    isOpen ? (
      <div
        data-testid="sync-modal"
        data-company-id={companyId}
        data-store-id={storeId}
        data-store-options={(storeOptions ?? []).map((s) => s.id).join(",")}
      >
        {shopUrl}
        <button onClick={onClose}>Cerrar asistente</button>
      </div>
    ) : null,
}));

const STORES = [
  { id: "store-a", name: "Tienda A" },
  { id: "store-b", name: "Tienda B" },
];

const WAREHOUSES: CompanyWarehouses = {
  warehouses: [
    { id: "wh-1", name: "Almacén Lima", status: true, store_id: "store-a", company_id: "company-a", type: "PROPIO", is_main: true },
    { id: "wh-2", name: "Almacén Arequipa", status: true, store_id: "store-a", company_id: "company-a", type: "PROPIO", is_main: false },
    { id: "wh-3", name: "Almacén Cerrado", status: false, store_id: "store-a", company_id: "company-a", type: "PROPIO", is_main: false },
  ],
  links: [
    { store_id: "store-a", inventory_id: "wh-2", is_default: true },
    { store_id: "store-a", inventory_id: "wh-1", is_default: false },
    { store_id: "store-b", inventory_id: "wh-1", is_default: true },
  ],
};

function sessionOf(
  opts: { role?: string; platformAdmin?: boolean; company?: unknown; subscription?: unknown; companyId?: string } = {},
): Session {
  return {
    loading: false,
    auth: {
      accessToken: "sesion-de-prueba",
      exp: 0,
      user: {
        id: "user-1",
        email: "admin@fixture.invalid",
        role: opts.role ?? "ADMINISTRADOR",
        permissions: [],
        platformAdmin: opts.platformAdmin,
        companyId: opts.companyId,
      },
      company: opts.company === undefined ? { id: "company-a", name: "Empresa A", stores: STORES } : opts.company,
      subscription: opts.subscription ?? null,
    } as unknown as Session["auth"],
  };
}

const arriveWithCode = (code = CODE) => window.history.replaceState(null, "", `/shopify/vincular#c=${code}`);
const arriveWithoutCode = () => window.history.replaceState(null, "", "/shopify/vincular");

const select = (label: string) => screen.getByLabelText(label) as HTMLSelectElement;

async function renderForm() {
  render(<ShopifyVincularPage />);
  await screen.findByRole("button", { name: "Vincular tienda" });
}

beforeEach(() => {
  jest.clearAllMocks();
  window.sessionStorage.clear();
  arriveWithCode();
  mockSession = sessionOf();
  jest.mocked(listWarehouses).mockResolvedValue(WAREHOUSES);
  mockRefreshSession.mockReset().mockResolvedValue(true);
  // Por defecto el cobro de Shopify está apagado: el alta sigue como siempre.
  jest.mocked(claimShopifyBilling).mockReset().mockResolvedValue({ required: false, active: false, pricingUrl: null });
});

describe("Página para vincular una tienda de Shopify", () => {
  it("sin sesión: guarda el código y manda al login; al volver lo encuentra", async () => {
    mockSession = { auth: null, loading: false };
    const first = render(<ShopifyVincularPage />);

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/login?volver=%2Fshopify%2Fvincular"));
    // El código salió de la URL y quedó guardado para cuando vuelva.
    expect(window.location.hash).toBe("");
    expect(JSON.parse(window.sessionStorage.getItem(LINK_CODE_STORAGE_KEY)!).code).toBe(CODE);
    expect(screen.queryByRole("button", { name: "Vincular tienda" })).not.toBeInTheDocument();
    first.unmount();

    // Vuelve del login: ya no hay # en la URL.
    mockReplace.mockClear();
    mockSession = sessionOf();
    render(<ShopifyVincularPage />);

    expect(await screen.findByRole("button", { name: "Vincular tienda" })).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
    jest.mocked(linkShopifyApp).mockResolvedValue({ shopUrl: "uno.myshopify.com", storeId: "store-a", inventoryId: "wh-2" });
    fireEvent.change(select("Tienda de Powip"), { target: { value: "store-a" } });
    fireEvent.click(screen.getByRole("button", { name: "Vincular tienda" }));
    await waitFor(() => expect(linkShopifyApp).toHaveBeenCalledWith({ code: CODE, storeId: "store-a", inventoryId: "wh-2" }));
  });

  it("en modo estricto (el efecto corre dos veces) el código no se pierde", async () => {
    jest.mocked(linkShopifyApp).mockResolvedValue({ shopUrl: "uno.myshopify.com", storeId: "store-a", inventoryId: "wh-2" });
    mockSession = sessionOf({ company: { id: "company-a", name: "Empresa A", stores: [STORES[0]] } });
    render(
      <StrictMode>
        <ShopifyVincularPage />
      </StrictMode>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Vincular tienda" }));
    await waitFor(() => expect(linkShopifyApp).toHaveBeenCalledWith({ code: CODE, storeId: "store-a", inventoryId: "wh-2" }));
  });

  it("mientras la sesión carga, muestra el loader y no manda al login", () => {
    mockSession = { auth: null, loading: true };
    render(<ShopifyVincularPage />);

    expect(screen.getByText("Cargando...")).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(listWarehouses).not.toHaveBeenCalled();
  });

  it("sin código: explica que hay que abrir la app en Shopify", async () => {
    arriveWithoutCode();
    render(<ShopifyVincularPage />);

    expect(
      await screen.findByText(
        "No encontramos el código de vinculación. Abre la app de Powip en el admin de Shopify y toca «Vincular con mi cuenta de Powip».",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vincular tienda" })).not.toBeInTheDocument();
    expect(listWarehouses).not.toHaveBeenCalled();
  });

  it("sin empresa: no muestra el formulario y ofrece ir a Powip", async () => {
    mockSession = sessionOf({ company: null });
    render(<ShopifyVincularPage />);

    expect(
      await screen.findByText(
        "Tu usuario todavía no tiene una empresa en Powip. Termina de crearla y vuelve a tocar «Vincular con mi cuenta de Powip» en Shopify.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vincular tienda" })).not.toBeInTheDocument();
    expect(listWarehouses).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Ir a Powip" }));
    expect(mockPush).toHaveBeenCalledWith("/dashboard");
  });

  it("no admin: no muestra el formulario", async () => {
    mockSession = sessionOf({ role: "VENDEDOR" });
    render(<ShopifyVincularPage />);

    expect(
      await screen.findByText(
        "Solo un administrador de la empresa puede vincular una tienda de Shopify. Pídele a un administrador que abra la app de Powip en Shopify.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vincular tienda" })).not.toBeInTheDocument();
    expect(listWarehouses).not.toHaveBeenCalled();
  });

  it("un superadmin de la plataforma sin rol de administrador de la empresa no ve el formulario", async () => {
    mockSession = sessionOf({ role: "VENDEDOR", platformAdmin: true });
    render(<ShopifyVincularPage />);

    expect(
      await screen.findByText(
        "Solo un administrador de la empresa puede vincular una tienda de Shopify. Pídele a un administrador que abra la app de Powip en Shopify.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vincular tienda" })).not.toBeInTheDocument();
    expect(listWarehouses).not.toHaveBeenCalled();
  });

  it("admin: preselecciona el almacén por defecto de la tienda y llama a linkShopifyApp con code, storeId e inventoryId", async () => {
    jest.mocked(linkShopifyApp).mockResolvedValue({ shopUrl: "uno.myshopify.com", storeId: "store-a", inventoryId: "wh-2" });
    await renderForm();

    expect(screen.getByText("Vincular tienda de Shopify")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Elige la tienda y el almacén de Powip para tu tienda de Shopify. Los pedidos nuevos entrarán a esa tienda y el stock se tomará de ese almacén.",
      ),
    ).toBeInTheDocument();
    // Dice a qué empresa de Powip se vincula.
    expect(screen.getByText("Se vinculará con la empresa Empresa A.")).toBeInTheDocument();
    // Con dos tiendas no hay ninguna elegida todavía y el botón espera.
    expect(select("Tienda de Powip").value).toBe("");
    expect(screen.getByRole("button", { name: "Vincular tienda" })).toBeDisabled();

    fireEvent.change(select("Tienda de Powip"), { target: { value: "store-a" } });
    expect(select("Almacén").value).toBe("wh-2");
    // Un almacén inactivo no se ofrece.
    expect(within(select("Almacén")).queryByText("Almacén Cerrado")).not.toBeInTheDocument();

    // Cambiar de tienda trae el almacén por defecto de la nueva.
    fireEvent.change(select("Tienda de Powip"), { target: { value: "store-b" } });
    expect(select("Almacén").value).toBe("wh-1");
    // Una elección manual se respeta.
    fireEvent.change(select("Almacén"), { target: { value: "wh-2" } });
    expect(select("Almacén").value).toBe("wh-2");

    fireEvent.click(screen.getByRole("button", { name: "Vincular tienda" }));

    await waitFor(() => expect(linkShopifyApp).toHaveBeenCalledTimes(1));
    expect(linkShopifyApp).toHaveBeenCalledWith({ code: CODE, storeId: "store-b", inventoryId: "wh-2" });
  });

  it("con una sola tienda, queda elegida junto con su almacén por defecto", async () => {
    mockSession = sessionOf({ company: { id: "company-a", name: "Empresa A", stores: [STORES[0]] } });
    await renderForm();

    expect(select("Tienda de Powip").value).toBe("store-a");
    expect(select("Almacén").value).toBe("wh-2");
    expect(screen.getByRole("button", { name: "Vincular tienda" })).toBeEnabled();
  });

  it("sin almacén por defecto activo, deja el almacén sin elegir y el botón espera", async () => {
    jest.mocked(listWarehouses).mockResolvedValue({ ...WAREHOUSES, links: [{ store_id: "store-a", inventory_id: "wh-3", is_default: true }] });
    mockSession = sessionOf({ company: { id: "company-a", name: "Empresa A", stores: [STORES[0]] } });
    await renderForm();

    expect(select("Almacén").value).toBe("");
    expect(screen.getByRole("button", { name: "Vincular tienda" })).toBeDisabled();
  });

  it("mientras vincula, el botón dice «Vinculando…» y no se puede repetir", async () => {
    let finish: (value: { shopUrl: string; storeId: string; inventoryId: string }) => void = () => {};
    jest.mocked(linkShopifyApp).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    mockSession = sessionOf({ company: { id: "company-a", name: "Empresa A", stores: [STORES[0]] } });
    await renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Vincular tienda" }));
    const busy = await screen.findByRole("button", { name: "Vinculando…" });
    expect(busy).toBeDisabled();
    fireEvent.click(busy);
    expect(linkShopifyApp).toHaveBeenCalledTimes(1);

    await act(async () => finish({ shopUrl: "uno.myshopify.com", storeId: "store-a", inventoryId: "wh-2" }));
  });

  it("éxito: borra el código y abre el asistente con shopUrl, storeId y las tiendas", async () => {
    jest.mocked(linkShopifyApp).mockResolvedValue({ shopUrl: "uno.myshopify.com", storeId: "store-b", inventoryId: "wh-1" });
    await renderForm();
    expect(window.sessionStorage.getItem(LINK_CODE_STORAGE_KEY)).not.toBeNull();

    fireEvent.change(select("Tienda de Powip"), { target: { value: "store-b" } });
    fireEvent.click(screen.getByRole("button", { name: "Vincular tienda" }));

    expect(
      await screen.findByText(
        "¡Listo! uno.myshopify.com quedó vinculada a Tienda B. Puedes volver a Shopify: la app ya muestra el estado de la conexión. Ahora configura la primera sincronización.",
      ),
    ).toBeInTheDocument();
    expect(window.sessionStorage.getItem(LINK_CODE_STORAGE_KEY)).toBeNull();
    expect(screen.queryByRole("button", { name: "Vincular tienda" })).not.toBeInTheDocument();

    const modal = screen.getByTestId("sync-modal");
    expect(modal).toHaveTextContent("uno.myshopify.com");
    expect(modal).toHaveAttribute("data-company-id", "company-a");
    expect(modal).toHaveAttribute("data-store-id", "store-b");
    expect(modal).toHaveAttribute("data-store-options", "store-a,store-b");

    // Si lo cierra, puede volver a abrirlo.
    fireEvent.click(screen.getByRole("button", { name: "Cerrar asistente" }));
    expect(screen.queryByTestId("sync-modal")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Configurar sincronización" }));
    expect(screen.getByTestId("sync-modal")).toBeInTheDocument();
  });

  it("410: muestra el mensaje, borra el código y no deja volver a intentarlo con él", async () => {
    jest.mocked(linkShopifyApp).mockRejectedValue({ response: { status: 410, data: { message: "Código inválido" } } });
    mockSession = sessionOf({ company: { id: "company-a", name: "Empresa A", stores: [STORES[0]] } });
    await renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Vincular tienda" }));

    expect(
      await screen.findByText("El código venció o ya se usó. Vuelve a Shopify y toca «Vincular con mi cuenta de Powip» otra vez."),
    ).toBeInTheDocument();
    expect(window.sessionStorage.getItem(LINK_CODE_STORAGE_KEY)).toBeNull();
    expect(screen.queryByRole("button", { name: "Vincular tienda" })).not.toBeInTheDocument();
  });

  it("un 410 de un envío viejo que llega después del éxito no reemplaza la pantalla de éxito", async () => {
    let finishFirst: (value: { shopUrl: string; storeId: string; inventoryId: string }) => void = () => {};
    let rejectSecond: (reason: unknown) => void = () => {};
    jest
      .mocked(linkShopifyApp)
      .mockReturnValueOnce(new Promise((resolve) => (finishFirst = resolve)))
      .mockReturnValueOnce(new Promise((_, reject) => (rejectSecond = reject)));
    mockSession = sessionOf({ company: { id: "company-a", name: "Empresa A", stores: [STORES[0]] } });
    await renderForm();

    // Dos envíos en el mismo instante, antes de que el botón llegue a deshabilitarse.
    const form = screen.getByRole("button", { name: "Vincular tienda" }).closest("form") as HTMLFormElement;
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    expect(linkShopifyApp).toHaveBeenCalledTimes(2);

    await act(async () => finishFirst({ shopUrl: "uno.myshopify.com", storeId: "store-a", inventoryId: "wh-2" }));
    expect(await screen.findByText(/uno\.myshopify\.com quedó vinculada a Tienda A/)).toBeInTheDocument();

    await act(async () => rejectSecond({ response: { status: 410, data: { message: "Código inválido" } } }));

    expect(screen.getByText(/uno\.myshopify\.com quedó vinculada a Tienda A/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Configurar sincronización" })).toBeInTheDocument();
    expect(screen.queryByText(/El código venció o ya se usó/)).not.toBeInTheDocument();
  });

  it("404: muestra el mensaje del backend, conserva el código y deja corregir la elección", async () => {
    jest.mocked(linkShopifyApp).mockRejectedValue({ response: { status: 404, data: { message: "No encontramos ese almacén en tu empresa." } } });
    mockSession = sessionOf({ company: { id: "company-a", name: "Empresa A", stores: [STORES[0]] } });
    await renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Vincular tienda" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No encontramos ese almacén en tu empresa.");
    expect(JSON.parse(window.sessionStorage.getItem(LINK_CODE_STORAGE_KEY)!).code).toBe(CODE);
    expect(screen.getByRole("button", { name: "Vincular tienda" })).toBeEnabled();

    // El mensaje se va al volver a elegir y un nuevo intento usa el mismo código.
    fireEvent.change(select("Almacén"), { target: { value: "wh-1" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Vincular tienda" }));
    await waitFor(() => expect(linkShopifyApp).toHaveBeenCalledTimes(2));
    expect(linkShopifyApp).toHaveBeenLastCalledWith({ code: CODE, storeId: "store-a", inventoryId: "wh-1" });
    // La segunda respuesta también termina de procesarse antes de cerrar el test.
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("un error sin respuesta del backend muestra el texto general", async () => {
    jest.mocked(linkShopifyApp).mockRejectedValue(new Error("Network Error"));
    mockSession = sessionOf({ company: { id: "company-a", name: "Empresa A", stores: [STORES[0]] } });
    await renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Vincular tienda" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos vincular la tienda. Inténtalo de nuevo.");
  });

  it("sin almacenes activos: explica cómo crear uno", async () => {
    jest.mocked(listWarehouses).mockResolvedValue({ warehouses: [WAREHOUSES.warehouses[2]], links: [] });
    render(<ShopifyVincularPage />);

    expect(
      await screen.findByText("Tu empresa todavía no tiene almacenes. Crea uno en Configuración › Almacenes y vuelve a intentarlo."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vincular tienda" })).not.toBeInTheDocument();
  });

  it("sin tiendas en la empresa: explica cómo crear una", async () => {
    mockSession = sessionOf({ company: { id: "company-a", name: "Empresa A", stores: [] } });
    render(<ShopifyVincularPage />);

    expect(
      await screen.findByText("Tu empresa todavía no tiene tiendas. Crea una en Configuración › Tiendas y vuelve a intentarlo."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vincular tienda" })).not.toBeInTheDocument();
  });

  it("si no se pueden leer los almacenes, lo dice y no muestra el formulario", async () => {
    jest.mocked(listWarehouses).mockRejectedValue(new Error("caído"));
    render(<ShopifyVincularPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar los almacenes de tu empresa. Recarga la página para intentarlo de nuevo.",
    );
    expect(screen.queryByRole("button", { name: "Vincular tienda" })).not.toBeInTheDocument();
    // El código sigue guardado para cuando recargue.
    expect(window.sessionStorage.getItem(LINK_CODE_STORAGE_KEY)).not.toBeNull();
  });

  it("el código no aparece en pantalla", async () => {
    jest.mocked(linkShopifyApp).mockRejectedValue({ response: { status: 404, data: { message: "No encontramos esa tienda." } } });
    await renderForm();

    const inputsHoldingCode = () =>
      Array.from(document.querySelectorAll("input, select, textarea")).filter((el) => (el as HTMLInputElement).value.includes(CODE));
    expect(document.body.innerHTML).not.toContain(CODE);
    expect(inputsHoldingCode()).toHaveLength(0);
    expect(window.location.href).not.toContain(CODE);

    fireEvent.change(select("Tienda de Powip"), { target: { value: "store-a" } });
    fireEvent.click(screen.getByRole("button", { name: "Vincular tienda" }));
    await screen.findByRole("alert");

    expect(document.body.innerHTML).not.toContain(CODE);
    expect(inputsHoldingCode()).toHaveLength(0);
  });
});

describe("Sin empresa y con un plan que cobra Shopify", () => {
  const NO_COMPANY_TEXT =
    "Tu usuario todavía no tiene una empresa en Powip. Termina de crearla y vuelve a tocar «Vincular con mi cuenta de Powip» en Shopify.";

  beforeEach(() => {
    mockSession = sessionOf({ company: null });
  });

  it("sin empresa y con plan de Shopify activo: llama a refreshSession y ofrece «Crear mi empresa»", async () => {
    jest.mocked(claimShopifyBilling).mockResolvedValue({ required: true, active: true, pricingUrl: null });
    render(<ShopifyVincularPage />);

    const createCompany = await screen.findByRole("button", { name: "Crear mi empresa" });
    expect(claimShopifyBilling).toHaveBeenCalledTimes(1);
    expect(claimShopifyBilling).toHaveBeenCalledWith(CODE);
    expect(mockRefreshSession).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(NO_COMPANY_TEXT)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Vincular tienda" })).not.toBeInTheDocument();
    expect(listWarehouses).not.toHaveBeenCalled();

    fireEvent.click(createCompany);
    expect(mockPush).toHaveBeenCalledWith("/new-company");
  });

  it("al renovarse la sesión tras activar (sigue sin empresa), el aviso sigue y no se reclama otra vez", async () => {
    jest.mocked(claimShopifyBilling).mockResolvedValue({ required: true, active: true, pricingUrl: null });
    const page = render(<ShopifyVincularPage />);
    await screen.findByRole("button", { name: "Crear mi empresa" });

    // La sesión renovada trae el plan vigente en un objeto nuevo del mismo usuario, todavía sin empresa.
    mockSession = sessionOf({ company: null, subscription: { id: "s1", status: "ACTIVE", gateway: "SHOPIFY" } });
    await act(async () => {
      page.rerender(<ShopifyVincularPage />);
    });

    expect(screen.getByRole("button", { name: "Crear mi empresa" })).toBeInTheDocument();
    expect(screen.queryByText(NO_COMPANY_TEXT)).not.toBeInTheDocument();
    expect(claimShopifyBilling).toHaveBeenCalledTimes(1);
    expect(mockRefreshSession).toHaveBeenCalledTimes(1);
  });

  it("sin empresa y cobro apagado: el mensaje de hoy", async () => {
    jest.mocked(claimShopifyBilling).mockResolvedValue({ required: false, active: false, pricingUrl: null });
    render(<ShopifyVincularPage />);

    expect(await screen.findByText(NO_COMPANY_TEXT)).toBeInTheDocument();
    expect(claimShopifyBilling).toHaveBeenCalledWith(CODE);
    expect(screen.queryByRole("button", { name: "Crear mi empresa" })).not.toBeInTheDocument();
    expect(mockRefreshSession).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Ir a Powip" }));
    expect(mockPush).toHaveBeenCalledWith("/dashboard");
  });

  it("sin empresa y sin plan: enlace a la página de planes", async () => {
    jest.mocked(claimShopifyBilling).mockResolvedValue({ required: true, active: false, pricingUrl: PRICING_URL });
    render(<ShopifyVincularPage />);

    const link = await screen.findByRole("link", { name: "Elegir plan en Shopify" });
    expect(link).toHaveAttribute("href", PRICING_URL);
    expect(screen.queryByText(NO_COMPANY_TEXT)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear mi empresa" })).not.toBeInTheDocument();
    expect(mockRefreshSession).not.toHaveBeenCalled();
  });

  it("sin empresa, mientras revisa el plan no muestra el mensaje de «sin empresa»", async () => {
    jest.mocked(claimShopifyBilling).mockReturnValue(new Promise(() => {}));
    render(<ShopifyVincularPage />);

    expect(await screen.findByText("Revisando tu plan de Shopify…")).toBeInTheDocument();
    expect(screen.queryByText(NO_COMPANY_TEXT)).not.toBeInTheDocument();
  });

  it("sin empresa y un error que no es de código vencido (503): muestra el mensaje y deja reintentar", async () => {
    jest
      .mocked(claimShopifyBilling)
      .mockRejectedValueOnce({ response: { status: 503, data: { message: "No pudimos verificar tu plan." } } })
      .mockResolvedValue({ required: true, active: false, pricingUrl: PRICING_URL });
    render(<ShopifyVincularPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos verificar tu plan.");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("link", { name: "Elegir plan en Shopify" })).toBeInTheDocument();
    expect(claimShopifyBilling).toHaveBeenCalledTimes(2);
  });

  it("sin empresa y código vencido (410) en el reclamo: muestra el aviso, borra el código y no ofrece reintentar", async () => {
    jest.mocked(claimShopifyBilling).mockRejectedValue({ response: { status: 410 } });
    render(<ShopifyVincularPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El código venció o ya se usó. Vuelve a Shopify y toca «Vincular con mi cuenta de Powip» otra vez.",
    );
    expect(window.sessionStorage.getItem(LINK_CODE_STORAGE_KEY)).toBeNull();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    expect(screen.queryByText(NO_COMPANY_TEXT)).not.toBeInTheDocument();
    expect(claimShopifyBilling).toHaveBeenCalledTimes(1);
  });

  it("con user.companyId cargado y la empresa todavía sin cargar: no reclama (mismo criterio que el guard de rutas)", async () => {
    // El usuario ya tiene empresa aunque `auth.company` todavía sea null: el plan no se asocia a una cuenta que ya la tiene.
    mockSession = sessionOf({ company: null, companyId: "company-a" });
    jest.mocked(claimShopifyBilling).mockResolvedValue({ required: true, active: true, pricingUrl: null });
    render(<ShopifyVincularPage />);

    expect(await screen.findByText(NO_COMPANY_TEXT)).toBeInTheDocument();
    await act(async () => {});
    expect(claimShopifyBilling).not.toHaveBeenCalled();
    expect(mockRefreshSession).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Crear mi empresa" })).not.toBeInTheDocument();
  });

  it("con empresa no llama al reclamo", async () => {
    mockSession = sessionOf();
    await renderForm();

    expect(claimShopifyBilling).not.toHaveBeenCalled();
  });

  it("sin código no llama al reclamo", async () => {
    arriveWithoutCode();
    render(<ShopifyVincularPage />);

    await screen.findByText(/No encontramos el código de vinculación/);
    expect(claimShopifyBilling).not.toHaveBeenCalled();
  });

  it("sin sesión no llama al reclamo", async () => {
    mockSession = { auth: null, loading: false };
    render(<ShopifyVincularPage />);

    await waitFor(() => expect(mockReplace).toHaveBeenCalled());
    expect(claimShopifyBilling).not.toHaveBeenCalled();
  });
});
