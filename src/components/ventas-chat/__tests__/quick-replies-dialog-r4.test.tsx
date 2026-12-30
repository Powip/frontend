import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";

/** Revisión 4 (baja 8): el diálogo lista los atajos de la tienda y, si la lista falla, no dice «Aún no hay». */

const mockReplies: { data?: unknown[]; isLoading?: boolean; isError?: boolean; refetch: jest.Mock } = { refetch: jest.fn() };
jest.mock("@/hooks/useCrmMe", () => ({ useCrmMe: () => ({ isAdmin: true, stores: [{ id: "s1", name: "KUNCA" }] }) }));
jest.mock("@/hooks/useCrmSaleProduct", () => ({ useSalePermissions: () => ({ data: undefined }) }));
jest.mock("@/hooks/useCrmQuickReplies", () => ({
  useQuickReplies: () => mockReplies,
  useQuickReplyActions: () => ({
    create: { mutate: jest.fn(), isPending: false },
    update: { mutate: jest.fn(), isPending: false },
    remove: { mutate: jest.fn(), isPending: false },
  }),
  useAttachableMaterials: () => ({ data: [] }),
}));
jest.mock("sonner", () => ({ toast: { info: jest.fn(), error: jest.fn(), success: jest.fn() } }));

import QuickRepliesDialog from "../QuickRepliesDialog";

const reply = {
  id: "qr-1",
  shortcut: "preciov19",
  body: "Hola {nombre}, la {producto} está a {precio} hoy.",
  storeId: "s1",
  scope: "store",
  ownerName: "Ana",
  editable: true,
  material: null,
};

afterEach(() => {
  mockReplies.data = undefined;
  mockReplies.isError = false;
  mockReplies.refetch.mockReset();
});

it("muestra el atajo que existe en la tienda del chat", () => {
  mockReplies.data = [reply];
  render(<QuickRepliesDialog open onClose={jest.fn()} storeId="s1" />);
  expect(screen.getByTestId("quick-replies-table")).toHaveTextContent("/preciov19");
  expect(screen.queryByText(/Aún no hay respuestas rápidas/)).not.toBeInTheDocument();
});

it("si la lista no carga, avisa el error con «Reintentar» en vez de «Aún no hay»", () => {
  mockReplies.isError = true;
  render(<QuickRepliesDialog open onClose={jest.fn()} storeId="s1" />);
  expect(screen.queryByText(/Aún no hay respuestas rápidas/)).not.toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("No se pudieron cargar las respuestas rápidas.");
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(mockReplies.refetch).toHaveBeenCalled();
});

it("sin atajos de verdad sigue diciendo «Aún no hay»", () => {
  mockReplies.data = [];
  render(<QuickRepliesDialog open onClose={jest.fn()} storeId="s1" />);
  expect(screen.getByText(/Aún no hay respuestas rápidas/)).toBeInTheDocument();
});
