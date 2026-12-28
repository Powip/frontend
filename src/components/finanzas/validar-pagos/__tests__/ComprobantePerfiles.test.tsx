import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ComprobantePerfiles } from "../ComprobantePerfiles";
import { usePaymentProofPolicy } from "@/hooks/usePaymentProofPolicy";
import { paymentProofPolicyService } from "@/services/paymentProofPolicyService";

jest.mock("@/services/paymentProofPolicyService", () => ({
  paymentProofPolicyService: { get: jest.fn(), save: jest.fn() },
}));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { company: { id: "emp-modal" }, user: { id: "u-admin" } } }),
}));
jest.mock("@/features/users/useCompanyRoles", () => ({
  useCompanyRoles: () => ({ roles: [{ assignmentName: "Asesora" }, { assignmentName: "Vendedora" }], loading: false, error: "" }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const get = paymentProofPolicyService.get as jest.Mock;
const save = paymentProofPolicyService.save as jest.Mock;

// Como la pantalla de Validar pagos: el botón depende de canEdit.
function Pantalla() {
  const { canEdit } = usePaymentProofPolicy();
  return (
    <div>
      {canEdit && <button data-testid="btn-comprobante-perfiles">Comprobante por perfil</button>}
      <ComprobantePerfiles abierto onCerrar={() => undefined} />
    </div>
  );
}

describe("ComprobantePerfiles", () => {
  it("tras guardar, el botón «Comprobante por perfil» sigue visible aunque el servidor devuelva solo exemptRoles", async () => {
    get.mockResolvedValue({ exemptRoles: [], exempt: false, canEdit: true });
    save.mockResolvedValue({ exemptRoles: ["Asesora"] });
    render(<Pantalla />);
    await screen.findByTestId("btn-comprobante-perfiles");
    await userEvent.click(screen.getByLabelText("Asesora puede registrar sin captura"));
    await userEvent.click(screen.getByTestId("comprobante-guardar"));
    await waitFor(() => expect(save).toHaveBeenCalledWith(["Asesora"]));
    expect(screen.getByTestId("btn-comprobante-perfiles")).toBeInTheDocument();
  });

  it("tras guardar con la respuesta completa, el botón sigue (conserva lo ya guardado)", async () => {
    get.mockResolvedValue({ exemptRoles: [], exempt: false, canEdit: true });
    save.mockResolvedValue({ exemptRoles: ["Vendedora"], exempt: false, canEdit: true });
    render(<Pantalla />);
    await screen.findByTestId("btn-comprobante-perfiles");
    await userEvent.click(screen.getByLabelText("Vendedora puede registrar sin captura"));
    await userEvent.click(screen.getByTestId("comprobante-guardar"));
    await waitFor(() => expect(save).toHaveBeenCalledWith(["Asesora", "Vendedora"]));
    expect(screen.getByTestId("btn-comprobante-perfiles")).toBeInTheDocument();
  });
});
