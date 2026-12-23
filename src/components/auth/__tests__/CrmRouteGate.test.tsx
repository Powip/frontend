import { render, screen } from "@testing-library/react";
import CrmRouteGate from "../CrmRouteGate";

let mockAccess: { isLoading: boolean; isSuccess: boolean; data?: { allowed: boolean } } = {
  isLoading: false,
  isSuccess: true,
  data: { allowed: true },
};
jest.mock("@/hooks/useCrmPlan", () => ({ useCrmAccess: () => mockAccess }));

const mount = () =>
  render(
    <CrmRouteGate loading={<p>Cargando</p>} denied={<p>Acceso Denegado</p>}>
      <p>WhatsApp y canales</p>
    </CrmRouteGate>,
  );

describe("CrmRouteGate: WhatsApp y canales va con el CRM", () => {
  it("con CRM (allowed=true) muestra la pantalla", () => {
    mockAccess = { isLoading: false, isSuccess: true, data: { allowed: true } };
    mount();
    expect(screen.getByText("WhatsApp y canales")).toBeInTheDocument();
  });

  it("sin CRM, sin permiso o con error no la muestra", () => {
    for (const access of [
      { isLoading: false, isSuccess: true, data: { allowed: false } },
      { isLoading: false, isSuccess: false },
    ]) {
      mockAccess = access;
      const { unmount } = mount();
      expect(screen.getByText("Acceso Denegado")).toBeInTheDocument();
      expect(screen.queryByText("WhatsApp y canales")).not.toBeInTheDocument();
      unmount();
    }
  });

  it("mientras ms-crm responde no enseña la pantalla", () => {
    mockAccess = { isLoading: true, isSuccess: false };
    mount();
    expect(screen.getByText("Cargando")).toBeInTheDocument();
    expect(screen.queryByText("WhatsApp y canales")).not.toBeInTheDocument();
  });
});
