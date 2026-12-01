import { render, screen } from "@testing-library/react";
import { ProductThumb } from "../CatalogBadges";

describe("ProductThumb", () => {
  it("carga la miniatura de Shopify a medida, no la foto original", () => {
    render(<ProductThumb src="https://cdn.shopify.com/polo.jpg?v=1" name="Polo" size={40} />);
    expect(screen.getByRole("img", { name: "Polo" })).toHaveAttribute("src", "https://cdn.shopify.com/polo.jpg?v=1&width=80");
  });
  it("sin foto muestra las iniciales", () => {
    render(<ProductThumb src={null} name="gorra" />);
    expect(screen.getByText("GO")).toBeInTheDocument();
  });
});
