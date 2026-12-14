/**
 * Tests: Campana (FEAT-37 T6-1) — el contador de avisos de la barra superior y su lista, la misma de «Qué atender hoy».
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { InsightsAlert } from "@/lib/superadmin/types";
import { Campana } from "../_components/armazon/Campana";

const mockAvisos: { avisos: InsightsAlert[]; cargando: boolean; incompleto: boolean; esperando: boolean } = {
  avisos: [],
  cargando: false,
  incompleto: false,
  esperando: false,
};
jest.mock("@/hooks/useAvisosPanel", () => ({ useAvisosPanel: () => mockAvisos }));

const aviso = (id: string, tone: InsightsAlert["tone"], text: string): InsightsAlert => ({
  id,
  tone,
  text,
  href: `/superadmin/${id}`,
  count: 1,
  amount: null,
});

beforeEach(() => {
  mockAvisos.avisos = [
    aviso("ingresos", "bad", "3 clientes con pagos vencidos"),
    aviso("altas", "warn", "2 altas fuera de plazo"),
    aviso("crm", "info", "Nuevo lead por WhatsApp"),
  ];
  mockAvisos.cargando = false;
  mockAvisos.incompleto = false;
  mockAvisos.esperando = false;
});

it("con 3 avisos el botón dice «Avisos (3)» y muestra el número", () => {
  render(<Campana />);

  const boton = screen.getByRole("button", { name: "Avisos (3)" });

  expect(boton).toHaveTextContent("3");
});

it("al abrir lista los 3 avisos como enlaces a su destino", () => {
  render(<Campana />);

  fireEvent.click(screen.getByRole("button", { name: "Avisos (3)" }));

  const panel = screen.getByRole("dialog", { name: "Avisos (3)" });
  expect(within(panel).getByText("Avisos (3)")).toBeInTheDocument();
  const enlaces = within(panel).getAllByRole("link");
  expect(enlaces.map((e) => e.getAttribute("href"))).toEqual(["/superadmin/ingresos", "/superadmin/altas", "/superadmin/crm"]);
  expect(enlaces[0]).toHaveTextContent("3 clientes con pagos vencidos");
});

it("cada aviso lleva el punto de su tono: rojo, ámbar y azul", () => {
  render(<Campana />);
  fireEvent.click(screen.getByRole("button", { name: "Avisos (3)" }));

  const puntos = screen.getAllByRole("link").map((e) => e.querySelector("[data-tono]")?.getAttribute("data-tono"));

  expect(puntos).toEqual(["bad", "warn", "info"]);
});

it("elegir un aviso cierra el panel", () => {
  render(<Campana />);
  fireEvent.click(screen.getByRole("button", { name: "Avisos (3)" }));

  fireEvent.click(screen.getByRole("link", { name: /2 altas fuera de plazo/ }));

  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("sin avisos dice «No hay nada para atender hoy» y no muestra número", () => {
  mockAvisos.avisos = [];
  render(<Campana />);

  const boton = screen.getByRole("button", { name: "Avisos (0)" });
  expect(boton).not.toHaveTextContent(/\d/);

  fireEvent.click(boton);

  expect(screen.getByText("No hay nada para atender hoy")).toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});

it("Escape y un clic afuera cierran el panel", () => {
  render(<Campana />);
  const boton = screen.getByRole("button", { name: "Avisos (3)" });

  fireEvent.click(boton);
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

  fireEvent.click(boton);
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  fireEvent.mouseDown(document.body);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("el botón dice si está abierto", () => {
  render(<Campana />);
  const boton = screen.getByRole("button", { name: "Avisos (3)" });
  expect(boton).toHaveAttribute("aria-expanded", "false");

  fireEvent.click(boton);

  expect(boton).toHaveAttribute("aria-expanded", "true");
});

it("el número se corta en 99+", () => {
  mockAvisos.avisos = Array.from({ length: 120 }, (_, i) => aviso(`a${i}`, "info", `Aviso ${i}`));
  render(<Campana />);

  expect(screen.getByRole("button", { name: "Avisos (120)" })).toHaveTextContent("99+");
});

// T6-1 (fix 1): una lista vacía que no pudo leer todo no es un «todo bien».
describe("cuando no se pudo leer todo", () => {
  it("sin avisos y con datos que no llegaron NO dice «No hay nada para atender hoy»", () => {
    mockAvisos.avisos = [];
    mockAvisos.incompleto = true;
    render(<Campana />);

    fireEvent.click(screen.getByRole("button", { name: "Avisos (0)" }));

    expect(screen.getByText("Sin avisos con los datos que llegaron")).toBeInTheDocument();
    expect(screen.getByText("No se pudieron leer todos los datos.")).toBeInTheDocument();
    expect(screen.queryByText("No hay nada para atender hoy")).not.toBeInTheDocument();
  });

  it("con avisos y datos que no llegaron muestra la lista y la advertencia", () => {
    mockAvisos.incompleto = true;
    render(<Campana />);

    fireEvent.click(screen.getByRole("button", { name: "Avisos (3)" }));

    expect(within(screen.getByRole("dialog")).getAllByRole("link")).toHaveLength(3);
    expect(screen.getByText("No se pudieron leer todos los datos.")).toBeInTheDocument();
  });

  it("con todo leído no hay advertencia", () => {
    render(<Campana />);

    fireEvent.click(screen.getByRole("button", { name: "Avisos (3)" }));

    expect(screen.queryByText("No se pudieron leer todos los datos.")).not.toBeInTheDocument();
  });

  it("mientras carga y no hay avisos dice que carga, no que no hay nada ni que no se pudo leer", () => {
    mockAvisos.avisos = [];
    mockAvisos.cargando = true;
    mockAvisos.esperando = true;
    render(<Campana />);

    fireEvent.click(screen.getByRole("button", { name: "Avisos (0)" }));

    expect(screen.getByText("Cargando avisos…")).toBeInTheDocument();
    expect(screen.queryByText("No hay nada para atender hoy")).not.toBeInTheDocument();
    expect(screen.queryByText(/No se pudieron leer/)).not.toBeInTheDocument();
  });

  it("esperando alguna consulta y sin avisos dice «Cargando avisos…» aunque insights ya haya respondido", () => {
    mockAvisos.avisos = [];
    mockAvisos.esperando = true;
    render(<Campana />);

    fireEvent.click(screen.getByRole("button", { name: "Avisos (0)" }));

    expect(screen.getByText("Cargando avisos…")).toBeInTheDocument();
    expect(screen.queryByText(/No se pudieron leer/)).not.toBeInTheDocument();
    expect(screen.queryByText("Sin avisos con los datos que llegaron")).not.toBeInTheDocument();
  });

  it("esperando alguna consulta y con avisos muestra la lista y una línea tenue, sin el rojo de «no se pudo leer»", () => {
    mockAvisos.esperando = true;
    render(<Campana />);

    fireEvent.click(screen.getByRole("button", { name: "Avisos (3)" }));

    expect(within(screen.getByRole("dialog")).getAllByRole("link")).toHaveLength(3);
    const linea = screen.getByText("Todavía cargando algunos datos");
    expect(linea).toBeInTheDocument();
    expect(linea).not.toHaveClass("text-pc-bad");
    expect(screen.queryByText(/No se pudieron leer/)).not.toBeInTheDocument();
  });

  it("ya sin esperar no queda la línea de «Todavía cargando»", () => {
    render(<Campana />);

    fireEvent.click(screen.getByRole("button", { name: "Avisos (3)" }));

    expect(screen.queryByText("Todavía cargando algunos datos")).not.toBeInTheDocument();
  });

  it("el contador del ícono sigue mostrando los avisos mientras espera", () => {
    mockAvisos.esperando = true;
    render(<Campana />);

    expect(screen.getByRole("button", { name: "Avisos (3)" })).toHaveTextContent("3");
  });
});
