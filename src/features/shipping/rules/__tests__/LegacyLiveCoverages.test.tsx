import { fireEvent, render, screen } from "@testing-library/react";
import LegacyLiveCoverages from "../LegacyLiveCoverages";

jest.mock("@/components/forms/StoreDeliverySettings", () => ({
  __esModule: true,
  default: (props: { storeId: string; initial: unknown[] }) => (
    <div data-testid="coverages">
      {props.storeId}: {props.initial.length}
    </div>
  ),
}));

const coverage = { id: "o1" } as never;
const stores = [
  { id: "s1", name: "Tienda Centro", coverages: [coverage, coverage] },
  { id: "s2", name: "Tienda Norte", coverages: [] },
];

describe("LegacyLiveCoverages", () => {
  it("arranca cerrada y muestra una sola tienda a la vez", () => {
    render(<LegacyLiveCoverages stores={stores} onSaved={jest.fn()} />);
    const toggle = screen.getByRole("button", { name: /Coberturas viejas de Live/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("coverages")).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByTestId("coverages")).toHaveLength(1);
    expect(screen.getByTestId("coverages")).toHaveTextContent("s1: 2");

    fireEvent.change(screen.getByLabelText("Tienda"), { target: { value: "s2" } });
    expect(screen.getByTestId("coverages")).toHaveTextContent("s2: 0");
    expect(screen.getByRole("option", { name: "Tienda Centro (2)" })).toBeInTheDocument();
  });

  it("con una sola tienda no pide elegir; sin tiendas no muestra nada", () => {
    const { container, rerender } = render(<LegacyLiveCoverages stores={[stores[0]]} onSaved={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Coberturas viejas de Live/ }));
    expect(screen.queryByLabelText("Tienda")).not.toBeInTheDocument();
    expect(screen.getByTestId("coverages")).toHaveTextContent("s1: 2");
    rerender(<LegacyLiveCoverages stores={[]} onSaved={jest.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
