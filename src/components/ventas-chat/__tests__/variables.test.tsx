import { render, screen } from "@testing-library/react";
import {
  DEFAULT_PAYMENT_METHODS_TEXT,
  HAND_PRICE_WARNING,
  chatPrice,
  objectionsForProduct,
  VARIABLES_HELP,
  fillVariables,
  hasHandPrice,
} from "../ContentLib";
import VariablesHint from "../VariablesHint";

describe("CRM v19 cap. 37: variables", () => {
  it("detecta montos escritos a mano", () => {
    expect(hasHandPrice("Hoy a S/125.30")).toBe(true);
    expect(hasHandPrice("PACK 3: S/ 199")).toBe(true);
    expect(hasHandPrice("Hoy a {precio}")).toBe(false);
    expect(hasHandPrice("")).toBe(false);
  });

  it("llena las variables con los datos del chat", () => {
    const r = fillVariables("Hola {nombre}, la {producto} está a {precio} (antes {precio_regular}). {pack}", {
      nombre: "Rosa",
      producto: "Chompa Ovejera",
      precio: 125.3,
      precioRegular: 159,
      pack: { name: "PACK 3", price: 199 },
    });
    expect(r.missingProduct).toBe(false);
    expect(r.text).toBe("Hola Rosa, la Chompa Ovejera está a S/ 125.30 (antes S/ 159.00). PACK 3 a S/ 199.00");
  });

  it("usa el precio de tienda si no hay precio de pauta", () => {
    expect(fillVariables("A {precio}", { producto: "X", precioRegular: 80 }).text).toBe("A S/ 80.00");
  });

  it("sin producto no se puede enviar", () => {
    const r = fillVariables("La {producto} a {precio}", { nombre: "Ana" });
    expect(r.missingProduct).toBe(true);
  });

  it("sin precio regular quita la frase entre paréntesis y el pack queda vacío", () => {
    const r = fillVariables("A {precio} (antes {precio_regular}). {pack}", { producto: "X", precio: 50 });
    expect(r.text.trim()).toBe("A S/ 50.00.");
  });

  it("{metodos_pago} sin lista usa el texto por defecto", () => {
    expect(fillVariables("{metodos_pago}", {}).text).toBe(DEFAULT_PAYMENT_METHODS_TEXT);
    expect(fillVariables("{metodos_pago}", { metodosPago: ["Yape", "Plin"] }).text).toBe("Yape\nPlin");
  });

  it("muestra la ayuda y el aviso no bloqueante", () => {
    const { rerender } = render(<VariablesHint text="Hoy a {precio}" />);
    expect(screen.getByText(VARIABLES_HELP)).toBeInTheDocument();
    expect(screen.queryByText(HAND_PRICE_WARNING)).toBeNull();
    rerender(<VariablesHint text="Hoy a S/ 99" />);
    expect(screen.getByRole("status")).toHaveTextContent(HAND_PRICE_WARNING);
  });
});

describe("CRM v19 cap. 33.4: precio de {precio}", () => {
  it("con pauta y promo va el menor; sin ninguno, el de tienda", () => {
    expect(chatPrice({ pauta: 125.3, promo: 99, tienda: 159 })).toBe(99);
    expect(chatPrice({ pauta: 89, promo: 99 })).toBe(89);
    expect(chatPrice({ tienda: 159 })).toBe(159);
    expect(chatPrice({})).toBeNull();
  });
});

describe("CRM v19 U.9: objeciones por producto en el chat", () => {
  it("primero las del producto, después las generales; nunca las de otro producto", () => {
    const list = [
      { name: "Envío", productId: null },
      { name: "Contiene", productId: "ACL" },
      { name: "Talla", productId: "POLO" },
    ];
    expect(objectionsForProduct(list, "acl").map((o) => o.name)).toEqual(["Contiene", "Envío"]);
    expect(objectionsForProduct(list, null).map((o) => o.name)).toEqual(["Envío"]);
  });
});
