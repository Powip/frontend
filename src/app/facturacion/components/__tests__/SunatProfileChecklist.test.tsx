import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { SunatProfileChecklist } from "@/app/facturacion/components/SunatProfileChecklist";
import {
  getSunatDocumentSequences,
  initializeSunatDocumentSequence,
  setDefaultSunatDocumentSequence,
} from "@/features/sunat/sunat-document-sequence/services/sunat-document-sequence.service";
import { sunatProfileKeys } from "@/features/sunat/sunat-profile/keys/sunat-profile.keys";
import type { SunatProfile } from "@/features/sunat/sunat-profile/models/sunat-profile";

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock("@/features/sunat/sunat-document-sequence/services/sunat-document-sequence.service");

const PROFILE = {
  id: "p1",
  ruc: "20123456789",
  taxRegime: "GENERAL",
  certificateValidUntil: new Date(Date.now() + 200 * 24 * 60 * 60 * 1000),
} as SunatProfile;

function renderChecklist(solStatus?: "VALID") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  if (solStatus) {
    queryClient.setQueryData(sunatProfileKeys.solVerification(PROFILE.id), {
      status: solStatus,
      sunatCode: "0127",
      detail: "ok",
    });
  }

  return render(
    <QueryClientProvider client={queryClient}>
      <SunatProfileChecklist profile={PROFILE} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(initializeSunatDocumentSequence).mockResolvedValue({} as never);
  jest.mocked(setDefaultSunatDocumentSequence).mockResolvedValue({} as never);
});

describe("SunatProfileChecklist", () => {
  it("shows every item and warns when there are no series", async () => {
    jest.mocked(getSunatDocumentSequences).mockResolvedValue([]);

    renderChecklist();

    expect(
      await screen.findByText("No tienes series: crea F001/B001 para poder emitir."),
    ).toBeInTheDocument();
    expect(screen.getByText("Certificado")).toBeInTheDocument();
    expect(screen.getByText(/no verificada/i)).toBeInTheDocument();
    expect(screen.getByText("Falta crear F001 y B001.")).toBeInTheDocument();
  });

  it("creates F001 and B001 as default only after confirming", async () => {
    jest.mocked(getSunatDocumentSequences).mockResolvedValue([]);

    renderChecklist();

    await userEvent.click(await screen.findByRole("button", { name: "Crear F001/B001" }));
    expect(initializeSunatDocumentSequence).not.toHaveBeenCalled();

    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: /sí, crear f001\/b001/i }));

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Series F001 y B001 creadas y marcadas como predeterminadas.",
      ),
    );
    expect(initializeSunatDocumentSequence).toHaveBeenCalledWith({
      taxDocumentType: "01",
      series: "F001",
      lastCorrelative: 0,
      sunatProfileId: "p1",
    });
    expect(initializeSunatDocumentSequence).toHaveBeenCalledWith({
      taxDocumentType: "03",
      series: "B001",
      lastCorrelative: 0,
      sunatProfileId: "p1",
    });
    expect(setDefaultSunatDocumentSequence).toHaveBeenCalledTimes(2);
    expect(setDefaultSunatDocumentSequence).toHaveBeenCalledWith({
      taxDocumentType: "01",
      series: "F001",
      sunatProfileId: "p1",
    });
  });

  it("does nothing when the confirmation is cancelled", async () => {
    jest.mocked(getSunatDocumentSequences).mockResolvedValue([]);

    renderChecklist();

    await userEvent.click(await screen.findByRole("button", { name: "Crear F001/B001" }));
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancelar" }),
    );

    expect(initializeSunatDocumentSequence).not.toHaveBeenCalled();
    expect(setDefaultSunatDocumentSequence).not.toHaveBeenCalled();
  });

  it("only marks the default when the series already exists", async () => {
    jest.mocked(getSunatDocumentSequences).mockResolvedValue([
      { taxDocumentType: "01", series: "F002", isDefault: false },
      { taxDocumentType: "03", series: "B001", isDefault: true },
    ] as never);

    renderChecklist();

    await userEvent.click(await screen.findByRole("button", { name: "Completar F001/B001" }));
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: /sí, crear/i }),
    );

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Series marcadas como predeterminadas."),
    );
    expect(initializeSunatDocumentSequence).not.toHaveBeenCalled();
    expect(setDefaultSunatDocumentSequence).toHaveBeenCalledTimes(1);
    expect(setDefaultSunatDocumentSequence).toHaveBeenCalledWith({
      taxDocumentType: "01",
      series: "F002",
      sunatProfileId: "p1",
    });
  });

  it("hides the warning when everything is ready", async () => {
    jest.mocked(getSunatDocumentSequences).mockResolvedValue([
      { taxDocumentType: "01", series: "F001", isDefault: true },
      { taxDocumentType: "03", series: "B001", isDefault: true },
    ] as never);

    renderChecklist("VALID");

    expect(await screen.findByText("Verificada con SUNAT.")).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByText("Cada comprobante tiene su serie predeterminada."),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
