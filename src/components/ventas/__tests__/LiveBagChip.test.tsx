import { render, screen } from "@testing-library/react";
import { LiveBagChip } from "../LiveBagChip";

describe("LiveBagChip (punto 18)", () => {
  it("muestra Acumulando con la fecha de envío", () => {
    render(<LiveBagChip liveBag={{ status: "OPEN", expiresAt: "2026-12-31T15:00:00.000Z" }} />);
    expect(screen.getByTestId("live-bag-chip")).toHaveTextContent("Acumulando");
    expect(screen.getByTestId("live-bag-chip")).toHaveTextContent("Se envía el 31 dic");
  });

  it("no sale con la bolsa cerrada ni sin bolsa", () => {
    const { rerender } = render(<LiveBagChip liveBag={{ status: "CLOSED", expiresAt: "2026-12-31T15:00:00.000Z" }} />);
    expect(screen.queryByTestId("live-bag-chip")).not.toBeInTheDocument();
    rerender(<LiveBagChip liveBag={null} />);
    expect(screen.queryByTestId("live-bag-chip")).not.toBeInTheDocument();
  });
});
