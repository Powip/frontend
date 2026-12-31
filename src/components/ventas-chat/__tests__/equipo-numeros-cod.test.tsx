import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { CodCard, NumerosCard, contextRulesFrom } from "@/components/ventas-chat/EquipoReglasCards";
import type { CrmSettings } from "@/types/crmTeam";

const mutate = jest.fn();
jest.mock("@/hooks/useCrmTeam", () => ({
  useUpdateCrmSettings: () => ({ mutate, isPending: false, isError: false }),
}));

const settings = {} as CrmSettings;

beforeEach(() => mutate.mockReset());

describe("Equipo y colas: tarjetas del mockup v19", () => {
  it("por defecto: número propio va a ella en 2 min y el adelanto COD por Pau apagado", () => {
    const r = contextRulesFrom(settings);
    expect(r.numeros).toEqual({ propio: "ella", min: 2 });
    expect(r.cod).toEqual({ pau: false, horas: 2, duda: true });
  });

  it("Números propios guarda solo su grupo", () => {
    render(<NumerosCard settings={settings} />);
    expect(screen.getByText("Números propios de vendedora")).toBeInTheDocument();
    expect(screen.getByText("Igual que la tienda")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Los chats que llegan al número de una vendedora"), { target: { value: "reparto" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(mutate).toHaveBeenCalledWith({ contextRules: { numeros: { propio: "reparto", min: 2 } } });
    expect(screen.getByTestId("numeros-note")).toHaveTextContent("pasa a la siguiente vendedora del reparto");
  });

  it("Confirmación COD muestra el aviso honesto y guarda horas", () => {
    render(<CodCard settings={settings} />);
    expect(screen.getByRole("switch", { name: /Pau pide el adelanto/ })).not.toBeChecked();
    expect(screen.getByTestId("cod-note")).toHaveTextContent("Apagado por defecto");
    expect(screen.getByTestId("cod-note")).toHaveTextContent("mensajes reales al cliente");
    const h = screen.getByLabelText("Si no paga en");
    fireEvent.change(h, { target: { value: "5" } });
    fireEvent.blur(h);
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(mutate).toHaveBeenCalledWith({ contextRules: { cod: { pau: false, horas: 5, duda: true } } });
  });
});
