/**
 * Crear producto v2: «Crear producto» abre directo el formulario nuevo (sin el selector «Elige cómo cargar»).
 * Excel queda como enlace para todos; «Sincronizar Shopify» solo para un administrador de la empresa
 * (FEAT-24 SEC sec6b: ms-integrations responde 403 al resto al sincronizar). Editar (`?edit=`) sigue en el formulario anterior.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Productos from "../page";

let mockAuthRole = "ADMINISTRADOR";
let mockSearch = "";
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { user: { id: "user-1", role: mockAuthRole }, company: { id: "company-1" } } }),
}));
jest.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(mockSearch) }));
jest.mock("@/components/products/BusinessProductCatalog", () => ({
  __esModule: true,
  default: ({ onCreate }: { onCreate: () => void }) => (
    <button type="button" onClick={onCreate}>
      Crear producto
    </button>
  ),
}));
jest.mock("../create-product-v2/CreateProductV2", () => ({
  __esModule: true,
  default: ({ onExcel, onShopify }: { onExcel: () => void; onShopify?: () => void }) => (
    <div>
      <p>Formulario Crear producto v2</p>
      <button type="button" onClick={onExcel}>
        Importar desde Excel
      </button>
      {onShopify ? (
        <button type="button" onClick={onShopify}>
          Sincronizar Shopify
        </button>
      ) : null}
    </div>
  ),
}));
jest.mock("../create-product/create-product", () => ({ __esModule: true, default: () => <div>Formulario anterior</div> }));
jest.mock("@/components/excel/ExcelImportWizard", () => ({ __esModule: true, default: () => <div>Asistente Excel</div> }));
jest.mock("../shopify-sync-wizard", () => ({ __esModule: true, default: () => <div>Asistente Shopify</div> }));

async function openCreate() {
  render(<Productos />);
  await userEvent.setup().click(await screen.findByRole("button", { name: "Crear producto" }));
  await screen.findByText("Formulario Crear producto v2");
}

beforeEach(() => {
  mockAuthRole = "ADMINISTRADOR";
  mockSearch = "";
});

it("«Crear producto» abre directo el formulario nuevo, sin el selector", async () => {
  await openCreate();

  expect(screen.queryByText("Carga Manual")).not.toBeInTheDocument();
  expect(screen.queryByText("Formulario anterior")).not.toBeInTheDocument();
});

it("un administrador ve el enlace y entra al asistente de Shopify", async () => {
  await openCreate();

  await userEvent.setup().click(screen.getByRole("button", { name: "Sincronizar Shopify" }));

  expect(await screen.findByText("Asistente Shopify")).toBeInTheDocument();
});

it("quien no es administrador no ve Shopify, pero sí Excel", async () => {
  mockAuthRole = "VENTAS";
  await openCreate();

  expect(screen.queryByRole("button", { name: "Sincronizar Shopify" })).not.toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole("button", { name: "Importar desde Excel" }));
  expect(await screen.findByText("Asistente Excel")).toBeInTheDocument();
});

it("editar (?edit=) sigue usando el formulario anterior", async () => {
  mockSearch = "edit=variant-1";
  render(<Productos />);

  expect(await screen.findByText("Formulario anterior")).toBeInTheDocument();
  expect(screen.queryByText("Formulario Crear producto v2")).not.toBeInTheDocument();
});
