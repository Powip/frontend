import { render, screen } from "@testing-library/react";
import { useAuth } from "@/contexts/AuthContext";
import { useAgenteClave } from "@/features/agente/useAgenteClave";
import ConfiguracionPage from "../page";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/components/header/HeaderConfig", () => ({ HeaderConfig: () => null }));
jest.mock("../_components/HelpSection", () => ({ HelpHeaderLink: () => null, HelpSection: () => null }));
jest.mock("@/features/agente/useAgenteClave", () => ({ useAgenteClave: jest.fn(() => ({ puede: false })) }));

const asRole = (role: string, email?: string) =>
  jest.mocked(useAuth).mockReturnValue({ auth: { user: { role, email } } } as unknown as ReturnType<typeof useAuth>);

describe("Configuración (hub)", () => {
  it("el administrador ve 'Empresa' y 'Plan y facturación'", () => {
    asRole("ADMINISTRADOR");
    render(<ConfiguracionPage />);
    expect(screen.getByText("Empresa")).toBeInTheDocument();
    expect(screen.queryByText("Empresa + Suscripción")).not.toBeInTheDocument();
    expect(screen.getByText("Plan y facturación").closest("a")).toHaveAttribute("href", "/configuracion/plan");
  });

  it("otros roles no ven la tarjeta de plan", () => {
    asRole("USUARIO");
    render(<ConfiguracionPage />);
    expect(screen.queryByText("Plan y facturación")).not.toBeInTheDocument();
  });

  it("solo el administrador ve «Usuarios y almacenes» (FEAT-24 H6)", () => {
    asRole("ADMINISTRADOR");
    const { unmount } = render(<ConfiguracionPage />);
    expect(screen.getByText("Usuarios y almacenes").closest("a")).toHaveAttribute("href", "/configuracion/usuarios-almacenes");
    unmount();
    asRole("OPERACIONES");
    render(<ConfiguracionPage />);
    expect(screen.queryByText("Usuarios y almacenes")).not.toBeInTheDocument();
  });

  it("solo joel@aranni.com.pe ve la tarjeta de WhatsApp", () => {
    asRole("ADMINISTRADOR", "joel@aranni.com.pe");
    const { unmount } = render(<ConfiguracionPage />);
    expect(screen.getByText("Notificaciones por WhatsApp").closest("a")).toHaveAttribute("href", "/configuracion/whatsapp");
    unmount();
    asRole("ADMINISTRADOR", "demo@tienda.pe");
    render(<ConfiguracionPage />);
    expect(screen.queryByText("Notificaciones por WhatsApp")).not.toBeInTheDocument();
  });

  it("solo joel@aranni.com.pe ve la tarjeta «Marca del rastreo»", () => {
    asRole("ADMINISTRADOR", "joel@aranni.com.pe");
    const { unmount } = render(<ConfiguracionPage />);
    expect(screen.getByText("Marca del rastreo").closest("a")).toHaveAttribute("href", "/configuracion/rastreo-marca");
    unmount();
    asRole("ADMINISTRADOR", "demo@tienda.pe");
    render(<ConfiguracionPage />);
    expect(screen.queryByText("Marca del rastreo")).not.toBeInTheDocument();
  });

  it("la tarjeta de la clave de Pau principal sale solo si ms-agente dice que puede", () => {
    asRole("ADMINISTRADOR", "joel@aranni.com.pe");
    jest.mocked(useAgenteClave).mockReturnValue({ puede: true } as unknown as ReturnType<typeof useAgenteClave>);
    const { unmount } = render(<ConfiguracionPage />);
    expect(screen.getByText("Clave API del agente Pau principal").closest("a")).toHaveAttribute("href", "/configuracion/pau-principal");
    unmount();
    jest.mocked(useAgenteClave).mockReturnValue({ puede: false } as unknown as ReturnType<typeof useAgenteClave>);
    render(<ConfiguracionPage />);
    expect(screen.queryByText("Clave API del agente Pau principal")).not.toBeInTheDocument();
  });
});
