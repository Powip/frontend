import { fireEvent, render, screen } from "@testing-library/react";
import PacksBox from "../PacksBox";
import PacksTab from "../PacksTab";
import { quoteDraftError, quotePayload, type CartLine, type QuoteDraft } from "../chatQuote";
import {
  markPackLines,
  packAvailable,
  packAvailableInStore,
  packCartLine,
  packContents,
  packInfoOf,
  packKpis,
  packPickError,
  packSavings,
  packsForBox,
  packUnitRows,
  packUnits,
  upsertPackLine,
} from "../packsChat";
import type { PackView } from "@/services/packsService";
import type { PackSettings } from "@/types/crmStoreProducts";

const toastSuccess = jest.fn();
jest.mock("sonner", () => ({ toast: { success: (...a: unknown[]) => toastSuccess(...a), error: jest.fn() } }));

let packs: PackView[] = [];
let settings: PackSettings;
const inChatMutate = jest.fn();
const saveMutate = jest.fn();
jest.mock("@/hooks/useCrmStoreProducts", () => ({
  useCorePacks: () => ({ data: packs, isLoading: false, isError: false }),
  usePackSettings: () => ({ data: settings }),
  useSetPackInChat: () => ({ mutate: inChatMutate, isPending: false }),
  useSavePackSettings: () => ({ mutate: saveMutate, isPending: false }),
}));
const sendMutate = jest.fn();
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ setQueryData: jest.fn() }),
  useMutation: () => ({ mutate: sendMutate, isPending: false, variables: undefined }),
}));
jest.mock("@/services/crmService", () => ({
  crmError: (e: unknown) => ({ message: String(e) }),
  sendPackToChat: jest.fn(),
}));
jest.mock("../PackTallasDialog", () => ({
  __esModule: true,
  default: ({ pack }: { pack: PackView }) => <div data-testid="pack-tallas-dialog">{pack.name}</div>,
}));
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

const chompa = (variantId: string, attrs: Record<string, string>) => ({
  variantId,
  sku: null,
  attributeValues: attrs,
  active: true,
  imageUrl: null,
});

function fixedPack(over: Partial<PackView> = {}): PackView {
  return {
    id: "pk1",
    variantId: "pv1",
    name: "Pack Invierno",
    description: null,
    sku: "PK-INV",
    productSku: null,
    powipEan: null,
    barcode: null,
    imageUrl: null,
    price: 139,
    active: true,
    categoryId: null,
    brandId: null,
    packType: "FIXED",
    approvalStatus: "APPROVED",
    components: [
      {
        variantId: "c-m-negro",
        quantity: 2,
        productId: "p-chompa",
        productName: "Chompa Alpaca",
        sku: null,
        attributeValues: { talla: "M", color: "Negro" },
        imageUrl: null,
        active: true,
      },
      {
        variantId: "ch-unica",
        quantity: 1,
        productId: "p-chalina",
        productName: "Chalina",
        sku: null,
        attributeValues: {},
        imageUrl: null,
        active: true,
      },
    ],
    choiceComponents: [],
    componentsTotal: 169,
    available: {
      total: 5,
      byWarehouse: [
        { inventoryId: "inv1", inventoryName: "Lima", storeId: "s1", available: 3 },
        { inventoryId: "inv2", inventoryName: "Arequipa", storeId: "s2", available: 2 },
      ],
      limiting: null,
    },
    ...over,
  };
}

function choosePack(over: Partial<PackView> = {}): PackView {
  return fixedPack({
    id: "pk2",
    variantId: "pv2",
    name: "Dúo Chompas",
    packType: "CHOOSE",
    components: [],
    choiceComponents: [
      {
        slot: 0,
        productId: "p-chompa",
        productName: "Chompa Alpaca",
        quantity: 2,
        variants: [chompa("c-m-negro", { talla: "M", color: "Negro" }), chompa("c-s-beige", { talla: "S", color: "Beige" })],
      },
    ],
    componentsTotal: 180,
    price: 150,
    ...over,
  });
}

const baseSettings: PackSettings = {
  offerOnMulti: true,
  showOnCombo: true,
  mentionOnce: true,
  photoFirst: true,
  changeToRescue: true,
  outOfStock: "hide",
  hiddenPackIds: [],
  updatedByName: null,
  updatedAt: null,
};

const polo: CartLine = {
  productVariantId: "v1",
  productId: "p-polo",
  name: "Polo",
  variant: "M",
  sku: "",
  unitPrice: 50,
  quantity: 1,
  stock: 5,
};
const draft = (cart: CartLine[]): QuoteDraft => ({
  name: "Ana",
  phone: "51999111222",
  storeId: "s1",
  inventoryId: "inv1",
  cart,
  paymentType: "COMPLETO",
  deposit: "",
  client: null,
});

beforeEach(() => {
  packs = [];
  settings = { ...baseSettings };
  jest.clearAllMocks();
});

describe("packsChat", () => {
  it("cuenta prendas, ahorro y stock por almacén", () => {
    const pk = fixedPack();
    expect(packUnits(pk)).toBe(3);
    expect(packSavings(pk)).toBe(30);
    expect(packSavings(fixedPack({ componentsTotal: 120 }))).toBe(0);
    expect(packAvailable(pk, "inv2")).toBe(2);
    expect(packAvailable(pk, "otro")).toBe(0);
    expect(packAvailable(pk, "")).toBe(5);
    expect(packAvailable(fixedPack({ available: null }), "inv1")).toBeNull();
    expect(packAvailableInStore(pk, "s1")).toBe(3);
    expect(packAvailableInStore(pk, "s9")).toBe(5);
  });

  it("caja: solo activos, aprobados y prendidos; primero los que incluyen el producto", () => {
    const list = [
      fixedPack({ id: "a", name: "A pack", components: [] }),
      fixedPack({ id: "b", name: "B pack" }),
      fixedPack({ id: "c", name: "C apagado" }),
      fixedPack({ id: "d", name: "D pendiente", approvalStatus: "PENDING" }),
      fixedPack({ id: "e", name: "E inactivo", active: false }),
    ];
    const box = packsForBox(list, ["C"], new Set(["p-chompa"]));
    expect(box.map((b) => [b.pack.id, b.includes])).toEqual([
      ["b", true],
      ["a", false],
    ]);
  });

  it("filas: una por prenda; la variante fija no pide elección", () => {
    const rows = packUnitRows(fixedPack());
    expect(rows.map((r) => `${r.productName} ${r.index}/${r.of} ${r.fixed?.label}`)).toEqual([
      "Chompa Alpaca 1/2 M / Negro",
      "Chompa Alpaca 2/2 M / Negro",
      "Chalina 1/1 Único",
    ]);
    expect(packPickError(rows, {}, new Map())).toBeNull();
    expect(packPickError(rows, {}, new Map([["c-m-negro", 1]]))).toBe(
      "No hay stock suficiente de Chompa Alpaca M / Negro.",
    );
  });

  it("pack a elegir: pide tallas, suma la elección por variante y arma packChoice", () => {
    const pk = choosePack();
    const rows = packUnitRows(pk);
    expect(packPickError(rows, { "0:0": "c-m-negro" }, new Map())).toBe("Elige la talla y el color de cada prenda.");
    const picks = { "0:0": "c-m-negro", "0:1": "c-m-negro" };
    expect(packPickError(rows, picks, new Map([["c-m-negro", 1]]))).toMatch(/No hay stock suficiente/);
    const info = packInfoOf(pk, rows, picks);
    expect(info.picks).toEqual(["M / Negro", "M / Negro"]);
    expect(info.packChoice).toEqual([{ slot: 0, variantId: "c-m-negro", quantity: 2 }]);
    const mixed = packInfoOf(pk, rows, { "0:0": "c-m-negro", "0:1": "c-s-beige" });
    expect(mixed.packChoice).toHaveLength(2);
  });

  it("carrito: misma elección suma uno; otra elección reemplaza", () => {
    const pk = choosePack();
    const rows = packUnitRows(pk);
    const a = packCartLine(pk, packInfoOf(pk, rows, { "0:0": "c-m-negro", "0:1": "c-m-negro" }), null);
    expect(a.variant).toBe("Pack: M / Negro · M / Negro");
    expect(a.stock).toBe(Number.MAX_SAFE_INTEGER);
    let cart = upsertPackLine([polo], a);
    cart = upsertPackLine(cart, a);
    expect(cart).toHaveLength(2);
    expect(cart[1].quantity).toBe(2);
    const b = packCartLine(pk, packInfoOf(pk, rows, { "0:0": "c-s-beige", "0:1": "c-m-negro" }), 4);
    cart = upsertPackLine(cart, b);
    expect(cart[1].variant).toBe("Pack: S / Beige · M / Negro");
    expect(cart[1].quantity).toBe(2);
  });

  it("marca packs agregados desde el buscador; a elegir queda sin tallas", () => {
    const cart: CartLine[] = [
      polo,
      { ...polo, productVariantId: "PV1", name: "Pack Invierno" },
      { ...polo, productVariantId: "pv2", name: "Dúo Chompas" },
    ];
    const next = markPackLines(cart, [fixedPack(), choosePack()]);
    expect(next[0]).toBe(polo);
    expect(next[1].pack?.packType).toBe("FIXED");
    expect(next[1].variant).toBe("Pack: M / Negro · M / Negro · Único");
    expect(next[2].pack?.missingPicks).toBe(true);
    expect(markPackLines(next, [fixedPack(), choosePack()])).toBe(next);
  });

  it("tabla: contenido y KPIs", () => {
    expect(packContents(fixedPack())).toEqual(["2× Chompa Alpaca (M / Negro)", "1× Chalina"]);
    expect(packContents(choosePack())).toEqual(["2× Chompa Alpaca"]);
    const list = [fixedPack(), choosePack({ available: { total: 0, byWarehouse: [], limiting: null } })];
    expect(packKpis(list, ["pk2"], "s1")).toEqual({ inChat: 1, total: 2, biggest: 3, incomplete: 1 });
  });
});

describe("chatQuote con packs", () => {
  it("no deja cotizar un pack a elegir sin tallas", () => {
    const sinTallas = markPackLines([{ ...polo, productVariantId: "pv2", name: "Dúo Chompas" }], [choosePack()]);
    expect(quoteDraftError(draft(sinTallas))).toBe("Faltan las tallas del Dúo Chompas.");
  });

  it("manda corePack y packChoice a la cotización", () => {
    const pk = choosePack();
    const rows = packUnitRows(pk);
    const line = packCartLine(pk, packInfoOf(pk, rows, { "0:0": "c-m-negro", "0:1": "c-s-beige" }), 3);
    const fixed = packCartLine(fixedPack(), packInfoOf(fixedPack(), packUnitRows(fixedPack()), {}), 3);
    const draftOk = draft([polo, line, fixed]);
    expect(quoteDraftError(draftOk)).toBeNull();
    const [p, c, f] = quotePayload(draftOk).lines;
    expect(p).not.toHaveProperty("corePack");
    expect(c).toMatchObject({
      productVariantId: "pv2",
      corePack: true,
      packChoice: [
        { slot: 0, variantId: "c-m-negro", quantity: 1 },
        { slot: 0, variantId: "c-s-beige", quantity: 1 },
      ],
    });
    expect(f).toMatchObject({ productVariantId: "pv1", corePack: true });
    expect(f).not.toHaveProperty("packChoice");
  });
});

describe("PacksTab", () => {
  const renderTab = (canEdit = true) =>
    render(<PacksTab storeId="s1" storeName="Tienda Lima" canEdit={canEdit} sheets={[]} onMaterial={jest.fn()} />);

  it("lista los packs con precio, ahorro, stock de la tienda y el interruptor del chat", () => {
    packs = [fixedPack(), choosePack({ available: { total: 0, byWarehouse: [], limiting: { productId: "p-chompa", variantId: null, label: "Chompa Alpaca S / Beige" } } })];
    settings = { ...baseSettings, hiddenPackIds: ["pk2"] };
    renderTab();
    const rows = screen.getAllByTestId("pack-row-table");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Pack Invierno");
    expect(rows[0]).toHaveTextContent("2 productos · 3 unidades · PK-INV");
    expect(rows[0]).toHaveTextContent("ahorra");
    expect(rows[1]).toHaveTextContent("falta Chompa Alpaca S / Beige");
    expect(screen.getByText("Packs en el chat").parentElement).toHaveTextContent("1de 2 activos en Core");
    fireEvent.click(screen.getByRole("switch", { name: "Dúo Chompas en el chat" }));
    expect(inChatMutate).toHaveBeenCalledWith({ packId: "pk2", enabled: true }, expect.anything());
  });

  it("guarda las reglas del chat; sin permiso quedan bloqueadas", () => {
    packs = [fixedPack()];
    const { unmount } = renderTab();
    fireEvent.click(screen.getByRole("switch", { name: "Enviar la foto del pack antes del precio" }));
    expect(saveMutate).toHaveBeenCalledWith({ photoFirst: false }, expect.anything());
    fireEvent.change(screen.getByLabelText("Si falta stock de un producto del pack"), { target: { value: "replace" } });
    expect(saveMutate).toHaveBeenCalledWith({ outOfStock: "replace" }, expect.anything());
    unmount();
    renderTab(false);
    expect(screen.getByRole("switch", { name: "Enviar la foto del pack antes del precio" })).toBeDisabled();
    expect(screen.queryByText("Crear pack")).not.toBeInTheDocument();
  });
});

describe("PacksBox", () => {
  const renderBox = (cart: CartLine[] = [polo], setCart = jest.fn()) =>
    render(
      <PacksBox conversationId="c1" storeId="s1" storeName="Tienda Lima" inventoryId="inv1" cart={cart} setCart={setCart} />,
    );

  it("ofrece los packs de la tienda y envía foto y precio", () => {
    packs = [fixedPack(), choosePack({ id: "pk3", variantId: "pv3", name: "Sin stock", available: { total: 0, byWarehouse: [], limiting: null } })];
    renderBox([{ ...polo, productId: "p-chompa" }]);
    const offers = screen.getAllByTestId("pack-offer");
    expect(offers[0]).toHaveTextContent("Pack Invierno");
    expect(offers[0]).toHaveTextContent("Incluye su producto");
    expect(screen.getByTestId("packs-box")).toHaveTextContent("sin stock completo");
    fireEvent.click(screen.getAllByTitle("Enviar foto y precio")[0]);
    expect(sendMutate).toHaveBeenCalled();
  });

  it("Agregar un pack a elegir abre la ventana de tallas", () => {
    packs = [choosePack()];
    renderBox();
    fireEvent.click(screen.getByRole("button", { name: /Agregar/ }));
    expect(screen.getByTestId("pack-tallas-dialog")).toHaveTextContent("Dúo Chompas");
  });
});
