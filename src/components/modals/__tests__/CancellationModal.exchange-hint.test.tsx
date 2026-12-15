import { render, screen } from "@testing-library/react";
import CancellationModal from "../CancellationModal";

jest.mock("@/features/sunat/sunat-document/hooks/use-active-tax-document-for-order", () => ({
  useActiveTaxDocumentForOrder: () => null,
}));

const baseProps = { open: true, onClose: jest.fn(), orderNumber: "ORD-1", onConfirm: jest.fn() };

it("venta entregada: sugiere «Cambiar producto» y avisa que anular devuelve el producto al stock", () => {
  render(<CancellationModal {...baseProps} orderStatus="ENTREGADO" />);

  const note = screen.getByRole("note");
  expect(note.textContent).toContain("¿Es un cambio o una garantía?");
  expect(note.textContent).toContain("«Cambiar producto»");
  expect(note.textContent).toContain("queda «por recibir» en Recepciones");
  expect(screen.getByRole("button", { name: "Confirmar Anulación" })).toBeTruthy();
});

it("venta despachada: sugiere «Cambiar producto» sin el aviso de stock", () => {
  render(<CancellationModal {...baseProps} orderStatus="DESPACHADO" />);

  const note = screen.getByRole("note");
  expect(note.textContent).toContain("«Cambiar producto»");
  expect(note.textContent).not.toContain("vuelve al stock");
});

it("en envío: pide esperar a que figure como entregado", () => {
  render(<CancellationModal {...baseProps} orderStatus="EN_ENVIO" />);

  expect(screen.getByRole("note").textContent).toContain("cuando el pedido figure como entregado");
});

it.each([undefined, "PENDIENTE", "LLAMADO", "ANULADO"])("estado %s: no muestra la sugerencia", (status) => {
  render(<CancellationModal {...baseProps} orderStatus={status} />);

  expect(screen.queryByRole("note")).toBeNull();
});
