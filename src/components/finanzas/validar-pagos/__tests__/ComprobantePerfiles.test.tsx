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
// Como ms-auth: el perfil del sistema trae name = assignmentName; el creado por la empresa trae un código interno
// (CUSTOM_…) en assignmentName y el nombre visible en name.
let mockRoles: Array<{ name: string; assignmentName: string }> = [];
jest.mock("@/features/users/useCompanyRoles", () => ({
  useCompanyRoles: () => ({ roles: mockRoles, loading: false, error: "" }),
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
  beforeEach(() => {
    mockRoles = [
      { name: "Asesora", assignmentName: "Asesora" },
      { name: "Vendedora", assignmentName: "Vendedora" },
    ];
    save.mockReset();
  });

  it("perfil creado por la empresa: muestra su nombre, nunca el código, y guarda el código del token", async () => {
    mockRoles = [...mockRoles, { name: "Asesor catálogo", assignmentName: "CUSTOM_UUID" }];
    get.mockResolvedValue({ exemptRoles: [], exempt: false, canEdit: true });
    save.mockResolvedValue({ exemptRoles: ["CUSTOM_UUID"], exempt: false, canEdit: true });
    render(<Pantalla />);
    await screen.findByTestId("btn-comprobante-perfiles");
    expect(screen.getByText("Asesor catálogo")).toBeInTheDocument();
    expect(screen.queryByText("CUSTOM_UUID")).not.toBeInTheDocument();
    await userEvent.click(screen.getByLabelText("Asesor catálogo puede registrar sin captura"));
    await userEvent.click(screen.getByTestId("comprobante-guardar"));
    await waitFor(() => expect(save).toHaveBeenCalledWith(["CUSTOM_UUID"]));
  });

  it("perfil ya guardado que no está en la lista: dice «Perfil eliminado», sin el código, y se puede quitar", async () => {
    get.mockResolvedValue({ exemptRoles: ["CUSTOM_BORRADO"], exempt: false, canEdit: true });
    save.mockResolvedValue({ exemptRoles: [], exempt: false, canEdit: true });
    render(<Pantalla />);
    await screen.findByTestId("btn-comprobante-perfiles");
    await screen.findByText("Perfil eliminado");
    expect(screen.queryByText("CUSTOM_BORRADO")).not.toBeInTheDocument();
    await userEvent.click(screen.getByLabelText("Perfil eliminado puede registrar sin captura"));
    await userEvent.click(screen.getByTestId("comprobante-guardar"));
    await waitFor(() => expect(save).toHaveBeenCalledWith([]));
  });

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
