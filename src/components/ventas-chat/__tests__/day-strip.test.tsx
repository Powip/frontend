import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import DayStrip from "@/components/ventas-chat/DayStrip";
import { initialFocused } from "@/components/ventas-chat/VistaContext";

jest.mock("@/services/crmViewPrefs", () => ({ getViewPrefs: jest.fn(), saveViewPrefs: jest.fn() }));
jest.mock("@/hooks/useCrmMe", () => ({ useCrmMe: () => ({ isSupervisor: false }) }));
jest.mock("@/hooks/useCrmTeam", () => ({
  useTeamDay: () => ({ data: { who: "u1", goal: 1000, count: 5, billed: 820, deposits: 30, pending: 605 } }),
}));
jest.mock("@/hooks/useCrmChat", () => ({ useInboxSummary: () => ({ data: { unanswered: 6, overSla: 0 } }) }));

describe("CRM v19 · 5.2 vista enfocada por defecto", () => {
  it("lo elegido manda; sin elegir, enfocada sobre 900 px", () => {
    expect(initialFocused(null, null, 1366)).toBe(true);
    expect(initialFocused(null, null, 390)).toBe(false);
    expect(initialFocused("full", null, 1366)).toBe(false);
    expect(initialFocused(null, "full", 1366)).toBe(false);
    expect(initialFocused("focus", "full", 390)).toBe(true);
  });
});

describe("CRM v19 · 5.3 franja «Ventas de hoy»", () => {
  it("una línea con ventas, meta, sin responder en rojo y Ver detalle", () => {
    const onDetail = jest.fn();
    const onIndicator = jest.fn();
    render(<DayStrip onDetail={onDetail} onIndicator={onIndicator} />);
    const s = screen.getByTestId("day-strip");
    expect(s).toHaveTextContent("Mi día");
    expect(s).toHaveTextContent("5 ventas");
    expect(s).toHaveTextContent("S/ 820 facturado");
    expect(s).toHaveTextContent("S/ 605 por cobrar");
    expect(s).toHaveTextContent("82 % de la meta");
    const sr = screen.getByRole("button", { name: "6 sin responder" });
    expect(sr.className).toMatch(/text-red-600/);
    expect(screen.getByRole("button", { name: "0 fuera de tiempo" }).className).not.toMatch(/orange/);
    fireEvent.click(sr);
    expect(onIndicator).toHaveBeenCalledWith("unanswered");
    fireEvent.click(screen.getByRole("button", { name: "Ver detalle" }));
    expect(onDetail).toHaveBeenCalled();
  });
});
