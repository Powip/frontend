import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn(), info: jest.fn() },
}));

import { OrderLabelPreviewDialog, type OrderLabelPreviewDialogProps } from "../OrderLabelPreviewDialog";

const DOC = "<!DOCTYPE html><html><body><div class=\"label-page\">ORD-158663</div></body></html>";

function renderDialog(overrides: Partial<OrderLabelPreviewDialogProps> = {}) {
  const props: OrderLabelPreviewDialogProps = {
    open: true,
    buildDocument: jest.fn(async () => DOC),
    onClose: jest.fn(),
    ...overrides,
  };
  const view = render(<OrderLabelPreviewDialog {...props} />);
  return { props, view };
}

async function readyFrame() {
  const frame = (await screen.findByTitle("Vista previa de la etiqueta")) as HTMLIFrameElement;
  fireEvent.load(frame);
  const frameWindow = frame.contentWindow as Window;
  jest.spyOn(frameWindow, "focus").mockImplementation(() => {});
  const print = jest.spyOn(frameWindow, "print").mockImplementation(() => {});
  const button = screen.getByRole("button", { name: "Imprimir etiqueta" });
  await waitFor(() => expect(button).toBeEnabled());
  return { frame, print, button };
}

beforeEach(() => jest.clearAllMocks());

it("muestra en el iframe el mismo documento que imprime", async () => {
  const { props } = renderDialog();
  const { frame, print, button } = await readyFrame();
  expect(frame.getAttribute("srcdoc")).toBe(DOC);
  expect(props.buildDocument).toHaveBeenCalledTimes(1);
  await act(async () => { fireEvent.click(button); });
  expect(print).toHaveBeenCalledTimes(1);
});

it("no imprime si onBeforePrint devuelve false", async () => {
  const onBeforePrint = jest.fn(async () => false);
  renderDialog({ onBeforePrint });
  const { print, button } = await readyFrame();
  await act(async () => { fireEvent.click(button); });
  expect(onBeforePrint).toHaveBeenCalledTimes(1);
  expect(print).not.toHaveBeenCalled();
});

it("no imprime si la sesión cambió", async () => {
  const onBeforePrint = jest.fn(async () => true);
  renderDialog({ onBeforePrint, isCurrent: () => false });
  const { print, button } = await readyFrame();
  await act(async () => { fireEvent.click(button); });
  expect(onBeforePrint).not.toHaveBeenCalled();
  expect(print).not.toHaveBeenCalled();
});

it("cerrar no llama a onBeforePrint", async () => {
  const onBeforePrint = jest.fn(async () => true);
  const { props } = renderDialog({ onBeforePrint });
  await readyFrame();
  fireEvent.click(screen.getByRole("button", { name: "Cerrar vista previa" }));
  expect(props.onClose).toHaveBeenCalledTimes(1);
  expect(onBeforePrint).not.toHaveBeenCalled();
});

it("muestra el error y permite reintentar si no se pudo armar la etiqueta", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  const buildDocument = jest.fn().mockRejectedValueOnce(new Error("falló")).mockResolvedValueOnce(DOC);
  renderDialog({ buildDocument });
  expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo generar la etiqueta");
  fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
  const { frame } = await readyFrame();
  expect(frame.getAttribute("srcdoc")).toBe(DOC);
});
