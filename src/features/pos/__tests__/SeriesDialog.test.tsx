import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { LineaCarrito } from "../posCalc";
import { SeriesDialog } from "../vender/SeriesDialog";

const getSaleUnits = jest.fn();
jest.mock("@/services/inventoryTrackingService", () => ({
  getSaleUnits: (...a: unknown[]) => getSaleUnits(...a),
  trackingError: (_e: unknown, f: string) => f,
}));
jest.mock("../PosUi", () => ({ inputCls: "" }));

const linea: LineaCarrito = {
  id: "v1",
  variantId: "v1",
  sku: "IPH15",
  nombre: "iPhone 15",
  precio: 3000,
  qty: 2,
  tipo: "NORMAL",
  trackingMode: "IMEI",
};
const respuesta = (data: { id: string; code: string; status: string }[]) => ({
  variantId: "v1",
  inventoryId: "inv1",
  inventoryItemId: "i1",
  trackingMode: "IMEI",
  data,
  meta: { total: data.length, totalPages: 1, page: 1, limit: 20 },
});

const abrir = (props: Partial<Parameters<typeof SeriesDialog>[0]> = {}) => {
  const onGuardar = jest.fn();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <SeriesDialog
        linea={linea}
        inventoryId="inv1"
        usadas={new Set()}
        onGuardar={onGuardar}
        onClose={jest.fn()}
        {...props}
      />
    </QueryClientProvider>,
  );
  return onGuardar;
};

describe("POS · ventana para elegir IMEI o serie", () => {
  beforeEach(() => getSaleUnits.mockReset());

  it("lista solo las disponibles del almacén y no las usadas en otra línea", async () => {
    getSaleUnits.mockResolvedValue(
      respuesta([
        { id: "u1", code: "111", status: "AVAILABLE" },
        { id: "u2", code: "222", status: "SOLD" },
        { id: "u3", code: "333", status: "AVAILABLE" },
      ]),
    );
    abrir({ usadas: new Set(["u3"]) });
    expect(await screen.findByText("111")).toBeInTheDocument();
    expect(screen.queryByText("222")).not.toBeInTheDocument();
    expect(screen.queryByText("333")).not.toBeInTheDocument();
    expect(getSaleUnits).toHaveBeenCalledWith(
      expect.objectContaining({ variantId: "v1", inventoryId: "inv1", page: 1 }),
      expect.anything(),
    );
  });

  it("elige, quita y guarda una por unidad", async () => {
    getSaleUnits.mockResolvedValue(
      respuesta([
        { id: "u1", code: "111", status: "AVAILABLE" },
        { id: "u2", code: "222", status: "AVAILABLE" },
        { id: "u3", code: "333", status: "AVAILABLE" },
      ]),
    );
    const onGuardar = abrir();
    fireEvent.click(await screen.findByText("111"));
    fireEvent.click(screen.getByText("222"));
    expect(screen.getByTestId("pos-series-cuenta")).toHaveTextContent("2 de 2");
    // Completo: la tercera no se puede elegir.
    expect(screen.getByText("333").closest("button")).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Quitar IMEI 111"));
    expect(screen.getByTestId("pos-series-cuenta")).toHaveTextContent("1 de 2");
    fireEvent.click(screen.getByText("Listo (1 de 2)"));
    expect(onGuardar).toHaveBeenCalledWith([{ id: "u2", code: "222" }]);
  });

  it("sin series en el almacén lo dice claro", async () => {
    getSaleUnits.mockResolvedValue(respuesta([]));
    abrir();
    expect(
      await screen.findByText(/No hay IMEI disponibles de este producto en el almacén/),
    ).toBeInTheDocument();
  });

  it("escanear el código exacto y Enter lo elige", async () => {
    getSaleUnits.mockResolvedValue(respuesta([{ id: "u1", code: "ABC1", status: "AVAILABLE" }]));
    abrir();
    await screen.findByText("ABC1");
    const buscar = screen.getByLabelText("Buscar IMEI");
    fireEvent.change(buscar, { target: { value: "abc1" } });
    await waitFor(() =>
      expect(getSaleUnits).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: "abc1" }),
        expect.anything(),
      ),
    );
    await screen.findByText("ABC1");
    fireEvent.keyDown(buscar, { key: "Enter" });
    expect(screen.getByTestId("pos-series-cuenta")).toHaveTextContent("1 de 2");
    expect(buscar).toHaveValue("");
  });
});
