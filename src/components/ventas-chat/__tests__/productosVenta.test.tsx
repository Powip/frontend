import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import ProductosVentaView from "@/components/ventas-chat/ProductosVentaView";
import {
  PRODUCTS_EMPTY,
  draftOf,
  groupCatalog,
  patchFromDraft,
  productKpis,
} from "@/components/ventas-chat/productosVenta";
import type { StoreProduct } from "@/types/crmStoreProducts";
import type { Material, Sheet } from "@/types/crmContent";
import { materialSummary, sheetForProduct } from "@/components/ventas-chat/productMaterial";

jest.mock("sonner", () => ({ toast: { info: jest.fn(), error: jest.fn(), success: jest.fn() } }));

const me = { stores: [{ id: "s1", name: "KUNCA" }, { id: "s2", name: "LIVII" }], isSupervisor: true };
jest.mock("@/hooks/useCrmMe", () => ({ useCrmMe: () => me }));

const mutate = jest.fn();
let listState: { data?: StoreProduct[]; isLoading?: boolean; isError?: boolean; error?: unknown } = {};
const listCalls: Array<string | null> = [];
jest.mock("@/hooks/useCrmStoreProducts", () => ({
  useStoreProducts: (storeId: string | null) => {
    listCalls.push(storeId);
    return listState;
  },
  useUpdateStoreProduct: () => ({ mutate, isPending: false }),
  useRemoveStoreProduct: () => ({ mutate: jest.fn(), isPending: false }),
  useAddStoreProducts: () => ({ mutate: jest.fn(), isPending: false }),
  useStoreCatalog: () => ({ data: { source: "core", items: [] }, isLoading: false, isError: false }),
}));

jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { user: { id: "u1" } } }) }));
// CRM v19: hooks de la ficha (anuncios, completitud, objeciones…) sin red en estas pruebas.
const mockSalePerms: { data?: unknown } = {};
const mockHook = () => ({ data: undefined, isLoading: false, isError: false, mutate: jest.fn(), isPending: false });
jest.mock("@/hooks/useCrmSaleProduct", () => ({
  useAdsByProduct: () => mockHook(),
  useCompleteness: () => mockHook(),
  useCopyProductObjections: () => mockHook(),
  useProductManual: () => mockHook(),
  useProductObjections: () => mockHook(),
  useProductSequence: () => mockHook(),
  useProductTriggers: () => mockHook(),
  useSaveProductManual: () => mockHook(),
  useSaveProductObjections: () => mockHook(),
  useSaveProductSequence: () => mockHook(),
  useSaveProductTriggers: () => mockHook(),
  useSalePermissions: () => ({ ...mockHook(), data: mockSalePerms.data }),
}));
jest.mock("@/hooks/useCrmEngagement", () => ({
  useBroadcasts: () => mockHook(),
  useAudienceCount: () => mockHook(),
}));
jest.mock("next/link", () => ({ __esModule: true, default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
const noop = () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false });
let mockSheets: Sheet[] = [];
let mockLastUnits = 3;
jest.mock("@/hooks/useCrmContent", () => ({
  useScript: () => ({ data: { closingRules: { lastUnits: mockLastUnits } } }),
  useSheets: () => ({ data: mockSheets }),
  useMaterialActions: () => ({ create: noop(), update: noop(), remove: noop(), upload: noop() }),
}));

function mat(id: string, kind: Material["kind"], over: Partial<Material> = {}): Material {
  return { id, sheetId: "sh1", kind, title: `M ${id}`, url: `https://x/${id}`, position: 0, ...over };
}
function sheet(over: Partial<Sheet> = {}): Sheet {
  return {
    id: "sh1", name: "Corrector", price: null, coreProductId: "P1", forWhom: "", highlights: "", alternatives: "",
    complements: "", storeId: null, active: true, materials: [], updatedAt: "2026-12-16T10:00:00.000Z", ...over,
  };
}

function product(over: Partial<StoreProduct> = {}): StoreProduct {
  return {
    id: "r1",
    storeId: "s1",
    productId: "p1",
    inCatalog: true,
    name: "Corrector de postura",
    imageUrl: null,
    storePrice: 89,
    stock: 12,
    variants: 3,
    lastUnits: false,
    active: true,
    pautaPrice: 59,
    salePrice: 59,
    upsell: { productId: "p2", name: "Faja", price: 25 },
    upsells: [{ productId: "p2", name: "Faja", price: 25 }],
    fallback: null,
    updatedByName: "Joel",
    updatedAt: "2026-12-16T10:00:00.000Z",
    ...over,
  };
}

describe("productosVenta (reglas)", () => {
  it("agrupa variantes por producto: precio desde, stock sumado y null si falta uno", () => {
    const rows = groupCatalog([
      { productVariantId: "v1", productId: "p1", name: "Polo", variant: "S", sku: null, unitPrice: 50, stockAvailable: 2, imageUrl: null },
      { productVariantId: "v2", productId: "p1", name: "Polo", variant: "M", sku: null, unitPrice: 45, stockAvailable: 3, imageUrl: "u" },
      { productVariantId: "v3", productId: "p2", name: "Faja", variant: "", sku: null, unitPrice: 30, stockAvailable: null, imageUrl: null },
    ]);
    expect(rows).toEqual([
      { productId: "p1", name: "Polo", imageUrl: "u", variants: 2, from: 45, stock: 5 },
      { productId: "p2", name: "Faja", imageUrl: null, variants: 1, from: 30, stock: null },
    ]);
  });

  it("cuenta activos, últimas unidades y precio de pauta distinto", () => {
    expect(
      productKpis([
        product(),
        product({ id: "r2", active: false, lastUnits: true, pautaPrice: null }),
        product({ id: "r3", inCatalog: false, pautaPrice: 89 }),
      ]),
    ).toEqual({ active: 1, total: 3, lastUnits: 1, pautaDiff: 1 });
  });

  it("arma el cambio del diálogo y valida precios y productos repetidos", () => {
    const d = draftOf(product());
    expect(d).toEqual({
      pautaPrice: "59",
      upsells: [{ productId: "p2", name: "Faja", price: "25" }],
      fallbackProductId: "",
    });
    expect(patchFromDraft({ ...d, pautaPrice: "49,90" })).toEqual({
      pautaPrice: 49.9,
      upsells: [{ productId: "p2", price: 25 }],
      fallbackProductId: null,
    });
    expect(patchFromDraft({ ...d, pautaPrice: "" })).toMatchObject({ pautaPrice: null });
    expect(patchFromDraft({ ...d, upsells: [] })).toMatchObject({ upsells: [] });
    expect(patchFromDraft({ ...d, upsells: [{ productId: "p2", name: "Faja", price: "" }] })).toMatchObject({
      upsells: [{ productId: "p2", price: null }],
    });
    expect(patchFromDraft({ ...d, pautaPrice: "0" })).toBe("El precio de pauta debe ser mayor que 0.");
    expect(patchFromDraft({ ...d, upsells: [{ productId: "p2", name: "Faja", price: "-1" }] })).toBe(
      "El precio de Faja debe ser mayor que 0.",
    );
    expect(patchFromDraft({ ...d, upsells: [...d.upsells, ...d.upsells] })).toBe("Un producto está dos veces en «Ofrece además».");
    const six = Array.from({ length: 6 }, (_, i) => ({ productId: `x${i}`, name: null, price: "" }));
    expect(patchFromDraft({ ...d, upsells: six })).toBe("Máximo 5 productos para ofrecer además.");
    expect(patchFromDraft({ ...d, fallbackProductId: "p2" })).toBe(
      "El upsell y el reemplazo deben ser productos distintos.",
    );
  });
});

describe("ProductosVentaView", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listCalls.length = 0;
    me.isSupervisor = true;
    mockSheets = [];
    listState = { data: [product(), product({ id: "r2", productId: "p2", name: "Faja", pautaPrice: null, salePrice: 25, storePrice: 25, stock: 2, lastUnits: true, active: false, upsell: null, upsells: [] })] };
  });

  it("pinta tabla, precio tachado, últimas unidades y KPIs de la primera tienda", () => {
    render(<ProductosVentaView />);
    expect(listCalls).toContain("s1");
    const rows = screen.getAllByTestId("store-product-row");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByTestId("store-price-struck")).toHaveTextContent("S/ 89.00");
    expect(rows[0]).toHaveTextContent("S/ 59.00");
    expect(rows[0]).toHaveTextContent("Faja a S/ 25.00");
    expect(within(rows[1]).queryByTestId("store-price-struck")).toBeNull();
    expect(rows[1]).toHaveTextContent("últimas");
    expect(screen.getByText("de 2 elegidos · KUNCA")).toBeInTheDocument();
    // CRM v19 (estructura del mockup): nota de dónde se carga el material y KPI de anuncios.
    expect(screen.getByTestId("material-note")).toHaveTextContent("Editar › Material");
    expect(screen.getByText("Con anuncio en Publicidad")).toBeInTheDocument();
    const tabs = within(screen.getByRole("group", { name: "Vista" }))
      .getAllByRole("button")
      .map((t) => t.textContent ?? "");
    expect(tabs[0]).toMatch(/^Productos/);
  });

  it("stock 0 dice agotado, no últimas", () => {
    listState = { data: [product({ stock: 0, lastUnits: true })] };
    render(<ProductosVentaView />);
    const row = screen.getByTestId("store-product-row");
    expect(row).toHaveTextContent("agotado");
    expect(row).not.toHaveTextContent("últimas");
  });

  it("CRM v19 U.4: sin almacén asignado no dice agotado; el umbral sale de Reglas de cierre", () => {
    mockLastUnits = 5;
    listState = { data: [product({ stock: null, lastUnits: false, noWarehouse: true })] };
    render(<ProductosVentaView />);
    const row = screen.getByTestId("store-product-row");
    expect(row).toHaveTextContent("Sin almacén asignado");
    expect(row).not.toHaveTextContent("agotado");
    expect(screen.getByText("5 o menos en stock")).toBeInTheDocument();
    mockLastUnits = 3;
  });

  it("el switch activa o apaga el producto en el chat", () => {
    render(<ProductosVentaView />);
    fireEvent.click(screen.getByRole("switch", { name: "Faja activo en el chat" }));
    expect(mutate).toHaveBeenCalledWith({ id: "r2", patch: { active: true } }, expect.any(Object));
  });

  it("cambia de tienda", () => {
    render(<ProductosVentaView />);
    fireEvent.click(screen.getByRole("button", { name: /LIVII/ }));
    expect(listCalls).toContain("s2");
  });

  it("lista vacía: explica que se ofrece todo el catálogo", () => {
    listState = { data: [] };
    render(<ProductosVentaView />);
    expect(screen.getByText(PRODUCTS_EMPTY)).toBeInTheDocument();
    expect(screen.getByText(/ofrecen todo el catálogo/)).toBeInTheDocument();
  });

  it("la vendedora solo lee: sin Agregar, sin Editar y switch apagado", () => {
    me.isSupervisor = false;
    render(<ProductosVentaView />);
    expect(screen.queryByRole("button", { name: /Agregar productos/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Editar/ })).toBeNull();
    expect(screen.getByRole("switch", { name: "Faja activo en el chat" })).toBeDisabled();
    expect(screen.getByText("Solo lectura")).toBeInTheDocument();
  });

  it("Editar abre la pestaña Venta con el precio de pauta", () => {
    render(<ProductosVentaView />);
    fireEvent.click(within(screen.getAllByTestId("store-product-row")[0]).getByRole("button", { name: /Editar/ }));
    expect(screen.getByLabelText("Precio de pauta (S/)")).toHaveValue(59);
    fireEvent.change(screen.getByLabelText("Precio de pauta (S/)"), { target: { value: "55" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar producto" }));
    expect(mutate).toHaveBeenCalledWith(
      { id: "r1", patch: { pautaPrice: 55, upsells: [{ productId: "p2", price: 25 }], fallbackProductId: null } },
      expect.any(Object),
    );
  });

  it("Revisión F4: sin «Editar productos en venta» Objeciones se ve pero no deja llenar; Venta sigue igual", () => {
    mockSalePerms.data = { role: "supervisor", permissions: [], matrix: { supervisor: { "crm.product.edit": false }, agent: {} } };
    try {
      render(<ProductosVentaView />);
      fireEvent.click(within(screen.getAllByTestId("store-product-row")[0]).getByRole("button", { name: /Editar/ }));
      expect(screen.queryByTestId("ficha-readonly")).not.toBeInTheDocument();
      expect(screen.getByLabelText("Precio de pauta (S/)")).not.toBeDisabled();
      fireEvent.click(screen.getByRole("tab", { name: "Objeciones" }));
      expect(screen.getByTestId("ficha-readonly")).toHaveTextContent("pídeselo a la administradora");
      expect(screen.getByTestId("ficha-fieldset")).toBeDisabled();
    } finally {
      mockSalePerms.data = undefined;
    }
  });

  it("Ofrece además: agrega varios con su precio llevándolo junto y quita", () => {
    listState = {
      data: [
        product({ upsell: null, upsells: [] }),
        product({ id: "r2", productId: "p2", name: "Faja", storePrice: 25, upsell: null, upsells: [] }),
        product({ id: "r3", productId: "p3", name: "Medias", storePrice: 15, upsell: null, upsells: [] }),
      ],
    };
    render(<ProductosVentaView />);
    fireEvent.click(within(screen.getAllByTestId("store-product-row")[0]).getByRole("button", { name: /Editar/ }));
    // CRM v19 (cap. 15): el upsell vive en su propia pestaña de la ficha.
    fireEvent.click(screen.getByRole("tab", { name: "Upsell" }));
    expect(screen.getByText("Sin upsell todavía.")).toBeInTheDocument();
    const pick = screen.getByLabelText("Agregar producto para ofrecer");
    fireEvent.change(pick, { target: { value: "p2" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
    fireEvent.change(screen.getByLabelText("Agregar producto para ofrecer"), { target: { value: "p3" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
    expect(screen.getAllByTestId("sp-upsell-row")).toHaveLength(2);
    expect(screen.getByText("Precio normal S/ 15.00")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Precio de Faja llevándolo junto"), { target: { value: "19" } });
    fireEvent.click(screen.getByRole("button", { name: "Quitar Medias" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar producto" }));
    expect(mutate).toHaveBeenCalledWith(
      { id: "r1", patch: { pautaPrice: 59, upsells: [{ productId: "p2", price: 19 }], fallbackProductId: null } },
      expect.any(Object),
    );
  });
});

describe("Material de venta por producto (capítulo 16)", () => {
  beforeEach(() => {
    me.isSupervisor = true;
    listState = { data: [product(), product({ id: "r2", productId: "p2", name: "Faja", upsells: [] })] };
  });

  it("elige la ficha de la tienda y, si no hay, la de todas las tiendas", () => {
    const all = sheet({ id: "a" });
    const own = sheet({ id: "b", storeId: "s1" });
    expect(sheetForProduct([all, own], "p1", "s1")?.id).toBe("b");
    expect(sheetForProduct([all, own], "p1", "s2")?.id).toBe("a");
    expect(sheetForProduct([own], "p1", "s2")).toBeNull();
    expect(sheetForProduct([all], "p9", "s1")).toBeNull();
  });

  it("resume el material por tipo sin contar métodos de pago", () => {
    expect(
      materialSummary([mat("1", "photo"), mat("2", "photo"), mat("3", "video"), mat("4", "photo", { payment: true })]),
    ).toBe("2 fotos · 1 video");
    expect(materialSummary([mat("5", "testimony" as Material["kind"]), mat("6", "testimony" as Material["kind"]), mat("7", "sizes" as Material["kind"])])).toBe(
      "2 testimonios · 1 tabla de medidas",
    );
    expect(materialSummary([])).toBe("");
  });

  it("cada fila muestra cuánto material tiene y lo abre sin salir de la lista", () => {
    mockSheets = [sheet({ materials: [mat("1", "photo"), mat("2", "video"), mat("3", "pdf", { payment: true })] })];
    render(<ProductosVentaView />);
    const links = screen.getAllByTestId("product-material-link");
    expect(links[0]).toHaveTextContent("Material de venta (2)");
    expect(links[1]).toHaveTextContent("Material de venta (0)");
    fireEvent.click(links[0]);
    const dlg = screen.getByTestId("product-material-dialog");
    expect(within(dlg).getByTestId("product-material-summary")).toHaveTextContent("1 foto · 1 video");
    expect(within(dlg).getByText("M 1")).toBeInTheDocument();
    expect(within(dlg).queryByText("M 3")).not.toBeInTheDocument();
    expect(within(dlg).getByRole("link", { name: /Abrir en Guion y material/ })).toHaveAttribute(
      "href",
      "/comercial/ventas-chat/guion",
    );
  });

  it("sin ficha explica dónde crearla", () => {
    render(<ProductosVentaView />);
    fireEvent.click(screen.getAllByTestId("product-material-link")[1]);
    expect(screen.getByTestId("product-material-no-sheet")).toHaveTextContent("aún no tiene ficha de venta");
  });
});
