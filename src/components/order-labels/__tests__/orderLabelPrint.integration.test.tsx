/**
 * FEAT-40 — integración real de `useOrderLabelPrint` + `OrderLabelPrintDialog` + `useBuiltLabels` (limpieza, PR 2, T11).
 *
 * Sin mocks del hook, del modal ni del armado: solo se mockean los bordes de red e impresión (`fetchLabelTemplates`,
 * `fetchLabelPayload`, `printLabelDocument`) y la sesión. Protege que el modal siga funcionando igual cuando
 * `useOrderLabelPrint` lo carga aparte con `next/dynamic`: abrir → carga → imprimir Picking → cerrar.
 */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ORD_158663, defaultTemplate, templatesResponse } from "@/lib/order-labels/__tests__/fixtures";
import { printLabelDocument } from "@/lib/order-labels/print";
import { tokenStore } from "@/lib/tokenStore";
import { fetchLabelPayload, fetchLabelTemplates } from "@/services/orderLabelsService";
import type { OrderLabelPrintRequest } from "../types";
import { useOrderLabelPrint } from "../useOrderLabelPrint";

jest.mock("@/services/orderLabelsService", () => ({
  LabelPayloadError: jest.requireActual<typeof import("@/services/orderLabelsService")>("@/services/orderLabelsService").LabelPayloadError,
  fetchLabelTemplates: jest.fn(),
  fetchLabelPayload: jest.fn(),
}));
jest.mock("@/lib/order-labels/print", () => ({ printLabelDocument: jest.fn() }));
// La empresa de la sesión = COMPANY de los fixtures, con id "co-1" (el mismo objeto en cada render: el hook y `useBuiltLabels` lo leen).
jest.mock("@/contexts/AuthContext", () => {
  const { COMPANY } = jest.requireActual<typeof import("@/lib/order-labels/__tests__/fixtures")>("@/lib/order-labels/__tests__/fixtures");
  const auth = { user: { id: "u-1", role: "ADMINISTRADOR" }, company: { ...COMPANY, id: "co-1" } };
  return { useAuth: () => ({ auth }) };
});
// Un <a> simple; como el Link de Next, no deja que el navegador navegue (jsdom no navega). «Editar plantilla» lo usa.
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, onClick, ...props }: React.ComponentProps<"a">) => (
    <a
      {...props}
      onClick={(event) => {
        onClick?.(event);
        event.preventDefault();
      }}
    >
      {children}
    </a>
  ),
}));

const ORDER = { ...ORD_158663, id: "o-1", numero: "ORD-1" };

/** La pantalla anfitriona mínima: un botón que abre el modal y el `dialog` del hook. */
function Host({ request }: { request: OrderLabelPrintRequest }) {
  const labels = useOrderLabelPrint();
  return (
    <>
      <button onClick={() => labels.open(request)}>abrir etiquetas</button>
      {labels.dialog}
    </>
  );
}

let client: QueryClient;
function Providers({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  // La sesión en la empresa de AuthContext: `labelTemplatesQuery` no pide nada si la sesión es de otra.
  tokenStore.set("tok", JSON.stringify(["u-1", "co-1"]));
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  jest.mocked(fetchLabelTemplates).mockResolvedValue(templatesResponse({ picking: defaultTemplate("picking") }));
  jest.mocked(fetchLabelPayload).mockResolvedValue([ORDER]);
  jest.mocked(printLabelDocument).mockResolvedValue(undefined);
});
afterEach(() => {
  client.clear();
  tokenStore.set(null);
});

it("abrir → carga → imprimir Picking llama afterPrint con los ids impresos y cerrar llama onClose una vez", async () => {
  const afterPrint = jest.fn();
  const onClose = jest.fn();
  render(
    <Host request={{ orders: [{ id: "o-1", orderNumber: "ORD-1" }], initialTab: "picking", afterPrint, onClose }} />,
    { wrapper: Providers },
  );
  expect(screen.queryByRole("dialog")).toBeNull();

  await userEvent.click(screen.getByRole("button", { name: "abrir etiquetas" }));
  await screen.findByRole("dialog", { name: /vista previa de etiquetas/i });
  // Cargó las plantillas frescas y el pedido, y armó el lote de Picking: el botón de imprimir aparece cuando está listo.
  const print = await screen.findByRole("button", { name: "Imprimir / Guardar PDF" });
  expect(fetchLabelTemplates).toHaveBeenCalledTimes(1);
  expect(fetchLabelPayload).toHaveBeenCalledWith(["o-1"]);
  expect(afterPrint).not.toHaveBeenCalled();

  await userEvent.click(print);
  await waitFor(() => expect(afterPrint).toHaveBeenCalledWith(["o-1"]));
  expect(afterPrint).toHaveBeenCalledTimes(1);
  expect(printLabelDocument).toHaveBeenCalledTimes(1);
  expect(jest.mocked(printLabelDocument).mock.calls[0][0]).toContain("<title>Etiqueta picking - ORD-1</title>");
  expect(onClose).not.toHaveBeenCalled();

  await userEvent.click(screen.getByRole("button", { name: "Cerrar" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(onClose).toHaveBeenCalledTimes(1);
});
