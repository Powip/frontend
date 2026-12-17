import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ClaveAgente } from "../ClaveAgente";

const mockApi = {
  getAgenteClave: jest.fn(),
  guardarAgenteClave: jest.fn(),
  probarAgenteClave: jest.fn(),
  elegirModeloAgente: jest.fn(),
  quitarAgenteClave: jest.fn(),
};

jest.mock("../agenteApi", () => ({
  AGENTE_URL: "http://agente.test",
  getAgenteClave: (...a: unknown[]) => mockApi.getAgenteClave(...a),
  guardarAgenteClave: (...a: unknown[]) => mockApi.guardarAgenteClave(...a),
  probarAgenteClave: (...a: unknown[]) => mockApi.probarAgenteClave(...a),
  elegirModeloAgente: (...a: unknown[]) => mockApi.elegirModeloAgente(...a),
  quitarAgenteClave: (...a: unknown[]) => mockApi.quitarAgenteClave(...a),
  mensajeDeError: (e: unknown) => (e as Error)?.message ?? "error",
}));

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { accessToken: "token", user: { id: "u1" }, company: { id: "c1" } } }),
}));

jest.mock("next/navigation", () => ({
  usePathname: () => "/configuracion/pau-principal",
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
}));

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

function conQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const guardadaOpenAi = {
  proveedor: "openai",
  nombreProveedor: "OpenAI (GPT)",
  baseUrl: null,
  modelo: null,
  mascara: "••••CD34",
  actualizadoPor: "dueno@tienda.test",
  actualizadoEn: "2026-12-17T15:00:00Z",
};

beforeEach(() => jest.clearAllMocks());

describe("ClaveAgente", () => {
  it("sin permiso (vendedora) no muestra el formulario", async () => {
    mockApi.getAgenteClave.mockResolvedValue({ puede: false });
    conQuery(<ClaveAgente />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Solo quien usa Pau y es dueño o administrador");
    expect(screen.queryByLabelText("Pega tu clave")).not.toBeInTheDocument();
  });

  it("dueño sin Pau: el servidor responde 403 y no se muestra el formulario", async () => {
    mockApi.getAgenteClave.mockRejectedValue(
      Object.assign(new Error("Pau no está habilitada para tu cuenta."), { response: { status: 403, data: { code: "AGENTE_SIN_ACCESO" } } }),
    );
    conQuery(<ClaveAgente />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Solo quien usa Pau");
    expect(screen.queryByLabelText("Pega tu clave")).not.toBeInTheDocument();
  });

  it("elige proveedor con enlace para sacar la clave, guarda y pide elegir el modelo de la lista", async () => {
    mockApi.getAgenteClave.mockResolvedValue({ puede: true, enUso: "ninguna", propia: null });
    mockApi.guardarAgenteClave.mockResolvedValue({
      puede: true,
      enUso: "propia",
      propia: guardadaOpenAi,
      modelos: ["gpt-4.1-mini", "gpt-5"],
    });
    mockApi.elegirModeloAgente.mockResolvedValue({ puede: true, enUso: "propia", propia: { ...guardadaOpenAi, modelo: "gpt-5" } });
    conQuery(<ClaveAgente />);
    expect(await screen.findByText(/Powip no cobra nada por esto/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Sacar mi clave en Anthropic/ })).toHaveAttribute(
      "href",
      "https://console.anthropic.com/settings/keys",
    );
    fireEvent.change(screen.getByLabelText("Proveedor de IA"), { target: { value: "openai" } });
    expect(screen.getByRole("link", { name: /Sacar mi clave en OpenAI/ })).toHaveAttribute("href", "https://platform.openai.com/api-keys");
    const campo = screen.getByLabelText("Pega tu clave") as HTMLInputElement;
    expect(campo.type).toBe("password");
    fireEvent.change(campo, { target: { value: "sk-proj-abc" } });
    fireEvent.click(screen.getByRole("button", { name: /Probar y guardar/ }));
    await waitFor(() =>
      expect(mockApi.guardarAgenteClave).toHaveBeenCalledWith({ clave: "sk-proj-abc", proveedor: "openai", baseUrl: "" }),
    );
    expect(await screen.findByText("La clave funciona.")).toBeInTheDocument();
    expect(screen.getByTestId("clave-mascara")).toHaveTextContent("••••CD34");
    expect(screen.queryByDisplayValue("sk-proj-abc")).not.toBeInTheDocument();
    const usar = screen.getByRole("button", { name: /Usar este modelo/ });
    expect(usar).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Modelo que usará Pau"), { target: { value: "gpt-5" } });
    fireEvent.click(usar);
    await waitFor(() => expect(mockApi.elegirModeloAgente).toHaveBeenCalledWith("gpt-5"));
    expect(await screen.findByTestId("clave-modelo")).toHaveTextContent("gpt-5");
  });

  it("compatible pide URL https antes de enviar", async () => {
    mockApi.getAgenteClave.mockResolvedValue({ puede: true, enUso: "ninguna", propia: null });
    conQuery(<ClaveAgente />);
    fireEvent.change(await screen.findByLabelText("Proveedor de IA"), { target: { value: "openai_compatible" } });
    fireEvent.change(screen.getByLabelText("URL base de tu proveedor"), { target: { value: "http://x.test" } });
    fireEvent.change(screen.getByLabelText("Pega tu clave"), { target: { value: "clave-123456" } });
    fireEvent.click(screen.getByRole("button", { name: /Probar y guardar/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("con https://");
    expect(mockApi.guardarAgenteClave).not.toHaveBeenCalled();
  });

  it("Claude guardado: muestra automático y deja volver a automático desde la lista", async () => {
    mockApi.getAgenteClave.mockResolvedValue({
      puede: true,
      enUso: "propia",
      propia: { ...guardadaOpenAi, proveedor: "anthropic", nombreProveedor: "Claude (Anthropic)", modelo: "claude-sonnet-5-5" },
    });
    mockApi.probarAgenteClave.mockResolvedValue({ ok: true, modelos: ["claude-haiku-5-5", "claude-sonnet-5-5"] });
    mockApi.elegirModeloAgente.mockResolvedValue({
      puede: true,
      enUso: "propia",
      propia: { ...guardadaOpenAi, proveedor: "anthropic", modelo: null },
    });
    conQuery(<ClaveAgente />);
    fireEvent.click(await screen.findByRole("button", { name: /Probar clave y cambiar modelo/ }));
    const lista = await screen.findByLabelText("Modelo que usará Pau");
    expect(lista).toHaveValue("claude-sonnet-5-5");
    fireEvent.change(lista, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /Usar este modelo/ }));
    await waitFor(() => expect(mockApi.elegirModeloAgente).toHaveBeenCalledWith(null));
    expect(await screen.findByTestId("clave-modelo")).toHaveTextContent("Automático");
  });

  it("si la prueba falla lo dice sin mostrar la lista", async () => {
    mockApi.getAgenteClave.mockResolvedValue({ puede: true, enUso: "propia", propia: guardadaOpenAi });
    mockApi.probarAgenteClave.mockResolvedValue({ ok: false, modelos: [], error: "OpenAI (GPT) no aceptó esa clave." });
    conQuery(<ClaveAgente />);
    expect(await screen.findByText("Falta elegir el modelo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Elegir modelo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("La prueba falló: OpenAI (GPT) no aceptó esa clave.");
    expect(screen.queryByLabelText("Modelo que usará Pau")).not.toBeInTheDocument();
  });
});
