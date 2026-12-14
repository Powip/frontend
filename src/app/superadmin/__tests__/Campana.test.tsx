/**
 * Tests: Campana (FEAT-37 T6-1) — el contador de avisos de la barra superior y su lista, la misma de «Qué atender hoy».
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { InsightsAlert } from "@/lib/superadmin/types";
import { Campana } from "../_components/armazon/Campana";

const mockAvisos: { avisos: InsightsAlert[]; cargando: boolean } = { avisos: [], cargando: false };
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
