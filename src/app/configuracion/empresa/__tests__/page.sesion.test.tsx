import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";
import { useAuth } from "@/contexts/AuthContext";
import EmpresaPage from "../page";

/**
 * «Guardar cambios» y la lectura de la empresa usan `axiosAuth`.
 */
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/components/header/HeaderConfig", () => ({ HeaderConfig: () => null }));
jest.mock("axios");
jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

const company = {
  id: "company-1",
  name: "Aranni",
  billing_address: "Av. Siempre Viva 123",
  phone: "999",
  billing_email: "facturas@test.pe",
  currency: "PEN",
  iva: 18,
};

describe("Configuración → Empresa (sesión en las escrituras)", () => {
  beforeEach(() => {
    jest.mocked(useAuth).mockReturnValue({
      auth: { accessToken: "fixture-access-token", user: { id: "user-1" }, company: { id: "company-1" } },
    } as unknown as ReturnType<typeof useAuth>);
    jest.mocked(axiosAuth.get).mockResolvedValue({ data: company });
    jest.mocked(axiosAuth.patch).mockResolvedValue({ data: company });
  });

  afterEach(() => jest.clearAllMocks());

  it("«Guardar cambios» manda el PATCH /company/:id con axiosAuth", async () => {
    const user = userEvent.setup();
    render(<EmpresaPage />);

    await user.click(await screen.findByRole("button", { name: /guardar cambios/i }));

    await waitFor(() => {
      expect(axiosAuth.patch).toHaveBeenCalledWith(
        `${process.env.NEXT_PUBLIC_API_COMPANY}/company/company-1`,
        expect.any(FormData),
        expect.objectContaining({ headers: { "Content-Type": "multipart/form-data" } }),
      );
    });
    expect(axios.patch).not.toHaveBeenCalled();
  });

  it("lee GET /company/:id con axiosAuth", async () => {
    render(<EmpresaPage />);
    await screen.findByRole("button", { name: /guardar cambios/i });
    expect(axiosAuth.get).toHaveBeenCalledWith(`${process.env.NEXT_PUBLIC_API_COMPANY}/company/company-1`);
    expect(axios.get).not.toHaveBeenCalled();
  });
});
