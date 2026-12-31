import { render, screen } from "@testing-library/react";
import { CrmNavCount } from "../CrmNavCounts";

jest.mock("@/hooks/useCrmChat", () => ({
  useInboxSummary: () => ({ data: { unanswered: 7 } }),
}));
jest.mock("@/hooks/useCrmRompeVisto", () => ({
  useRompeVistos: () => ({ data: { kpis: { dueNow: 3 } } }),
}));

describe("contadores del menú del CRM (cap. 5.1)", () => {
  it("Bandeja muestra los sin responder", () => {
    render(<CrmNavCount href="/comercial/ventas-chat/bandeja" />);
    expect(screen.getByLabelText("7 sin responder")).toHaveTextContent("7");
  });

  it("Rompe vistos muestra en rojo los que toca enviar ahora", () => {
    render(<CrmNavCount href="/comercial/ventas-chat/rompe-vistos" />);
    const el = screen.getByLabelText("3 toca enviar ahora");
    expect(el.className).toContain("bg-red-600");
  });

  it("otras pantallas no llevan contador", () => {
    const { container } = render(<CrmNavCount href="/comercial/ventas-chat/agenda" />);
    expect(container).toBeEmptyDOMElement();
  });
});
