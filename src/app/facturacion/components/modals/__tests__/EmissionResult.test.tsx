import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EmissionResult } from "@/app/facturacion/components/modals/EmissionResult";
import type { SunatDocument } from "@/features/sunat/sunat-document/models/sunat-document.model";
import { getSunatDocument } from "@/features/sunat/sunat-document/services/get-sunat-document.service";

jest.mock("@/features/sunat/sunat-document/services/get-sunat-document.service");

const onRetry = jest.fn();

function anticipo(overrides: Partial<SunatDocument> = {}): SunatDocument {
  return {
    id: "ant-1",
    series: "B003",
    correlative: "00000017",
    cdrStatus: "PENDING",
    sunatCode: null,
    sunatDescription: null,
    observations: null,
    taxDocumentPayload: { isPrepayment: true },
    ...overrides,
  } as unknown as SunatDocument;
}

function renderResult(document: SunatDocument) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <EmissionResult document={document} onClose={jest.fn()} onRetry={onRetry} />
    </QueryClientProvider>,
  );
}

beforeEach(() => jest.clearAllMocks());

describe("EmissionResult", () => {
  it("mientras SUNAT no responde dice «en proceso», no éxito", async () => {
    (getSunatDocument as jest.Mock).mockResolvedValue(anticipo());
    renderResult(anticipo());

    expect(screen.getByText("El anticipo está en proceso")).toBeInTheDocument();
    expect(screen.queryByText(/SUNAT aceptó/i)).not.toBeInTheDocument();
  });

  it("si queda rechazado muestra el motivo y permite volver a emitir", async () => {
    (getSunatDocument as jest.Mock).mockResolvedValue(
      anticipo({
        cdrStatus: "REJECTED",
        sunatCode: "soap-env:Client.0130",
        sunatDescription: "no se pudo obtener ticket",
      }),
    );
    renderResult(anticipo());

    expect(await screen.findByText("SUNAT rechazó el anticipo")).toBeInTheDocument();
    expect(screen.getByText(/B003-00000017 no es válido ante SUNAT/)).toBeInTheDocument();
    expect(screen.getByText(/ticket/i)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Volver a emitir" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("solo anuncia éxito cuando SUNAT lo aceptó", async () => {
    (getSunatDocument as jest.Mock).mockResolvedValue(anticipo({ cdrStatus: "ACCEPTED" }));
    renderResult(anticipo());

    expect(await screen.findByText("SUNAT aceptó el anticipo")).toBeInTheDocument();
  });
});
