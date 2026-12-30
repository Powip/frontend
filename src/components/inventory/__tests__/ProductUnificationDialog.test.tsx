/**
 * Tests: ProductUnificationDialog — «Unir producto completo».
 * Elegir dos productos, revisar las parejas que arma el servidor, corregir las que faltan, elegir el stock y confirmar.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders } from "axios";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { accessToken: "t", user: { id: "u-1" }, company: { id: "c-1" } } }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("next/image", () => ({ __esModule: true, default: () => null }));
jest.mock("@/services/unification.service", () => ({
  searchUnificationProducts: jest.fn(),
  previewProductUnification: jest.fn(),
  createProductUnification: jest.fn(),
}));

import { toast } from "sonner";
import {
  createProductUnification,
  previewProductUnification,
  searchUnificationProducts,
  type ProductUnificationPreview,
  type UnificationVariantSnapshot,
} from "@/services/unification.service";
import { ProductUnificationDialog } from "../ProductUnificationDialog";

const variant = (id: string, talla: string | null): UnificationVariantSnapshot => ({
  variant_id: id, product_id: "p", product_name: "x", sku: id, company_sku: id.toUpperCase(),
  attribute_values: talla ? { Talla: talla } : {}, is_active: true,
});
const side = (id: string, name: string) => ({ product_id: id, name, image_url: null, external_source: null });
const PREVIEW: ProductUnificationPreview = {
  origin: side("p-shop", "Polo Shopify"),
  target: side("p-madre", "Polo"),
  pairs: [
    { origin: variant("o-s", "S"), target_variant_id: "t-s", blockers: [] },
    { origin: variant("o-u", null), target_variant_id: null, blockers: [] },
    { origin: variant("o-xl", "XL"), target_variant_id: null, blockers: [] },
  ],
  target_variants: [variant("t-s", "S"), variant("t-m", "M")],
};

function renderDialog() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onClose = jest.fn();
  const onUnified = jest.fn();
  render(<QueryClientProvider client={client}><ProductUnificationDialog open onClose={onClose} onUnified={onUnified} /></QueryClientProvider>);
  return { onClose, onUnified };
}

async function pickProducts(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Buscar producto madre (se queda)"), "polo");
  await user.click(await screen.findByRole("button", { name: /^Polo\b(?! Shopify)/ }));
  await user.type(screen.getByLabelText("Buscar producto que se une"), "shop");
  await user.click(await screen.findByRole("button", { name: /^Polo Shopify/ }));
  await user.click(screen.getByRole("button", { name: /Continuar/ }));
}

beforeEach(() => {
  jest.clearAllMocks();
  const row = (product_id: string, name: string) => ({ product_id, name, company_sku: null, image_url: null, external_source: null, variants: 2 });
  jest.mocked(searchUnificationProducts).mockImplementation(async (q) => (q.includes("shop") ? [row("p-shop", "Polo Shopify")] : [row("p-madre", "Polo")]));
  jest.mocked(previewProductUnification).mockResolvedValue(PREVIEW);
  jest.mocked(createProductUnification).mockResolvedValue({ unified: 2, remaining: 1, archived_products: [] });
});

const pairSelect = (sku: string) => screen.findByLabelText(`Pareja de ${sku}`);

describe("ProductUnificationDialog", () => {
  it("propone las parejas, deja completar solo la que no tiene talla y manda lo elegido", async () => {
    const user = userEvent.setup();
    const { onClose, onUnified } = renderDialog();
    await pickProducts(user);
    expect(previewProductUnification).toHaveBeenCalledWith("p-shop", "p-madre");

    expect(await pairSelect("O-S")).toHaveValue("t-s");
    // Una XL no se puede unir con S ni con M: solo «No unir».
    expect(within(await pairSelect("O-XL")).getAllByRole("option")).toHaveLength(1);
    // La que no tiene talla puede ir con la que está libre.
    const libre = await pairSelect("O-U");
    expect(within(libre).getAllByRole("option").map((o) => (o as HTMLOptionElement).value)).toEqual(["", "t-m"]);
    await user.selectOptions(libre, "t-m");
    await user.click(screen.getByRole("radio", { name: /Sumar ambos/ }));

    const apply = screen.getByRole("button", { name: "Unir 2 variantes" });
    expect(apply).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: /Confirmo que son el mismo producto/ }));
    expect(screen.getByText(/1 variante se queda en «Polo Shopify»/)).toBeInTheDocument();
    expect(screen.getByText("Esta unión no se puede deshacer.")).toBeInTheDocument();
    await user.click(apply);

    await waitFor(() => expect(createProductUnification).toHaveBeenCalledWith({
      originProductId: "p-shop", targetProductId: "p-madre", stockMode: "sum", allowMissingAttributes: true,
      pairs: [{ originVariantId: "o-s", targetVariantId: "t-s" }, { originVariantId: "o-u", targetVariantId: "t-m" }],
    }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onUnified).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("2 variantes de «Polo Shopify» se unieron a «Polo».");
  });

  it("una pareja con conteo abierto muestra el motivo y no deja unir hasta sacarla", async () => {
    jest.mocked(previewProductUnification).mockResolvedValue({
      ...PREVIEW,
      pairs: [
        { ...PREVIEW.pairs[0], blockers: ["está en el conteo CNT-1: ciérralo o anúlalo"] },
        { origin: variant("o-m", "M"), target_variant_id: "t-m", blockers: [] },
      ],
    });
    const user = userEvent.setup();
    renderDialog();
    await pickProducts(user);
    expect(await screen.findByText(/está en el conteo CNT-1: ciérralo o anúlalo/)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /stock de la madre/ }));
    expect(screen.getByRole("button", { name: "Unir 2 variantes" })).toBeDisabled();
    await user.selectOptions(await pairSelect("O-S"), "");
    await user.click(screen.getByRole("button", { name: "Unir 1 variante" }));
    await waitFor(() => expect(createProductUnification).toHaveBeenCalledWith({
      originProductId: "p-shop", targetProductId: "p-madre", stockMode: "winner", pairs: [{ originVariantId: "o-m", targetVariantId: "t-m" }],
    }));
  });

  it("si el servidor lo rechaza muestra su mensaje y no cierra", async () => {
    jest.mocked(createProductUnification).mockRejectedValue(new AxiosError("409", "ERR", undefined, undefined, {
      status: 409, statusText: "Error", headers: {}, config: { headers: new AxiosHeaders() }, data: { message: "No se unió nada. Motivo." },
    }));
    const user = userEvent.setup();
    const { onClose } = renderDialog();
    await pickProducts(user);
    await pairSelect("O-S");
    await user.click(screen.getByRole("radio", { name: /stock de la madre/ }));
    await user.click(screen.getByRole("button", { name: "Unir 1 variante" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No se unió nada. Motivo.");
    expect(onClose).not.toHaveBeenCalled();
  });
});
