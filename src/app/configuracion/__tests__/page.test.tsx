import { render, screen } from "@testing-library/react";
import { useAuth } from "@/contexts/AuthContext";
import { useAgenteClave } from "@/features/agente/useAgenteClave";
import { useOrderLabelsEnabled } from "@/hooks/useOrderLabels";
import ConfiguracionPage from "../page";

jest.mock("@/contexts/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("@/hooks/useOrderLabels", () => ({ useOrderLabelsEnabled: jest.fn(() => false) }));
jest.mock("@/components/header/HeaderConfig", () => ({ HeaderConfig: () => null }));
jest.mock("../_components/HelpSection", () => ({ HelpHeaderLink: () => null, HelpSection: () => null }));
let mockCrmAllowed = false;
jest.mock("@/hooks/useCrmPlan", () => ({ useCrmAccess: () => ({ data: { allowed: mockCrmAllowed } }) }));
jest.mock("@/features/agente/useAgenteClave", () => ({ useAgenteClave: jest.fn(() => ({ puede: false })) }));

const asRole = (role: string, email?: string) =>
  jest.mocked(useAuth).mockReturnValue({ auth: { user: { role, email } } } as unknown as ReturnType<typeof useAuth>);

beforeEach(() => {
  jest.clearAllMocks();
  // Sin la bandera por defecto: lo que fije un test no se filtra a los demás.
  jest.mocked(useOrderLabelsEnabled).mockReturnValue(false);
});

afterEach(() => jest.useRealTimers());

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

  it("la tarjeta de WhatsApp sale a quien entra al CRM, sin mirar el correo", () => {
    asRole("ADMINISTRADOR", "demo@tienda.pe");
    mockCrmAllowed = true;
    const { unmount } = render(<ConfiguracionPage />);
    expect(screen.getByText("WhatsApp y canales").closest("a")).toHaveAttribute("href", "/configuracion/whatsapp");
    unmount();
    mockCrmAllowed = false;
    asRole("ADMINISTRADOR", "joel@aranni.com.pe");
    render(<ConfiguracionPage />);
    expect(screen.queryByText("WhatsApp y canales")).not.toBeInTheDocument();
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

describe("Etiquetas e impresión", () => {
  const ETIQUETAS_HREF = "/configuracion/etiquetas";
  const withFlag = (now: string) => {
    jest.useFakeTimers({ now: new Date(now) });
    jest.mocked(useOrderLabelsEnabled).mockReturnValue(true);
  };

  it("admin con la bandera: tarjeta con «Nuevo» hasta el 31-01-2027", () => {
    withFlag("2027-01-10T12:00:00-05:00");
    asRole("ADMINISTRADOR");
    render(<ConfiguracionPage />);
    const link = screen.getByText("Etiquetas e impresión").closest("a");
    expect(link).toHaveAttribute("href", ETIQUETAS_HREF);
    expect(screen.getByText("Diseña tus etiquetas de picking y despacho, el tamaño de papel y lo que pide cada courier")).toBeInTheDocument();
    expect(screen.getByText("Nuevo")).toBeInTheDocument();
    expect(link?.querySelector('[data-slot="card"]')).toHaveClass("relative", "border-primary");
  });

  it("después de la fecha, sin «Nuevo» y sin el borde destacado, pero la tarjeta sigue", () => {
    withFlag("2027-02-01T12:00:00-05:00");
    asRole("ADMINISTRADOR");
    render(<ConfiguracionPage />);
    const link = screen.getByText("Etiquetas e impresión").closest("a");
    expect(link).toHaveAttribute("href", ETIQUETAS_HREF);
    expect(screen.queryByText("Nuevo")).toBeNull();
    const card = link?.querySelector('[data-slot="card"]');
    expect(card).not.toHaveClass("relative");
    expect(card).not.toHaveClass("border-primary");
  });

  it("la fecha se cuenta en hora de Lima (-05:00): el último minuto del 31-01 aún muestra «Nuevo»; el siguiente, no", () => {
    withFlag("2027-02-01T04:59:00Z"); // 23:59 del 31-01 en Lima
    asRole("ADMINISTRADOR");
    const { unmount } = render(<ConfiguracionPage />);
    expect(screen.getByText("Nuevo")).toBeInTheDocument();
    unmount();
    jest.setSystemTime(new Date("2027-02-01T05:00:01Z")); // 00:00:01 del 01-02 en Lima
    render(<ConfiguracionPage />);
    expect(screen.queryByText("Nuevo")).toBeNull();
    expect(screen.getByText("Etiquetas e impresión")).toBeInTheDocument();
  });

  it("sin la bandera o sin rol admin, no hay tarjeta", () => {
    jest.useFakeTimers({ now: new Date("2027-01-10T12:00:00-05:00") });
    asRole("ADMINISTRADOR"); // bandera apagada
    const { unmount } = render(<ConfiguracionPage />);
    expect(screen.queryByText("Etiquetas e impresión")).not.toBeInTheDocument();
    expect(screen.queryByText("Nuevo")).toBeNull();
    unmount();
    jest.mocked(useOrderLabelsEnabled).mockReturnValue(true);
    asRole("OPERACIONES"); // bandera prendida, sin rol admin
    render(<ConfiguracionPage />);
    expect(screen.queryByText("Etiquetas e impresión")).not.toBeInTheDocument();
    expect(screen.queryByText("Nuevo")).toBeNull();
  });

  it("va al final de la lista, después de «Integraciones» (R6b, como en el mockup)", () => {
    withFlag("2027-01-10T12:00:00-05:00");
    asRole("ADMINISTRADOR");
    const { unmount } = render(<ConfiguracionPage />);
    let hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs[hrefs.length - 1]).toBe(ETIQUETAS_HREF);
    expect(hrefs.indexOf("/configuracion/integraciones")).toBe(hrefs.length - 2);
    unmount();
    // Con las tarjetas de WhatsApp (va con el CRM) y Marca del rastreo (por correo) sigue siendo la última.
    asRole("ADMINISTRADOR", "joel@aranni.com.pe");
    mockCrmAllowed = true;
    render(<ConfiguracionPage />);
    mockCrmAllowed = false;
    hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/configuracion/whatsapp");
    expect(hrefs).toContain("/configuracion/rastreo-marca");
    expect(hrefs[hrefs.length - 1]).toBe(ETIQUETAS_HREF);
    expect(hrefs.indexOf("/configuracion/integraciones")).toBeLessThan(hrefs.indexOf(ETIQUETAS_HREF));
  });

  it("las demás tarjetas se ven igual: sin «relative» ni borde destacado", () => {
    withFlag("2027-01-10T12:00:00-05:00");
    asRole("ADMINISTRADOR");
    render(<ConfiguracionPage />);
    const card = screen.getByText("Integraciones").closest("a")?.querySelector('[data-slot="card"]');
    expect(card).not.toHaveClass("relative");
    expect(card).not.toHaveClass("border-primary");
    expect(card).toHaveClass("hover:border-teal-300");
  });
});
