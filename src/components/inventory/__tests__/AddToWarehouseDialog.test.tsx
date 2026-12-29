import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), info: jest.fn(), warning: jest.fn() } }));
jest.mock("@/services/warehouseOpsService", () => ({ addToWarehouse: jest.fn() }));

import { toast } from "sonner";
import { addToWarehouse } from "@/services/warehouseOpsService";
import { AddToWarehouseDialog } from "../AddToWarehouseDialog";

const add = jest.mocked(addToWarehouse);
const A = { id: "inv-1", name: "Central" };
const B = { id: "inv-2", name: "Norte" };
const variants = [{ id: "v-1", label: "10K" }, { id: "v-2", label: "20K" }];

function open(warehouses = [A, B], list = variants) {
  const onClose = jest.fn();
  const onAdded = jest.fn();
  render(<AddToWarehouseDialog product={{ id: "p-1", name: "Banca" }} variants={list} warehouses={warehouses} onClose={onClose} onAdded={onAdded} />);
  return { onClose, onAdded };
}

beforeEach(() => jest.clearAllMocks());

describe("AddToWarehouseDialog", () => {
  it("pide el almacén y por defecto agrega el producto entero", async () => {
    const user = userEvent.setup();
    add.mockResolvedValue({ inventoryId: "inv-2", added: ["v-1", "v-2"], alreadyThere: [], skipped: [] });
    const { onClose, onAdded } = open();
    expect(screen.getByRole("button", { name: "Agregar" })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Almacén"), "inv-2");
    await user.click(screen.getByRole("button", { name: "Agregar" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(add).toHaveBeenCalledWith("inv-2", { productId: "p-1" });
    expect(onAdded).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Se agregó Banca a Norte (2 variantes).");
  });

  it("deja elegir una variante; si ya estaba lo dice", async () => {
    const user = userEvent.setup();
    add.mockResolvedValue({ inventoryId: "inv-1", added: [], alreadyThere: ["v-2"], skipped: [] });
    open([A]);
    await user.selectOptions(screen.getByLabelText("Variante"), "v-2");
    await user.click(screen.getByRole("button", { name: "Agregar" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("Banca ya estaba en Central."));
    expect(add).toHaveBeenCalledWith("inv-1", { variantId: "v-2" });
  });

  it("un rechazo se muestra tal cual y no cierra", async () => {
    const user = userEvent.setup();
    add.mockRejectedValue({ response: { status: 403, data: { message: "No tienes acceso a este almacén." } } });
    const { onClose, onAdded } = open([A], [variants[0]]);
    expect(screen.queryByLabelText("Variante")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Agregar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No tienes acceso a este almacén.");
    expect(onClose).not.toHaveBeenCalled();
    expect(onAdded).not.toHaveBeenCalled();
  });
});
