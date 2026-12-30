import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import SuggestionCard from "@/components/ventas-chat/SuggestionCard";
import type { ChatSuggestion } from "@/hooks/useChatSuggestion";

jest.mock("../SuggestionFacts", () => ({ __esModule: true, default: () => null }));
jest.mock("../SuggestionSourceBadge", () => ({ __esModule: true, default: () => null }));

const suggestion = (over: Partial<ChatSuggestion> = {}) =>
  ({
    text: "Para registrar tu pedido envíame tus datos",
    fromStep: true,
    step: 3,
    stepCount: 6,
    stepName: "Datos de envío",
    source: "script",
    objection: null,
    material: null,
    use: jest.fn(),
    drop: jest.fn(),
    ...over,
  }) as unknown as ChatSuggestion;

function setup(s: ChatSuggestion, compact: boolean) {
  const onFill = jest.fn();
  const onInsert = jest.fn();
  render(
    <SuggestionCard
      conversationId="c1"
      suggestion={s}
      compact={compact}
      text=""
      onFill={onFill}
      onEdit={jest.fn()}
      onInsert={onInsert}
    />,
  );
  return { onFill, onInsert };
}

describe("sugerencia en vista enfocada (mockup v19)", () => {
  it("va en una línea «Paso N: texto · Tab · Usar · Ver más» y Usar llena la caja sin enviar", () => {
    const s = suggestion();
    const { onFill } = setup(s, true);
    const card = screen.getByTestId("suggestion-card");
    expect(card).toHaveAttribute("data-compact", "true");
    expect(card).toHaveTextContent("Paso 4: Para registrar tu pedido envíame tus datos");
    expect(screen.getByText("Tab")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Usar" }));
    expect(onFill).toHaveBeenCalledWith("Para registrar tu pedido envíame tus datos");
    expect(s.use).toHaveBeenCalled();
  });

  it("«Ver más» abre la tarjeta completa y «Ver menos» la vuelve a cerrar", () => {
    setup(suggestion(), true);
    fireEvent.click(screen.getByRole("button", { name: "Ver más" }));
    expect(screen.getByText("Sugerencia · paso 4 de 6")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver menos" }));
    expect(screen.getByTestId("suggestion-card")).toHaveAttribute("data-compact", "true");
  });

  it("Revisión 3: el adjunto que acompaña la sugerencia se ve antes de «Usar»", () => {
    const material = { id: "m1", title: "Catálogo chompas", kind: "pdf", url: "https://x/c.pdf" };
    const { onInsert } = setup(suggestion({ material } as unknown as Partial<ChatSuggestion>), true);
    const chip = screen.getByTestId("suggestion-attachment");
    expect(chip).toHaveTextContent("Catálogo chompas");
    expect(chip).toHaveAttribute("title", "Enviar también: Catálogo chompas");
    // Va antes de «Usar» en la misma línea.
    const usar = screen.getByRole("button", { name: "Usar" });
    expect(chip.compareDocumentPosition(usar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(chip);
    expect(onInsert).toHaveBeenCalledWith("Catálogo chompas: https://x/c.pdf");
  });

  it("en vista completa queda la tarjeta de siempre", () => {
    setup(suggestion(), false);
    expect(screen.getByTestId("suggestion-card")).not.toHaveAttribute("data-compact");
    expect(screen.getByRole("button", { name: "Descartar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver menos" })).not.toBeInTheDocument();
  });
});
