import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { Historial } from "../Historial";
import { LoQuePauSabe } from "../LoQuePauSabe";
import { PauHub } from "../PauHub";
import { QuePuedeHacer } from "../QuePuedeHacer";
import type { Ficha, Fichas } from "../panelApi";

const mockApi = {
  getFichas: jest.fn(),
  aprobarFicha: jest.fn(),
  borrarFicha: jest.fn(),
  crearFicha: jest.fn(),
  editarFicha: jest.fn(),
  getPermisos: jest.fn(),
  fijarPermiso: jest.fn(),
  getActividad: jest.fn(),
  deshacerActividad: jest.fn(),
  getResumen: jest.fn(),
};
const mockAcceso = jest.fn();
const mockReplace = jest.fn();

jest.mock("../panelApi", () => ({
  getFichas: (...a: unknown[]) => mockApi.getFichas(...a),
  aprobarFicha: (...a: unknown[]) => mockApi.aprobarFicha(...a),
  borrarFicha: (...a: unknown[]) => mockApi.borrarFicha(...a),
  crearFicha: (...a: unknown[]) => mockApi.crearFicha(...a),
  editarFicha: (...a: unknown[]) => mockApi.editarFicha(...a),
  getPermisos: (...a: unknown[]) => mockApi.getPermisos(...a),
  fijarPermiso: (...a: unknown[]) => mockApi.fijarPermiso(...a),
  getActividad: (...a: unknown[]) => mockApi.getActividad(...a),
  deshacerActividad: (...a: unknown[]) => mockApi.deshacerActividad(...a),
  getResumen: (...a: unknown[]) => mockApi.getResumen(...a),
}));
jest.mock("../../agenteApi", () => ({ mensajeDeError: (e: unknown) => (e as Error)?.message ?? "error" }));
jest.mock("../../useAgenteAcceso", () => ({ useAgenteAcceso: () => mockAcceso() }));
jest.mock("../PrimerosPasos", () => ({ PrimerosPasos: () => <div>primeros pasos</div> }));
jest.mock("../Consumo", () => ({ Consumo: () => <div>consumo</div>, GUIA_LLAVE: { pregunta: "p", respuesta: "r" } }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: { accessToken: "token", user: { id: "u1", name: "Ana", surname: "Pérez" }, company: { id: "c1", stores: [{ name: "LIVII" }] } },
  }),
}));
jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
  useSearchParams: () => new URLSearchParams("tab=sabe"),
}));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const conQuery = (ui: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

const ficha = (extra: Partial<Ficha> = {}): Ficha => ({
  id: "f1",
  categoria: "regla",
  nombreCategoria: "Reglas del negocio",
  contenido: "No despachamos los domingos.",
  sinIa: true,
  estado: "aprobada",
  fuente: "Agregada a mano",
  propuestaPor: "Ana",
  aprobadaPor: "Ana",
  creadoEn: "2026-12-17T15:00:00Z",
  ...extra,
});
const fichas = (lista: Ficha[], puedeGestionar = true): Fichas => ({
  fichas: lista,
  categorias: [
    { id: "faq", nombre: "Preguntas frecuentes" },
    { id: "regla", nombre: "Reglas del negocio" },
  ],
  puedeGestionar,
  huecoCorreccion: "Escribe aquí la respuesta correcta.",
});

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

beforeEach(() => jest.clearAllMocks());

describe("Lo que Pau sabe", () => {
  it("el administrador aprueba una propuesta lista y completa una que trae el hueco", async () => {
    mockApi.getFichas.mockResolvedValue(
      fichas([
        ficha({ id: "p1", estado: "propuesta", aprobadaPor: null, propuestaPor: "Pau", contenido: "Hay envío gratis desde 2 prendas." }),
        ficha({ id: "p2", estado: "propuesta", aprobadaPor: null, propuestaPor: "Pau", contenido: "Cuando pregunten «x»: Escribe aquí la respuesta correcta." }),
        ficha(),
      ]),
    );
    mockApi.aprobarFicha.mockResolvedValue(ficha({ id: "p1" }));
    conQuery(<LoQuePauSabe />);
    const tarjetas = await screen.findAllByTestId("ficha");
    expect(tarjetas).toHaveLength(3);
    fireEvent.click(within(tarjetas[0]).getByRole("button", { name: "Aprobar" }));
    await waitFor(() => expect(mockApi.aprobarFicha).toHaveBeenCalledWith("p1"));
    const completar = within(tarjetas[1]).getByRole("button", { name: "Completar y aprobar" });
    await waitFor(() => expect(completar).toBeEnabled());
    fireEvent.click(completar);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(mockApi.aprobarFicha).toHaveBeenCalledTimes(1);
  });

  it("quien no es administrador ve las fichas pero no tiene botones", async () => {
    mockApi.getFichas.mockResolvedValue(fichas([ficha()], false));
    conQuery(<LoQuePauSabe />);
    await screen.findByTestId("ficha");
    expect(screen.queryByRole("button", { name: "Editar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Borrar" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Agregar ficha/ })).toBeDisabled();
  });

  it("filtra por propuestas y por «solo lo que funciona sin IA»", async () => {
    mockApi.getFichas.mockResolvedValue(
      fichas([ficha({ id: "a", contenido: "Sin IA", sinIa: true }), ficha({ id: "b", contenido: "Con IA", sinIa: false }), ficha({ id: "c", estado: "propuesta", contenido: "Propuesta" })]),
    );
    conQuery(<LoQuePauSabe />);
    await screen.findAllByTestId("ficha");
    fireEvent.click(screen.getByRole("switch"));
    expect(screen.queryByText("Con IA")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Propuestas (1)" }));
    expect(screen.getAllByTestId("ficha")).toHaveLength(1);
  });

  it("al agregar una ficha vacía pide el contenido y no llama al servidor", async () => {
    mockApi.getFichas.mockResolvedValue(fichas([]));
    conQuery(<LoQuePauSabe />);
    fireEvent.click(await screen.findByRole("button", { name: /Agregar ficha/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Guardar y aprobar" }));
    expect(await screen.findByText("Escribe el contenido.")).toBeInTheDocument();
    expect(mockApi.crearFicha).not.toHaveBeenCalled();
  });
});

describe("Qué puede hacer Pau", () => {
  const filas = [
    { id: "stock", nombre: "Consultar stock y precios", modulo: "Productos", riesgo: "leer", roles: "Todos", confirmacion: "No pide", fase: 1, fija: false, disponible: true, activo: true },
    { id: "descuento", nombre: "Dar descuento fuera de promos", modulo: "Ventas", riesgo: "alto", roles: "Nadie", confirmacion: "—", fase: 0, fija: true, disponible: false, activo: false },
    { id: "precios", nombre: "Cambiar precios", modulo: "Productos", riesgo: "alto", roles: "Dueño y administrador", confirmacion: "Solo sugiere", fase: 2, fija: false, disponible: false, activo: false },
  ];

  it("el administrador apaga una herramienta; las fijas y las que no existen no tienen interruptor", async () => {
    mockApi.getPermisos.mockResolvedValue({ filas, puedeCambiar: true });
    mockApi.fijarPermiso.mockResolvedValue({ filas, puedeCambiar: true });
    conQuery(<QuePuedeHacer />);
    const interruptor = await screen.findByRole("switch", { name: "Pau con el equipo: Consultar stock y precios" });
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    expect(screen.getByText("Fijo POWIP")).toBeInTheDocument();
    expect(screen.getByText("Aún no disponible")).toBeInTheDocument();
    fireEvent.click(interruptor);
    await waitFor(() => expect(mockApi.fijarPermiso).toHaveBeenCalledWith("stock", false));
  });

  it("una vendedora ve los permisos con los interruptores bloqueados", async () => {
    mockApi.getPermisos.mockResolvedValue({ filas, puedeCambiar: false });
    conQuery(<QuePuedeHacer />);
    expect(await screen.findByRole("switch")).toBeDisabled();
    expect(screen.getByText("Solo el dueño o un administrador cambia estos permisos.")).toBeInTheDocument();
  });
});

describe("Historial de acciones", () => {
  const base = { cuando: "2026-12-17T15:00:00Z", porque: "Pedido en el chat", confirmo: "ana@tienda.pe", deshecho: null };
  it("muestra quién confirmó y solo ofrece deshacer lo que se puede", async () => {
    mockApi.getActividad.mockResolvedValue({
      esAdmin: true,
      actividad: [
        { ...base, id: "a1", que: "Apagó el permiso «Consultar stock»", sePuedeDeshacer: true, reversible: true },
        { ...base, id: "a2", que: "Compró créditos POWIP", sePuedeDeshacer: false, reversible: false },
        { ...base, id: "a3", que: "Borró una ficha", sePuedeDeshacer: false, reversible: true, deshecho: { por: "ana@tienda.pe", cuando: "2026-12-17T16:00:00Z" } },
      ],
    });
    mockApi.deshacerActividad.mockResolvedValue({ mensaje: "listo" });
    conQuery(<Historial />);
    expect(await screen.findAllByTestId("actividad")).toHaveLength(3);
    expect(screen.getAllByText("ana@tienda.pe").length).toBe(3);
    expect(screen.getAllByRole("button", { name: "Deshacer" })).toHaveLength(1);
    expect(screen.getByText("No se puede deshacer")).toBeInTheDocument();
    expect(screen.getByText("Deshecho")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    await waitFor(() => expect(mockApi.deshacerActividad).toHaveBeenCalledWith("a1"));
  });
});

describe("Pantalla de Pau", () => {
  it("quien no usa Pau no ve nada y no se pide ningún dato", () => {
    mockAcceso.mockReturnValue({ acceso: { permitido: false }, permitido: false, cargando: false });
    conQuery(<PauHub />);
    expect(screen.getByRole("alert")).toHaveTextContent("Tu cuenta no tiene acceso a Pau.");
    expect(mockApi.getResumen).not.toHaveBeenCalled();
  });

  it("si no se pudo preguntar el acceso no dice «sin acceso»: ofrece reintentar", () => {
    const reintentar = jest.fn();
    mockAcceso.mockReturnValue({ acceso: undefined, permitido: false, cargando: false, fallo: true, reintentar });
    conQuery(<PauHub />);
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos comprobar tu acceso a Pau");
    expect(screen.queryByText("Tu cuenta no tiene acceso a Pau.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(reintentar).toHaveBeenCalled();
  });

  it("quien usa Pau ve las seis pestañas, la de la URL abierta y el estado", async () => {
    mockAcceso.mockReturnValue({ acceso: { permitido: true }, permitido: true, cargando: false });
    mockApi.getResumen.mockResolvedValue({
      modo: { modo: "basica", origen: "ninguno", motivo: "sin_llave" },
      apagada: false,
      prueba: null,
      porcentaje: 0,
      aviso80: false,
      limiteDia: null,
      salud: 60,
      listo: 60,
      hechos: 6,
      total: 10,
      siguiente: null,
      aprendido: [],
      propuestas: 2,
      logrado: { preguntas: 5, pasos: 6, totalPasos: 10 },
      esAdmin: true,
      rol: "ADMINISTRADOR",
    });
    mockApi.getFichas.mockResolvedValue(fichas([]));
    conQuery(<PauHub />);
    const nav = screen.getByRole("navigation", { name: "Secciones de Pau" });
    expect(within(nav).getAllByRole("button")).toHaveLength(6);
    expect(within(nav).getByRole("button", { name: /Lo que Pau sabe/ })).toHaveAttribute("aria-current", "page");
    expect(await screen.findByText("Pau básica · sin IA")).toBeInTheDocument();
    expect(screen.getByText("Ana Pérez")).toBeInTheDocument();
    fireEvent.click(within(nav).getByRole("button", { name: "Historial de acciones" }));
    expect(mockReplace).toHaveBeenCalledWith("/pau?tab=historial", { scroll: false });
  });
});
