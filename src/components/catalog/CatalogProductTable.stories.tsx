import type { ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import CatalogProductTable from "./CatalogProductTable";

type Props = ComponentProps<typeof CatalogProductTable>;
const variants = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `v${i}`, isActive: true, attributeValues: { Talla: `T${i}` } }));

const products = [
  { id: "1", name: "Zapatillas urbanas de cuero con plataforma y suela antideslizante edición verano 2027", companySku: "ZAP0012", sku: "x", status: true, externalSource: "shopify", priceVta: 189.9, variants: variants(12) },
  { id: "2", name: "Polo básico", companySku: "POL0001", sku: "x", status: true, priceVta: 39, type: "simple", variants: variants(1) },
  { id: "3", name: "Casaca acolchada", companySku: "CAS0003", sku: "x", status: true, externalSource: "shopify", priceVta: 249, skuConflict: true, variants: variants(4) },
  { id: "4", name: "Gorra bordada", companySku: "GOR0009", sku: "x", status: false, priceVta: 45, type: "simple", variants: variants(1) },
] as unknown as Props["products"];

const meta: Meta<typeof CatalogProductTable> = {
  title: "Productos/Lista",
  component: CatalogProductTable,
  args: {
    products,
    brandNames: new Map(),
    categoryTree: [],
    availableByProduct: new Map([["1", 34], ["2", 0], ["3", -6], ["4", 2]]),
    leadingHead: <input type="checkbox" aria-label="Seleccionar todos" />,
    leadingCell: (product) => <input type="checkbox" aria-label={`Seleccionar ${product.name}`} />,
  },
  decorators: [(Story) => <div className="p-6"><Story /></div>],
};
export default meta;

export const Escritorio: StoryObj<typeof CatalogProductTable> = {};
