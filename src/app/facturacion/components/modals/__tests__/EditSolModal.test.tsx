import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, type AxiosResponse } from "axios";
import { toast } from "sonner";
import EditSolModal from "@/app/facturacion/components/modals/EditSolModal";
import { updateSunatProfileSolApi } from "@/features/sunat/sunat-profile/api/sunat-profile.api";
import type { SunatProfile } from "@/features/sunat/sunat-profile/models/sunat-profile";

jest.mock("sonner", () => ({
  toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() },
}));
jest.mock("@/features/sunat/sunat-profile/api/sunat-profile.api");

const PROFILE = { id: "p1", ruc: "20123456789" } as SunatProfile;

const SAVED = {
  id: "p1",
  ruc: "20123456789",
  certificateValidFrom: "2026-01-01T00:00:00Z",
  certificateValidUntil: "2027-01-01T00:00:00Z",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

function renderModal(onClose = jest.fn()) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });

  render(
    <QueryClientProvider client={queryClient}>
      <EditSolModal profile={PROFILE} onClose={onClose} />
    </QueryClientProvider>,
  );

  return { onClose, queryClient };
}

async function fillAndSubmit(user = "NUEVOUSR", password = "clave-nueva") {
  await userEvent.type(screen.getByLabelText("Usuario SOL"), user);
  await userEvent.type(screen.getByLabelText("Clave SOL"), password);
  await userEvent.click(screen.getByRole("button", { name: "Verificar y guardar" }));
}

beforeEach(() => jest.clearAllMocks());

describe("EditSolModal", () => {
  it("requires user and password before calling ms-sunat", async () => {
    renderModal();

    await userEvent.click(screen.getByRole("button", { name: "Verificar y guardar" }));

    expect(await screen.findByText("El usuario SOL es obligatorio")).toBeInTheDocument();
    expect(screen.getByText("La clave SOL es obligatoria")).toBeInTheDocument();
    expect(updateSunatProfileSolApi).not.toHaveBeenCalled();
  });

  it("saves, toasts and keeps the SOL check for the checklist", async () => {
    jest.mocked(updateSunatProfileSolApi).mockResolvedValue({
      ...SAVED,
      warnings: [],
      solVerification: { status: "VALID", sunatCode: "0127", detail: "ok" },
    } as never);

    const { onClose, queryClient } = renderModal();

    await fillAndSubmit();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateSunatProfileSolApi).toHaveBeenCalledWith("p1", {
      solUser: "NUEVOUSR",
      solPassword: "clave-nueva",
    });
    expect(toast.success).toHaveBeenCalledWith("Usuario y clave SOL actualizados.");
    expect(queryClient.getQueryData(["sunat-profiles", "sol-verification", "p1"])).toMatchObject({
      status: "VALID",
    });
  });

  it("toasts a warning when SUNAT couldn't confirm the SOL", async () => {
    jest.mocked(updateSunatProfileSolApi).mockResolvedValue({
      ...SAVED,
      warnings: [
        {
          code: "SOL_NOT_VERIFIED",
          message: "Guardamos el usuario y la clave SOL, pero no pudimos confirmarlos con SUNAT.",
        },
      ],
      solVerification: { status: "UNAVAILABLE", sunatCode: null, detail: "x" },
    } as never);

    const { onClose } = renderModal();

    await fillAndSubmit();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.warning).toHaveBeenCalledWith(
      expect.stringMatching(/no pudimos confirmarlos/),
      expect.anything(),
    );
  });

  it("shows SUNAT's rejection next to the password and keeps the modal open", async () => {
    const message = "SUNAT respondió que el usuario o la clave SOL son incorrectos.";
    jest.mocked(updateSunatProfileSolApi).mockRejectedValue(
      new AxiosError("Request failed", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 400,
        data: { code: "SOL_CREDENTIALS_INVALID", message },
      } as AxiosResponse),
    );

    const { onClose } = renderModal();

    await fillAndSubmit();

    expect(await screen.findByTestId("edit-sol-error")).toHaveTextContent(message);
    // Once in the alert and once under "Clave SOL".
    expect(screen.getAllByText(message)).toHaveLength(2);
    expect(toast.error).toHaveBeenCalledWith(message);
    expect(onClose).not.toHaveBeenCalled();
  });
});
