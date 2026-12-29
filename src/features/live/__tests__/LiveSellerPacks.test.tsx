import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import LiveSellerPortal from "../LiveSellerPortal";
import LiveSellerPacks from "../LiveSellerPacks";
import {
  portalCreatePack,
  portalMe,
  portalPacks,
  portalSetPackActive,
  portalUpdatePack,
  savePortalSession,
} from "../liveSellerPortalService";
import type { LiveCreatorPack, LiveCreatorPacksOverview, LiveSellerPortalMe } from "../types";

jest.mock("../liveSellerPortalService", () => ({
  ...jest.requireActual("../liveSellerPortalService"),
  portalMe: jest.fn(),
  portalPacks: jest.fn(),
  portalCreatePack: jest.fn(),
  portalUpdatePack: jest.fn(),
  portalSetPackActive: jest.fn(),
}));
jest.mock("qrcode", () => ({ __esModule: true, default: { toDataURL: jest.fn() } }));

const stats = { sales: 0, units: 0, orders: 0, earned: 0, pendingConfirmation: 0, paid: 0, toPay: 0 };
const me: LiveSellerPortalMe = {
  seller: { name: "Rei Hinojosa", social: null, code: "rei-1a2b", agreement: { type: "PERCENT", percent: 10 }, onAir: false, onAirUntil: null },
  store: { name: "Kunca", slug: "kunca" },
  stats,
  today: { units: 0, orders: 0 },
  lastPayoutAt: null,
};
const POLO = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const GORRA = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
const SESSION = "S".repeat(43);
const pack = (over: Partial<LiveCreatorPack> = {}): LiveCreatorPack => ({
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
  variantId: "var-1",
  name: "Pack verano",
  price: 100,
  state: "PUBLISHED",
  liveTotal: 125,
  minPrice: null,
  components: [
    { variantId: POLO, productId: "p1", name: "Polo", variantLabel: "M", quantity: 2, imageUrl: null, livePrice: 50 },
    { variantId: GORRA, productId: "p2", name: "Gorra", variantLabel: "", quantity: 1, imageUrl: null, livePrice: 25 },
  ],
  ...over,
});
const overview = (over: Partial<LiveCreatorPacksOverview> = {}): LiveCreatorPacksOverview => ({
  mode: "aprobacion",
  maxDiscountPct: 10,
  canCreate: true,
  maxPacks: 50,
  packs: [],
  catalog: [
    { variantId: POLO, productId: "p1", name: "Polo", variantLabel: "M", imageUrl: null, livePrice: 50, available: 5 },
    { variantId: GORRA, productId: "p2", name: "Gorra", variantLabel: "", imageUrl: null, livePrice: 25, available: 9 },
  ],
  businessPacks: [],
  ...over,
});
const axiosError = (status: number, message: string) =>
  Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data: { message } } });
const renderPacks = (onExpired = jest.fn()) => {
  render(<LiveSellerPacks slug="kunca" session={SESSION} sellerName="Rei Hinojosa" onExpired={onExpired} />);
  return onExpired;
};
const fillPack = (price: string) => {
  fireEvent.change(screen.getByLabelText("Nombre del pack"), { target: { value: "Pack verano" } });
  fireEvent.change(screen.getByLabelText("Producto 1"), { target: { value: POLO } });
  fireEvent.change(screen.getByLabelText("Cantidad 1"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("Producto 2"), { target: { value: GORRA } });
  fireEvent.change(screen.getByLabelText("Precio bundle total (S/)"), { target: { value: price } });
};

beforeEach(() => {
  jest.resetAllMocks();
  window.localStorage.clear();
  window.history.replaceState(null, "", "/vendedor/kunca");
});

test("the portal has «Mis packs» between «Mis productos» and «Mis ventas» and loads it when opened", async () => {
  (portalMe as jest.Mock).mockResolvedValue(me);
  (portalPacks as jest.Mock).mockResolvedValue(overview());
  savePortalSession("kunca", { token: SESSION, expiresAt: "2099-01-01T00:00:00Z", seller: { name: "Rei" } });
  render(<LiveSellerPortal slug="kunca" />);
  await screen.findByRole("heading", { name: "Hola, Rei" });
  const tabs = screen.getAllByRole("tab").map((t) => t.textContent);
  expect(tabs).toEqual(["Hoy", "Mis productos", "Mis packs", "Mis ventas", "Mis ganancias"]);
  expect(portalPacks).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("tab", { name: "Mis packs" }));
  expect(await screen.findByText("Los packs que armes esperan la aprobación del negocio.")).toBeInTheDocument();
  expect(portalPacks).toHaveBeenCalledWith("kunca", SESSION);
});

test("business-only mode: no create button, only the business message; her own packs can still be paused", async () => {
  (portalPacks as jest.Mock).mockResolvedValue(overview({ mode: "negocio", canCreate: false, packs: [pack()] }));
  renderPacks();
  expect(await screen.findByText("El negocio arma los packs; tú los vendes con tu link.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Crear pack/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Editar" })).not.toBeInTheDocument();
  (portalSetPackActive as jest.Mock).mockResolvedValue(pack({ state: "PAUSED" }));
  fireEvent.click(screen.getByRole("button", { name: "Pausar" }));
  await waitFor(() => expect(portalSetPackActive).toHaveBeenCalledWith("kunca", SESSION, pack().id, false));
});

test("shows each state with its label and only offers pause/resume where it makes sense", async () => {
  (portalPacks as jest.Mock).mockResolvedValue(
    overview({
      packs: [
        pack({ id: "a", name: "Uno", state: "PUBLISHED" }),
        pack({ id: "b", name: "Dos", state: "PAUSED" }),
        pack({ id: "c", name: "Tres", state: "PENDING" }),
        pack({ id: "d", name: "Cuatro", state: "REJECTED" }),
      ],
    }),
  );
  renderPacks();
  await screen.findByText("Uno");
  expect(screen.getByText("● PUBLICADO")).toBeInTheDocument();
  expect(screen.getByText("● PAUSADO")).toBeInTheDocument();
  expect(screen.getByText("● ESPERANDO APROBACIÓN")).toBeInTheDocument();
  expect(screen.getByText("● NO APROBADO")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "Pausar" })).toHaveLength(1);
  expect(screen.getAllByRole("button", { name: "Publicar" })).toHaveLength(1);
});

test("approval mode: creates the pack and says it was sent for review", async () => {
  (portalPacks as jest.Mock).mockResolvedValue(overview());
  (portalCreatePack as jest.Mock).mockResolvedValue(pack({ state: "PENDING" }));
  renderPacks();
  fireEvent.click(await screen.findByRole("button", { name: /Crear pack/ }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Nuevo pack")).toBeInTheDocument();
  expect(within(dialog).getByText("Pack de Rei · solo sale en su link y su live")).toBeInTheDocument();
  fillPack("90");
  fireEvent.click(within(dialog).getByRole("button", { name: "Enviar para aprobación" }));
  await waitFor(() =>
    expect(portalCreatePack).toHaveBeenCalledWith("kunca", SESSION, {
      name: "Pack verano",
      price: 90,
      components: [
        { variantId: POLO, quantity: 2 },
        { variantId: GORRA, quantity: 1 },
      ],
    }),
  );
  expect(await screen.findByText("Pack enviado · el negocio lo revisa y te avisamos")).toBeInTheDocument();
  expect(portalPacks).toHaveBeenCalledTimes(2);
});

test("limits mode: shows the minimum, stops a lower price before sending and accepts the minimum", async () => {
  (portalPacks as jest.Mock).mockResolvedValue(overview({ mode: "limites", maxDiscountPct: 10 }));
  (portalCreatePack as jest.Mock).mockResolvedValue(pack());
  renderPacks();
  fireEvent.click(await screen.findByRole("button", { name: /Crear pack/ }));
  const dialog = await screen.findByRole("dialog");
  fillPack("112.49");
  expect(within(dialog).getByText(/mínimo permitido S\/\s?112\.50/)).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Guardar pack" }));
  expect(await within(dialog).findByText(/El precio mínimo para tus packs es S\/ 112\.50/)).toBeInTheDocument();
  expect(portalCreatePack).not.toHaveBeenCalled();
  fireEvent.change(within(dialog).getByLabelText("Precio bundle total (S/)"), { target: { value: "112.50" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Guardar pack" }));
  await waitFor(() => expect(portalCreatePack).toHaveBeenCalledTimes(1));
  expect(await screen.findByText("✓ Pack «Pack verano» guardado")).toBeInTheDocument();
});

test("a server error (403/400) shows its message inside the dialog and keeps what she typed", async () => {
  (portalPacks as jest.Mock).mockResolvedValue(overview());
  (portalCreatePack as jest.Mock).mockRejectedValue(axiosError(403, "Ese producto no está habilitado para ti."));
  renderPacks();
  fireEvent.click(await screen.findByRole("button", { name: /Crear pack/ }));
  const dialog = await screen.findByRole("dialog");
  fillPack("90");
  fireEvent.click(within(dialog).getByRole("button", { name: "Enviar para aprobación" }));
  expect(await within(dialog).findByText("Ese producto no está habilitado para ti.")).toBeInTheDocument();
  expect(within(dialog).getByLabelText("Nombre del pack")).toHaveValue("Pack verano");
});

test("an expired session (401) sends her back to the login", async () => {
  (portalPacks as jest.Mock).mockRejectedValue(axiosError(401, "Tu sesión terminó."));
  const onExpired = renderPacks();
  await waitFor(() => expect(onExpired).toHaveBeenCalled());
});

test("editing sends only the components that changed", async () => {
  (portalPacks as jest.Mock).mockResolvedValue(overview({ packs: [pack({ state: "REJECTED" })] }));
  (portalUpdatePack as jest.Mock).mockResolvedValue(pack({ state: "PENDING" }));
  renderPacks();
  fireEvent.click(await screen.findByRole("button", { name: "Editar" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Editar pack")).toBeInTheDocument();
  fireEvent.change(within(dialog).getByLabelText("Precio bundle total (S/)"), { target: { value: "95" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Guardar pack" }));
  await waitFor(() =>
    expect(portalUpdatePack).toHaveBeenCalledWith("kunca", SESSION, pack().id, { name: "Pack verano", price: 95 }),
  );
});

test("lists the business packs she can also sell, in their own section", async () => {
  (portalPacks as jest.Mock).mockResolvedValue(
    overview({
      mode: "negocio",
      canCreate: false,
      businessPacks: [{ productId: "n1", variantId: "vn1", name: "Pack del negocio", imageUrl: null, livePrice: 70, available: 4 }],
    }),
  );
  renderPacks();
  expect(await screen.findByText("Packs del negocio que también puedes vender")).toBeInTheDocument();
  expect(screen.getByText("Pack del negocio")).toBeInTheDocument();
});
