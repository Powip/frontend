import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { OrderHeader } from "@/interfaces/IOrder";
import { repairOrder } from "@/services/incompleteOrdersService";

import { RepairOrderModal } from "../RepairOrderModal";

jest.mock("@/services/incompleteOrdersService", () => ({
  repairOrder: jest.fn().mockResolvedValue({}),
}));

const order = {
  id: "order-1",
  orderNumber: "ORD-1",
  customer: {
    fullName: "Ana Torres",
    phoneNumber: "",
    province: "",
    city: "",
    district: "",
    address: "",
  },
} as unknown as OrderHeader;

const openModal = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RepairOrderModal order={order} isOpen onClose={jest.fn()} onRepaired={jest.fn()} />
    </QueryClientProvider>,
  );

const save = () => userEvent.click(screen.getByRole("button", { name: "Guardar como PREVENTA" }));

beforeEach(() => jest.clearAllMocks());

it("avisa el dato obligatorio que falta y no envía nada", async () => {
  openModal();
  await save();

  expect(screen.getByRole("alert")).toHaveTextContent("Este dato es obligatorio.");
  expect(repairOrder).not.toHaveBeenCalled();
});

it("no envía los campos vacíos", async () => {
  openModal();
  await userEvent.type(screen.getAllByRole("textbox")[1], " 999000111 ");
  await save();

  await waitFor(() =>
    expect(repairOrder).toHaveBeenCalledWith("order-1", {
      customer: { fullName: "Ana Torres", phoneNumber: "999000111" },
    }),
  );
});

it("avisa cuando un dato es demasiado corto o largo", async () => {
  openModal();
  await userEvent.type(screen.getAllByRole("textbox")[1], "12");
  await userEvent.type(screen.getAllByRole("textbox")[3], "x".repeat(51));
  await save();

  expect(screen.getByText("Escribe al menos 3 caracteres.")).toBeInTheDocument();
  expect(screen.getByText("Escribe máximo 50 caracteres.")).toBeInTheDocument();
  expect(repairOrder).not.toHaveBeenCalled();
});
