import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useSunatProfiles } from "@/features/sunat/sunat-profile/hooks/use-sunat-profiles";
import type { SunatProfile } from "@/features/sunat/sunat-profile/models/sunat-profile";
import { BillingIssuerField } from "../BillingIssuerField";

jest.mock("@/features/sunat/sunat-profile/hooks/use-sunat-profiles");

jest.mock("@/components/ui/select", () => {
  function Select({ value, disabled, onValueChange, children }: {
    value?: string;
    disabled?: boolean;
    onValueChange: (value: string) => void;
    children: ReactNode;
  }) {
    return (
      <select aria-label="Facturar con" value={value} disabled={disabled}
        onChange={(event) => onValueChange(event.target.value)}>
        {children}
      </select>
    );
  }
  function SelectContent({ children }: { children: ReactNode }) { return <>{children}</>; }
  function SelectItem({ value, children }: { value: string; children: ReactNode }) {
    return <option value={value}>{children}</option>;
  }
  function SelectTrigger() { return null; }
  function SelectValue() { return null; }
  return { Select, SelectContent, SelectItem, SelectTrigger, SelectValue };
});

function profile(overrides: Partial<SunatProfile>): SunatProfile {
  return {
    id: "p1",
    companyId: "c1",
    name: "Perfil",
    description: null,
    ruc: "20123456789",
    razonSocial: "PRINCIPAL S.A.C.",
    countryCode: "PE",
    ubigeo: "150101",
    address: "Av. 1",
    establishmentCode: "0000",
    logoUrl: null,
    certificateSubject: null,
    certificateSerial: null,
    certificateValidFrom: null,
    certificateValidUntil: null,
    isDefault: false,
    isActive: true,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    ...overrides,
  } as SunatProfile;
}

const principal = profile({ id: "p1", isDefault: true });
const segunda = profile({
  id: "p2",
  ruc: "20987654326",
  razonSocial: "Emisor prueba local 2",
});

function given(profiles: SunatProfile[]) {
  (useSunatProfiles as jest.Mock).mockReturnValue({ data: profiles, isLoading: false });
}

describe("BillingIssuerField («Facturar con»)", () => {
  it("no se muestra si la empresa tiene un solo RUC", () => {
    given([principal]);
    const { container } = render(<BillingIssuerField value={null} onChange={jest.fn()} />);

    expect(container).toBeEmptyDOMElement();
  });

  it("no cuenta los RUC inactivos", () => {
    given([principal, { ...segunda, isActive: false }]);
    const { container } = render(<BillingIssuerField value={null} onChange={jest.fn()} />);

    expect(container).toBeEmptyDOMElement();
  });

  it("con 2 RUC parte del predeterminado", () => {
    given([segunda, principal]);
    render(<BillingIssuerField value={null} onChange={jest.fn()} />);

    const select = screen.getByLabelText("Facturar con") as HTMLSelectElement;
    expect(select.value).toBe("p1");
    expect(screen.getByRole("option", { name: /PRINCIPAL S\.A\.C\. · RUC 20123456789 \(predeterminado\)/ })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Emisor prueba local 2 · RUC 20987654326/ })).toBeInTheDocument();
  });

  it("elegir otro RUC guarda su id; volver al predeterminado guarda null", () => {
    given([principal, segunda]);
    const onChange = jest.fn();
    const { rerender } = render(<BillingIssuerField value={null} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText("Facturar con"), { target: { value: "p2" } });
    expect(onChange).toHaveBeenLastCalledWith("p2");

    rerender(<BillingIssuerField value="p2" onChange={onChange} />);
    expect((screen.getByLabelText("Facturar con") as HTMLSelectElement).value).toBe("p2");

    fireEvent.change(screen.getByLabelText("Facturar con"), { target: { value: "p1" } });
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("un pedido con un RUC luego desactivado lo sigue mostrando", () => {
    const tercera = profile({ id: "p3", ruc: "20555555555", razonSocial: "TERCERA", isActive: false });
    given([principal, segunda, tercera]);
    render(<BillingIssuerField value="p3" onChange={jest.fn()} />);

    expect((screen.getByLabelText("Facturar con") as HTMLSelectElement).value).toBe("p3");
    expect(screen.getByRole("option", { name: /TERCERA · RUC 20555555555 \(inactivo\)/ })).toBeInTheDocument();
  });
});
