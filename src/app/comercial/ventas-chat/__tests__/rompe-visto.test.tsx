import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import RompeVistoSection from "@/components/ventas-chat/RompeVistoSection";
import RompeVistosView from "@/components/ventas-chat/RompeVistosView";
import RompeVistoConfigDialog from "@/components/ventas-chat/RompeVistoConfigDialog";
import { renderRvText, rvOfferText, rvStepsError, rvWhen } from "@/components/ventas-chat/rompeVistoLib";
import * as rv from "@/services/crmRompeVisto";
import type { RvChat, RvConfig, RvList, RvStep } from "@/types/crmRompeVisto";
import type { StoreProduct } from "@/types/crmStoreProducts";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => "/comercial/ventas-chat/rompe-vistos",
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), put: jest.fn(), delete: jest.fn() },
}));
const toastMock = { error: jest.fn(), success: jest.fn() };
jest.mock("sonner", () => ({
  toast: { error: (m: string) => toastMock.error(m), success: (m: string) => toastMock.success(m) },
}));
const me = { isSupervisor: true };
jest.mock("@/hooks/useCrmMe", () => ({
  useCrmMe: () => ({ isAdmin: me.isSupervisor, isSupervisor: me.isSupervisor, stores: [], fromServer: true }),
}));
jest.mock("@/hooks/useCrmTeam", () => ({
  useTeamMembers: () => ({ data: [{ userId: "u-rosa", userName: "Rosa Quispe" }] }),
}));
jest.mock("@/services/crmRompeVisto", () => ({
  listRompeVistos: jest.fn(),
  getRvConfig: jest.fn(),
  listRvMaterials: jest.fn(),
  saveRvConfig: jest.fn(),
  getRvConversation: jest.fn(),
  startRv: jest.fn(),
  pauseRv: jest.fn(),
  stopRv: jest.fn(),
  sendRv: jest.fn(),
  removeMyRvVersion: jest.fn(),
}));
const m = rv as jest.Mocked<typeof rv>;

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

const step = (o: Partial<RvStep> = {}): RvStep => ({
  position: 1,
  afterHours: 12,
  price: 99,
  minPrice: 95,
  freeShipping: true,
  giftProductId: null,
  giftName: null,
  validHours: 12,
  material: { id: "mat-v", kind: "video", title: "Video 15 s" },
  message: "Hola {nombre}, {producto} a S/ {precio}{envio}. Vence en {vigencia} h.",
  offer: "S/ 99 + envío gratis",
  outsideWindow: false,
  ...o,
});

const chat = (o: Partial<RvChat> = {}): RvChat => ({
  id: "rv1",
  storeProductId: "sp1",
  productName: "Chompa Andina",
  phase: "due",
  paused: false,
  sentCount: 0,
  totalSteps: 2,
  nextIndex: 0,
  dueAt: new Date().toISOString(),
  lateMinutes: 0,
  baseAt: new Date().toISOString(),
  sender: "seller",
  canEditMessage: true,
  canEditMedia: true,
  canLowerPrice: true,
  steps: [step(), step({ position: 2, afterHours: 30, price: 89, minPrice: null, material: null, outsideWindow: true })],
  log: [],
  myVersion: null,
  nextMessage: "Hola Ana, Chompa Andina a S/ 99 + envío gratis. Vence en 12 h.",
  windowClosed: false,
  nextTemplate: "Hola {nombre}, {producto} a S/ {precio}{envio}. Vence en {vigencia} h.",
  ...o,
});

beforeAll(() => {
  global.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

beforeEach(() => {
  jest.clearAllMocks();
  me.isSupervisor = true;
  m.listRvMaterials.mockResolvedValue([
    { id: "mat-v", kind: "video", title: "Video 15 s", sheetName: "Chompa" },
    { id: "mat-f", kind: "photo", title: "Foto en modelo", sheetName: null },
  ]);
});

describe("reglas del rompe visto (iguales a ms-crm)", () => {
  it("llena las variables del mensaje", () => {
    expect(
      renderRvText("Hola {nombre}: {producto} a S/ {precio}{envio}{regalo}. Vence en {vigencia} h.", {
        customerName: "Ana Pérez",
        productName: "Chompa",
        price: 89.5,
        freeShipping: true,
        giftName: "Gorro",
        validHours: 12,
      }),
    ).toBe("Hola Ana: Chompa a S/ 89.50 + envío gratis + de regalo Gorro. Vence en 12 h.");
    expect(rvOfferText(99, false, null)).toBe("S/ 99");
  });

  it("cada descuento debe ser más barato y salir después del anterior", () => {
    const s = { afterHours: 12, price: 99, minPrice: null, validHours: 12, message: "Hola" };
    expect(rvStepsError([s], 120, false)).toBeNull();
    expect(rvStepsError([{ ...s, price: 120 }], 120, false)).toMatch(/menor que S\/ 120/);
    expect(rvStepsError([s, { ...s, price: 89 }], 120, false)).toMatch(/después del descuento 1/);
    expect(rvStepsError([s, { ...s, afterHours: 24, price: 89, minPrice: 95 }], 120, true)).toMatch(/precio mínimo/);
    expect(rvStepsError([{ ...s, message: " " }], 120, false)).toMatch(/escribe el mensaje/);
  });

  it("dice hoy, mañana o en N días", () => {
    const now = new Date(2026, 11, 16, 10, 0);
    expect(rvWhen(new Date(2026, 11, 16, 22, 52).toISOString(), now)).toBe("Hoy 22:52");
    expect(rvWhen(new Date(2026, 11, 17, 9, 5).toISOString(), now)).toBe("Mañana 09:05");
    expect(rvWhen(new Date(2026, 11, 19, 9, 5).toISOString(), now)).toBe("En 3 días · 09:05");
  });
});

describe("recuadro del chat", () => {
  const conversation = { id: "c1", contactName: "Ana Pérez" };

  it("sin rompe visto en marcha: elige el producto del anuncio e inicia", async () => {
    m.getRvConversation.mockResolvedValue({
      candidates: [
        { storeProductId: "sp0", productName: "Polo", suggested: false },
        { storeProductId: "sp1", productName: "Chompa Andina", suggested: true },
      ],
      chat: null,
    });
    m.startRv.mockResolvedValue({ candidates: [], chat: chat() });
    wrap(<RompeVistoSection conversation={conversation} />);
    const select = await screen.findByLabelText("Producto del rompe visto");
    expect(select).toHaveValue("sp1");
    fireEvent.click(screen.getByRole("button", { name: /Iniciar/ }));
    await waitFor(() => expect(m.startRv).toHaveBeenCalledWith("c1", "sp1"));
    expect(await screen.findByTestId("rv-box")).toHaveTextContent("Rompe visto · Chompa Andina");
  });

  it("no aparece si la tienda no tiene productos con rompe visto", async () => {
    m.getRvConversation.mockResolvedValue({ candidates: [], chat: null });
    const { container } = wrap(<RompeVistoSection conversation={conversation} />);
    await waitFor(() => expect(m.getRvConversation).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("muestra los pasos y envía el descuento con precio, adjunto y versión propia", async () => {
    m.getRvConversation.mockResolvedValue({ candidates: [], chat: chat() });
    m.sendRv.mockResolvedValue({ chat: { candidates: [], chat: chat({ sentCount: 1, nextIndex: 1, phase: "scheduled" }) } });
    wrap(<RompeVistoSection conversation={conversation} />);
    const box = await screen.findByTestId("rv-box");
    expect(box).toHaveTextContent("S/ 99 + envío gratis");
    expect(box).toHaveTextContent("Toca ahora");
    expect(box).toHaveTextContent("fuera de 24 h");
    fireEvent.click(within(box).getByRole("button", { name: /Enviar el 1.º/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByTestId("rvs-preview")).toHaveTextContent("Hola Ana, Chompa Andina a S/ 99 + envío gratis.");
    fireEvent.change(within(dialog).getByLabelText("Precio (S/)"), { target: { value: "90" } });
    expect(within(dialog).getByText("Entre S/ 95 y S/ 99.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /^Enviar$/ })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Precio (S/)"), { target: { value: "96" } });
    await waitFor(() => expect(within(dialog).getByRole("option", { name: /Foto en modelo/ })).toBeInTheDocument());
    fireEvent.change(within(dialog).getByLabelText("Adjunto"), { target: { value: "mat-f" } });
    fireEvent.click(within(dialog).getByLabelText(/Guardar como mi versión/));
    fireEvent.click(within(dialog).getByRole("button", { name: /^Enviar$/ }));
    await waitFor(() =>
      expect(m.sendRv).toHaveBeenCalledWith("c1", {
        price: 96,
        message: "Hola {nombre}, {producto} a S/ {precio}{envio}. Vence en {vigencia} h.",
        materialId: "mat-f",
        saveAsMine: true,
      }),
    );
    expect(toastMock.success).toHaveBeenCalledWith("Descuento enviado.");
  });

  it("sin permisos de cambio: precio fijo, mensaje de solo lectura y sin «mi versión»", async () => {
    m.getRvConversation.mockResolvedValue({
      candidates: [],
      chat: chat({ canEditMessage: false, canEditMedia: false, canLowerPrice: false }),
    });
    m.sendRv.mockResolvedValue({ chat: { candidates: [], chat: null } });
    wrap(<RompeVistoSection conversation={conversation} />);
    fireEvent.click(await screen.findByRole("button", { name: /Enviar el 1.º/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByLabelText("Precio (S/)")).toBeNull();
    expect(within(dialog).getByLabelText("Mensaje")).toHaveAttribute("readonly");
    expect(within(dialog).getByLabelText("Adjunto")).toBeDisabled();
    expect(within(dialog).queryByLabelText(/Guardar como mi versión/)).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: /^Enviar$/ }));
    await waitFor(() => expect(m.sendRv).toHaveBeenCalledWith("c1", {}));
  });

  it("muestra el aviso de 24 h y pausa en el chat", async () => {
    m.getRvConversation.mockResolvedValue({
      candidates: [],
      chat: chat({ sentCount: 1, nextIndex: 1, phase: "scheduled", log: [{ position: 1, price: 97, byName: "Rosa", sentAt: new Date().toISOString() }] }),
    });
    m.pauseRv.mockResolvedValue({ candidates: [], chat: chat({ paused: true, phase: "paused" }) });
    wrap(<RompeVistoSection conversation={conversation} />);
    const box = await screen.findByTestId("rv-box");
    expect(box).toHaveTextContent("S/ 97 + envío gratis");
    expect(box).toHaveTextContent("Enviado por Rosa");
    fireEvent.click(within(box).getByRole("button", { name: /Enviar el 2.º/ }));
    expect(await screen.findByText(/Sale después de 24 h/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(within(box).getByRole("button", { name: /Pausar en este chat/ }));
    await waitFor(() => expect(m.pauseRv).toHaveBeenCalledWith("c1", true));
    expect(await screen.findAllByText("Pausado")).not.toHaveLength(0);
  });
});

describe("pantalla «Rompe vistos»", () => {
  const list = (o: Partial<RvList> = {}): RvList => ({
    rows: [
      {
        conversationId: "c1",
        customerName: "Ana Pérez",
        storeId: "st1",
        productName: "Chompa Andina",
        position: 1,
        totalSteps: 2,
        offer: "S/ 99 + envío gratis",
        material: { id: "mat-v", kind: "video", title: "Video 15 s" },
        mine: false,
        phase: "late",
        dueAt: new Date().toISOString(),
        lateMinutes: 45,
        assignedUserId: "u-rosa",
        assignedUserName: "Rosa Quispe",
        sender: "seller",
      },
    ],
    kpis: { dueNow: 1, scheduled: 0, late: 1, sent: 3, replied: 2 },
    myVersions: [
      { storeProductId: "sp1", productName: "Chompa Andina", position: 1, message: "Hola, mi texto", material: null },
    ],
    ...o,
  });

  it("supervisora: KPIs, aviso de atrasados, filtro por vendedora y volver a la del negocio", async () => {
    m.listRompeVistos.mockResolvedValue(list());
    m.removeMyRvVersion.mockResolvedValue();
    wrap(<RompeVistosView />);
    expect(await screen.findByTestId("rv-kpi-due")).toHaveTextContent("1");
    expect(screen.getByTestId("rv-kpi-sent")).toHaveTextContent("3");
    expect(screen.getByRole("alert")).toHaveTextContent("1 rompe visto lleva más de 30 min sin enviarse: Ana Pérez (Rosa Quispe)");
    const row = screen.getByTestId("rv-row");
    expect(row).toHaveTextContent("Atrasado 45 min");
    expect(row).toHaveTextContent("Rosa Quispe");
    fireEvent.change(screen.getByLabelText("Vendedora"), { target: { value: "u-rosa" } });
    await waitFor(() => expect(m.listRompeVistos).toHaveBeenLastCalledWith({ assignee: "u-rosa" }));
    fireEvent.click(screen.getByRole("button", { name: /Volver a la del negocio/ }));
    await waitFor(() => expect(m.removeMyRvVersion).toHaveBeenCalledWith("sp1", 1));
  });

  it("vendedora: solo sus chats, sin columna ni filtro de vendedora; Enviar abre la ventana", async () => {
    me.isSupervisor = false;
    m.listRompeVistos.mockResolvedValue(list({ myVersions: [] }));
    m.getRvConversation.mockResolvedValue({ candidates: [], chat: chat() });
    wrap(<RompeVistosView />);
    const row = await screen.findByTestId("rv-row");
    expect(screen.getByText(/Solo tus chats/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Vendedora")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(row).not.toHaveTextContent("Rosa Quispe");
    expect(screen.getByText(/Aún no guardas ninguna/)).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: /Enviar/ }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Rompe visto 1 de 2 · Ana Pérez");
  });
});

describe("pestaña «Rompe visto» del producto", () => {
  const product = {
    id: "sp1",
    storeId: "st1",
    productId: "p1",
    inCatalog: true,
    name: "Chompa Andina",
    salePrice: 120,
  } as StoreProduct;
  const gift = { ...product, id: "sp2", productId: "p2", name: "Gorro" } as StoreProduct;
  const config = (o: Partial<RvConfig> = {}): RvConfig => ({
    id: null,
    storeProductId: "sp1",
    productId: "p1",
    active: false,
    sender: "seller",
    canEditMessage: true,
    canEditMedia: true,
    canLowerPrice: false,
    steps: [],
    updatedByName: null,
    ...o,
  });

  it("agrega descuentos, valida precios y guarda", async () => {
    m.getRvConfig.mockResolvedValue(config());
    m.saveRvConfig.mockResolvedValue(config({ active: true }));
    wrap(<RompeVistoConfigDialog product={product} others={[product, gift]} canEdit onClose={jest.fn()} />);
    fireEvent.click(await screen.findByLabelText("Rompe visto activo para este producto"));
    fireEvent.click(screen.getByRole("button", { name: /Agregar descuento \(0\/3\)/ }));
    fireEvent.click(screen.getByRole("button", { name: /Agregar descuento \(1\/3\)/ }));
    const steps = screen.getAllByTestId("rv-step");
    expect(steps).toHaveLength(2);
    fireEvent.change(within(steps[1]).getByLabelText("Precio (S/)"), { target: { value: "130" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Descuento 2: el precio debe ser menor que S/ 108.");
    expect(screen.getByRole("button", { name: "Guardar rompe visto" })).toBeDisabled();
    fireEvent.change(within(steps[1]).getByLabelText("Precio (S/)"), { target: { value: "95" } });
    fireEvent.change(within(steps[1]).getByLabelText("Regalo"), { target: { value: "p2" } });
    expect(steps[1]).not.toHaveTextContent("Sale después de 24 h");
    fireEvent.change(within(steps[1]).getByLabelText("Después de (h)"), { target: { value: "30" } });
    expect(steps[1]).toHaveTextContent("+ de regalo Gorro");
    expect(steps[1]).toHaveTextContent("Sale después de 24 h");
    fireEvent.click(screen.getByRole("button", { name: "Guardar rompe visto" }));
    await waitFor(() => expect(m.saveRvConfig).toHaveBeenCalled());
    const [id, body] = m.saveRvConfig.mock.calls[0];
    expect(id).toBe("sp1");
    expect(body.active).toBe(true);
    expect(body.steps.map((s) => [s.afterHours, s.price, s.giftProductId])).toEqual([
      [12, 108, null],
      [30, 95, "p2"],
    ]);
  });

  it("quien no es administrador solo lo ve", async () => {
    m.getRvConfig.mockResolvedValue(config({ steps: [step()] }));
    wrap(<RompeVistoConfigDialog product={product} others={[]} canEdit={false} onClose={jest.fn()} />);
    expect(await screen.findByText("Solo el administrador lo cambia.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar rompe visto" })).toBeNull();
    expect(screen.getByLabelText("Rompe visto activo para este producto")).toBeDisabled();
  });
});
