import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import CorePromosBox from "../CorePromosBox";
import CorePromosTab from "../CorePromosTab";
import {
  applyPromo,
  campaignPrice,
  channelLabel,
  dropBrokenPromos,
  priceByRule,
  promoChatState,
  promoMatches,
  promoUnitPrice,
} from "../corePromos";
import type { CartLine } from "../chatQuote";
import type { CorePromo, PromoPriceRule, StoreProduct } from "@/types/crmStoreProducts";

const toastSuccess = jest.fn();
jest.mock("sonner", () => ({ toast: { success: (...a: unknown[]) => toastSuccess(...a), error: jest.fn() } }));

let promos: CorePromo[] = [];
let priceRule: PromoPriceRule = "menor";
let products: StoreProduct[] = [];
jest.mock("@/hooks/useCrmStoreProducts", () => ({
  storeProductKeys: { promos: (s: string) => ["crm", "store-products", "promos", s] },
  useStorePromos: () => ({ data: { promos, priceRule }, isLoading: false, isError: false }),
  useStoreProducts: () => ({ data: products }),
}));
const saveMutate = jest.fn();
jest.mock("@/hooks/useCrmOrderPanel", () => ({
  useStorePolicy: () => ({ data: { storeId: "s1", saved: true, discountCap: 10, promoPriceRule: "menor" } }),
  useSavePolicy: () => ({ mutate: saveMutate, isPending: false }),
}));
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

function promo(over: Partial<CorePromo> = {}): CorePromo {
  return {
    id: "pr1",
    name: "Lleva 2 Polo",
    type: "VOLUME",
    typeLabel: "Volumen",
    rule: "2 por S/ 89.00",
    detail: "S/ 44.50 c/u",
    combinable: false,
    channels: ["POWIP_CRM", "WHATSAPP"],
    inCrm: true,
    startsAt: "2026-12-01T00:00:00.000Z",
    endsAt: "2099-12-31T00:00:00.000Z",
    productIds: ["p1"],
    variantIds: ["v1", "v2"],
    allProducts: false,
    minQty: 2,
    packPrice: 89,
    unitPrice: 44.5,
    discountType: null,
    discountValue: null,
    productDiscounts: [],
    ...over,
  };
}
const line = (over: Partial<CartLine> = {}): CartLine => ({
  productVariantId: "v1",
  productId: "p1",
  name: "Polo",
  variant: "M",
  sku: "POL-M",
  unitPrice: 49.9,
  quantity: 1,
  stock: 9,
  ...over,
});
const sp = (pautaPrice: number | null): StoreProduct => ({
  id: "r1",
  storeId: "s1",
  productId: "p1",
  inCatalog: true,
  name: "Polo",
  imageUrl: null,
  storePrice: 49.9,
  stock: 9,
  variants: 2,
  lastUnits: false,
  active: true,
  pautaPrice,
  salePrice: pautaPrice ?? 49.9,
  upsell: null,
  upsells: [],
  fallback: null,
  updatedByName: null,
  updatedAt: "2026-12-16T10:00:00.000Z",
});

beforeEach(() => {
  promos = [];
  priceRule = "menor";
  products = [];
  toastSuccess.mockClear();
  saveMutate.mockClear();
});

describe("reglas de promos de Core", () => {
  it("priceByRule: menor, promo y pauta; sin pauta manda la promo", () => {
    expect(priceByRule("menor", 40, 44.5)).toEqual({ price: 40, used: "pauta" });
    expect(priceByRule("menor", 50, 44.5)).toEqual({ price: 44.5, used: "promo" });
    expect(priceByRule("promo", 40, 44.5)).toEqual({ price: 44.5, used: "promo" });
    expect(priceByRule("pauta", 50, 44.5)).toEqual({ price: 50, used: "pauta" });
    expect(priceByRule("pauta", null, 44.5)).toEqual({ price: 44.5, used: "promo" });
  });

  it("campaignPrice y el estado «En el chat»", () => {
    expect(campaignPrice(100, "PERCENT", 15)).toBe(85);
    expect(campaignPrice(100, "AMOUNT", 30)).toBe(70);
    expect(campaignPrice(100, "FINAL", 59)).toBe(59);
    expect(campaignPrice(100, "PERCENT", 100)).toBeNull();
    expect(promoChatState(promo())).toBe("applies");
    expect(promoChatState(promo({ inCrm: false }))).toBe("no-channel");
    expect(promoChatState(promo({ endsAt: "2020-01-01T00:00:00.000Z" }))).toBe("ended");
    expect(channelLabel("POWIP_CRM")).toBe("POWIP CRM");
  });

  it("promoMatches suma las variantes y pide la cantidad mínima; ignora las sin canal y los regalos", () => {
    const cart = [line(), line({ productVariantId: "v2", variant: "L" }), line({ productVariantId: "x", productId: "p9" })];
    const list = [promo(), promo({ id: "wa", inCrm: false }), promo({ id: "g", type: "GIFT" })];
    const [m] = promoMatches(list, cart);
    expect(promoMatches(list, cart)).toHaveLength(1);
    expect(m.lines).toEqual([0, 1]);
    expect(m.qty).toBe(2);
    expect(m.ready).toBe(true);
    expect(promoMatches(list, [line()])[0].ready).toBe(false);
  });

  it("applyPromo marca las líneas con el precio que manda la regla", () => {
    const cart = [line({ quantity: 2 })];
    const [m] = promoMatches([promo()], cart);
    const sinPauta = applyPromo(m, cart, [sp(null)], "menor");
    expect(sinPauta.cart[0]).toMatchObject({ unitPrice: 44.5, listPrice: 49.9, promoId: "pr1" });
    expect(sinPauta.used).toBe("promo");
    const pautaMenor = applyPromo(m, cart, [sp(39.9)], "menor");
    expect(pautaMenor.cart[0].unitPrice).toBe(39.9);
    expect(pautaMenor.used).toBe("pauta");
    expect(applyPromo(m, cart, [sp(39.9)], "promo").cart[0].unitPrice).toBe(44.5);
  });

  it("promoUnitPrice de campaña usa el descuento propio del producto si lo tiene", () => {
    const camp = promo({
      type: "CAMPAIGN",
      discountType: "PERCENT",
      discountValue: 10,
      productDiscounts: [{ productId: "p1", discountType: "AMOUNT", discountValue: 9.9 }],
    });
    expect(promoUnitPrice(camp, line())).toBe(40);
    expect(promoUnitPrice(camp, line({ productId: "p2" }))).toBe(44.91);
  });

  it("dropBrokenPromos devuelve el precio si la cantidad baja del mínimo", () => {
    const applied = [line({ quantity: 1, unitPrice: 44.5, listPrice: 49.9, promoId: "pr1" })];
    expect(dropBrokenPromos([promo()], applied)[0]).toEqual(line({ quantity: 1 }));
    const ok = [line({ quantity: 2, unitPrice: 44.5, listPrice: 49.9, promoId: "pr1" })];
    expect(dropBrokenPromos([promo()], ok)).toBe(ok);
  });
});

function Harness({ initial }: { initial: CartLine[] }) {
  const [cart, setCart] = useState(initial);
  return (
    <>
      <CorePromosBox storeId="s1" cart={cart} setCart={setCart} />
      <p data-testid="prices">{cart.map((l) => `${l.unitPrice}${l.promoId ? "*" : ""}`).join(",")}</p>
    </>
  );
}

describe("CorePromosBox", () => {
  it("no se muestra sin promos que toquen al carrito", () => {
    promos = [promo({ productIds: ["p9"], variantIds: [] })];
    render(<Harness initial={[line()]} />);
    expect(screen.queryByTestId("core-promos-box")).toBeNull();
  });

  it("pide la cantidad mínima y al aplicar cambia el precio y muestra «Aplicada»", () => {
    promos = [promo()];
    products = [sp(null)];
    const { unmount } = render(<Harness initial={[line()]} />);
    expect(screen.getByText("Desde 2 u.")).toBeTruthy();
    expect(screen.getByText(/no se combina/)).toBeTruthy();
    expect(screen.getByText("Regla: se usa el menor precio para el cliente")).toBeTruthy();
    unmount();

    render(<Harness initial={[line({ quantity: 2 })]} />);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar Lleva 2 Polo" }));
    expect(screen.getByTestId("prices").textContent).toBe("44.5*");
    expect(screen.getByText("Aplicada")).toBeTruthy();
    expect(toastSuccess).toHaveBeenCalledWith("Promo aplicada: S/44.50 c/u");
  });

  it("con pauta menor se mantiene la pauta", () => {
    promos = [promo()];
    products = [sp(39.9)];
    render(<Harness initial={[line({ quantity: 2 })]} />);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar Lleva 2 Polo" }));
    expect(screen.getByTestId("prices").textContent).toBe("39.9*");
    expect(toastSuccess).toHaveBeenCalledWith("Se mantiene el precio de pauta (es menor)");
  });
});

describe("CorePromosTab", () => {
  it("lista las promos con canales, «En el chat» y el enlace a Core", () => {
    promos = [promo(), promo({ id: "wa", name: "Solo WhatsApp", channels: ["WHATSAPP"], inCrm: false })];
    render(<CorePromosTab storeId="s1" storeName="Tienda" canEdit />);
    expect(screen.getAllByTestId("core-promo-row")).toHaveLength(2);
    expect(screen.getByText("Se aplica")).toBeTruthy();
    expect(screen.getByText("Sin canal POWIP CRM")).toBeTruthy();
    expect(screen.getByText("POWIP CRM").className).toContain("text-primary");
    expect(screen.getByRole("link", { name: "Abrir en Core" }).getAttribute("href")).toBe("/packs-promos");
  });

  it("la supervisora cambia la regla de precio; sin permiso es solo lectura", () => {
    const { unmount } = render(<CorePromosTab storeId="s1" storeName="Tienda" canEdit />);
    fireEvent.change(screen.getByLabelText("Si hay precio de pauta y una promoción de Core a la vez"), {
      target: { value: "pauta" },
    });
    expect(saveMutate.mock.calls[0][0]).toMatchObject({ storeId: "s1", promoPriceRule: "pauta", discountCap: 10 });
    expect(saveMutate.mock.calls[0][0]).not.toHaveProperty("saved");
    unmount();
    render(<CorePromosTab storeId="s1" storeName="Tienda" canEdit={false} />);
    expect(
      (screen.getByLabelText("Si hay precio de pauta y una promoción de Core a la vez") as HTMLSelectElement).disabled,
    ).toBe(true);
    expect(screen.getByText("Sin promociones para Tienda")).toBeTruthy();
  });
});
