import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { Consumo } from "../Consumo";
import type { Consumo as DatosConsumo, Paquete } from "../panelApi";

const mockApi = { getConsumo: jest.fn(), comprarCreditos: jest.fn(), fijarTope: jest.fn() };

jest.mock("../panelApi", () => ({
  getConsumo: (...a: unknown[]) => mockApi.getConsumo(...a),
  comprarCreditos: (...a: unknown[]) => mockApi.comprarCreditos(...a),
  fijarTope: (...a: unknown[]) => mockApi.fijarTope(...a),
}));
jest.mock("../../agenteApi", () => ({ mensajeDeError: (e: unknown) => (e as Error)?.message ?? "error" }));
jest.mock("../../ClaveAgente", () => ({ ClaveAgente: () => <div>formulario de la llave</div> }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ auth: { accessToken: "token", user: { id: "u1" }, company: { id: "c1" } } }),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const conQuery = (ui: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

const paquete = (extra: Partial<Paquete> = {}): Paquete => ({
  id: "basico",
  nombre: "Básico",
  incluye: "Chat, preguntas y reportes",
  precio: null,
  moneda: "PEN",
  contratado: false,
  comprable: false,
  motivo: "El precio todavía no está definido.",
  ...extra,
});

const consumo = (extra: Partial<DatosConsumo> = {}): DatosConsumo => ({
  modo: { modo: "basica", origen: "ninguno", motivo: "sin_llave" },
  prueba: null,
  fuente: "ninguna",
  faltaModelo: false,
  porcentaje: 0,
  aviso80: false,
  limiteDia: null,
  uso: { preguntasHoy: 3, preguntasMes: 40, costoMesUsd: 0 },
  tope: { preguntasDia: 150, usdMes: 10 },
  nivel: null,
  niveles: { bajo: { preguntasDia: 50, usdMes: 5 }, medio: { preguntasDia: 150, usdMes: 10 }, alto: { preguntasDia: 400, usdMes: 30 } },
  puedeCambiarTope: false,
  esAdmin: true,
  paquetes: [paquete(), paquete({ id: "pro", nombre: "Pro", incluye: "+ imágenes y automatizaciones" })],
  porTipo: [{ uso: "Respuestas simples y onboarding", modelo: "Económico", preguntas: 30, porcentaje: 60 }],
  ...extra,
});

beforeEach(() => jest.clearAllMocks());

describe("Consumo y llave de IA", () => {
  it("sin precio definido el paquete dice «Precio por definir» y no se puede comprar", async () => {
    mockApi.getConsumo.mockResolvedValue(consumo());
    conQuery(<Consumo onGuia={jest.fn()} />);
    const basico = await screen.findByTestId("paquete-basico");
    expect(within(basico).getByText("Precio por definir")).toBeInTheDocument();
    expect(within(basico).getByText("El precio todavía no está definido.")).toBeInTheDocument();
    expect(within(basico).getByRole("button", { name: "Comprar" })).toBeDisabled();
    expect(screen.getByText("Pau básica").closest("li")).toHaveAttribute("aria-current", "true");
  });

  it("con precio y permiso, compra en soles con confirmación y se vuelve a leer el estado", async () => {
    mockApi.getConsumo.mockResolvedValue(
      consumo({ paquetes: [paquete({ precio: 10, comprable: true, motivo: null }), paquete({ id: "pro", nombre: "Pro" })] }),
    );
    mockApi.comprarCreditos.mockResolvedValue(consumo());
    conQuery(<Consumo onGuia={jest.fn()} />);
    const basico = await screen.findByTestId("paquete-basico");
    expect(within(basico).getByText("S/ 10.00 al mes")).toBeInTheDocument();
    fireEvent.click(within(basico).getByRole("button", { name: "Comprar" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText("Se agregará a tu próxima factura de POWIP:")).toBeInTheDocument();
    expect(mockApi.comprarCreditos).not.toHaveBeenCalled();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar compra" }));
    await waitFor(() => expect(mockApi.comprarCreditos).toHaveBeenCalledWith("basico"));
    await waitFor(() => expect(mockApi.getConsumo.mock.calls.length).toBeGreaterThan(1));
  });

  it("si el cobro falla muestra el motivo dentro de la ventana y no da la compra por hecha", async () => {
    mockApi.getConsumo.mockResolvedValue(consumo({ paquetes: [paquete({ precio: 10, comprable: true, motivo: null }), paquete({ id: "pro", nombre: "Pro" })] }));
    mockApi.comprarCreditos.mockRejectedValue(new Error("Tu empresa no tiene una suscripción de Powip a la que cargar el cobro."));
    conQuery(<Consumo onGuia={jest.fn()} />);
    fireEvent.click(within(await screen.findByTestId("paquete-basico")).getByRole("button", { name: "Comprar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Confirmar compra" }));
    expect(await screen.findByText("Tu empresa no tiene una suscripción de Powip a la que cargar el cobro.")).toBeInTheDocument();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("una empresa exenta (la de Joel) ve el motivo y no puede comprar", async () => {
    mockApi.getConsumo.mockResolvedValue(
      consumo({
        paquetes: [
          paquete({ precio: 10, motivo: "Tu empresa no paga a Powip: no hay nada que comprar." }),
          paquete({ id: "pro", nombre: "Pro", motivo: "Tu empresa no paga a Powip: no hay nada que comprar." }),
        ],
      }),
    );
    conQuery(<Consumo onGuia={jest.fn()} />);
    const basico = await screen.findByTestId("paquete-basico");
    expect(within(basico).getByText("Tu empresa no paga a Powip: no hay nada que comprar.")).toBeInTheDocument();
    expect(within(basico).getByRole("button", { name: "Comprar" })).toBeDisabled();
  });

  it("avisa al 80 % y al 100 % pasa a básica; los topes solo los cambia quien usa su propia llave", async () => {
    mockApi.getConsumo.mockResolvedValue(consumo({ porcentaje: 82, aviso80: true, modo: { modo: "completa", origen: "creditos", motivo: null } }));
    const { unmount } = conQuery(<Consumo onGuia={jest.fn()} />);
    expect(await screen.findByText("Llegaste al 80 % del tope. Pau seguirá funcionando hasta el 100 %.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Medio/ })).toBeDisabled();
    expect(screen.getByText("El tope se elige cuando usas tu propia llave de IA.")).toBeInTheDocument();
    unmount();

    mockApi.getConsumo.mockResolvedValue(
      consumo({ porcentaje: 100, modo: { modo: "basica", origen: "propia", motivo: "tope" }, puedeCambiarTope: true, nivel: "medio" }),
    );
    conQuery(<Consumo onGuia={jest.fn()} />);
    expect(await screen.findByText("Se alcanzó el tope de uso. Pau pasó a básica.")).toBeInTheDocument();
    const alto = screen.getByRole("button", { name: /Alto/ });
    expect(alto).toBeEnabled();
    mockApi.fijarTope.mockResolvedValue(consumo());
    fireEvent.click(alto);
    await waitFor(() => expect(mockApi.fijarTope).toHaveBeenCalledWith("alto"));
  });

  it("con créditos muestra «hoy llevas X de Y»: avisa al 80 % y al llegar al límite dice que vuelva mañana", async () => {
    const creditos = { modo: "completa" as const, origen: "creditos" as const, motivo: null };
    mockApi.getConsumo.mockResolvedValue(consumo({ modo: creditos, limiteDia: { usd: 0.6, gastadoUsd: 0.3, porcentaje: 50, aviso80: false, lleno: false } }));
    const primero = conQuery(<Consumo onGuia={jest.fn()} />);
    const bloque = await screen.findByTestId("limite-dia");
    expect(within(bloque).getByText("Hoy llevas US$ 0.30 de US$ 0.60")).toBeInTheDocument();
    expect(within(bloque).queryByRole("alert")).not.toBeInTheDocument();
    primero.unmount();

    mockApi.getConsumo.mockResolvedValue(consumo({ modo: creditos, limiteDia: { usd: 0.6, gastadoUsd: 0.5, porcentaje: 83, aviso80: true, lleno: false } }));
    const segundo = conQuery(<Consumo onGuia={jest.fn()} />);
    expect(await screen.findByText(/Llevas el 80 % del límite de hoy/)).toBeInTheDocument();
    segundo.unmount();

    mockApi.getConsumo.mockResolvedValue(
      consumo({ modo: { modo: "basica", origen: "creditos", motivo: "limite_dia" }, limiteDia: { usd: 0.6, gastadoUsd: 0.62, porcentaje: 100, aviso80: false, lleno: true } }),
    );
    conQuery(<Consumo onGuia={jest.fn()} />);
    expect(await screen.findByText(/Llegaste al límite de hoy; vuelve mañana\./)).toBeInTheDocument();
  });

  it("con llave propia no hay bloque de límite diario", async () => {
    mockApi.getConsumo.mockResolvedValue(consumo({ modo: { modo: "completa", origen: "propia", motivo: null } }));
    conQuery(<Consumo onGuia={jest.fn()} />);
    await screen.findByTestId("creditos");
    expect(screen.queryByTestId("limite-dia")).not.toBeInTheDocument();
  });

  it("«Pau me guía paso a paso» pide la guía", async () => {
    mockApi.getConsumo.mockResolvedValue(consumo());
    const onGuia = jest.fn();
    conQuery(<Consumo onGuia={onGuia} />);
    fireEvent.click(await screen.findByRole("button", { name: /Pau me guía paso a paso/ }));
    expect(onGuia).toHaveBeenCalled();
  });
});
