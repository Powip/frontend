import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RetryExceededDialog } from "@/app/facturacion/components/modals/RetryExceededDialog";

const mockCheckResult = jest.fn();
jest.mock("@/features/sunat/sunat-document/hooks/use-check-sunat-document-registered", () => ({
  useCheckSunatDocumentRegistered: () => mockCheckResult(),
}));

const answer = (status: string, detail: string | null = null, sunatState: string | null = null) =>
  mockCheckResult.mockReturnValue({
    isPending: false,
    isError: false,
    data: { documentId: "doc-1", documentNumber: "B001-00001501", status, sunatState, detail },
  });

function renderDialog(onEmitir = jest.fn(), onClose = jest.fn()) {
  render(
    <RetryExceededDialog
      isOpen
      onClose={onClose}
      documentId="doc-1"
      documentNumber="B001-00001501"
      orderNumber="ORD-156099"
      grandTotal={169}
      detail="SUNAT no pudo procesar el envío"
      onEmitir={onEmitir}
    />,
  );
  return { onEmitir, onClose };
}

beforeEach(() => jest.clearAllMocks());

describe("RetryExceededDialog: consulta a SUNAT antes de emitir otro", () => {
  it("mientras consulta, no deja emitir", () => {
    mockCheckResult.mockReturnValue({ isPending: true, isError: false, data: undefined });
    renderDialog();

    expect(screen.getByTestId("retry-exceeded-checking")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /emitir con número nuevo/i }),
    ).not.toBeInTheDocument();
  });

  it("REGISTERED: dice el número y el estado, y no deja emitir otro", () => {
    answer("REGISTERED", "ACEPTADO", "1");
    const { onEmitir } = renderDialog();

    expect(screen.getByTestId("retry-exceeded-registered")).toHaveTextContent(
      "SUNAT dice que B001-00001501 YA ESTÁ REGISTRADO (estado ACEPTADO)",
    );
    expect(
      screen.queryByRole("button", { name: /emitir con número nuevo/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(onEmitir).not.toHaveBeenCalled();
  });

  it("NOT_REGISTERED: deja emitir solo después de marcar la casilla", async () => {
    answer("NOT_REGISTERED", "NO EXISTE", "0");
    const { onEmitir, onClose } = renderDialog();

    expect(screen.getByTestId("retry-exceeded-not-registered")).toHaveTextContent(
      "NO está registrado",
    );
    const emitir = screen.getByRole("button", { name: /emitir con número nuevo/i });
    expect(emitir).toBeDisabled();

    await userEvent.click(screen.getByRole("checkbox"));
    expect(emitir).toBeEnabled();

    await userEvent.click(emitir);
    expect(onClose).toHaveBeenCalled();
    expect(onEmitir).toHaveBeenCalledTimes(1);
  });

  it("UNKNOWN: muestra el motivo y la casilla sigue obligatoria", async () => {
    answer(
      "UNKNOWN",
      "La consulta a SUNAT no está disponible (sin credenciales de Consulta Integrada)",
    );
    const { onEmitir } = renderDialog();

    expect(screen.getByTestId("retry-exceeded-unknown")).toHaveTextContent(
      "sin credenciales de Consulta Integrada",
    );
    const emitir = screen.getByRole("button", { name: /emitir con número nuevo/i });
    expect(emitir).toBeDisabled();

    await userEvent.click(
      screen.getByRole("checkbox", { name: /revisé en sol que este comprobante no figura/i }),
    );
    await userEvent.click(emitir);
    expect(onEmitir).toHaveBeenCalledTimes(1);
  });

  it("si la consulta falla, cuenta como no se pudo saber y no oculta la casilla", () => {
    mockCheckResult.mockReturnValue({
      isPending: false,
      isError: true,
      error: new Error("red caída"),
      data: undefined,
    });
    renderDialog();

    expect(screen.getByTestId("retry-exceeded-unknown")).toHaveTextContent("red caída");
    expect(screen.getByRole("checkbox")).toBeInTheDocument();
  });

  it("no monta la consulta cuando el aviso está cerrado", () => {
    render(
      <RetryExceededDialog
        isOpen={false}
        onClose={jest.fn()}
        documentId="doc-1"
        documentNumber="B001-00001501"
        orderNumber="ORD-156099"
        grandTotal={169}
        detail=""
        onEmitir={jest.fn()}
      />,
    );

    expect(mockCheckResult).not.toHaveBeenCalled();
  });
});
