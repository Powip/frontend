import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { emptyAddressForm } from "../secondAddress";
import { SecondAddressField } from "../SecondAddressField";

beforeAll(() => {
  // jsdom no los trae y la lista desplegable los usa.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView ??= () => {};
});

it("la segunda dirección también ofrece «Chosica (Lurigancho)» y guarda «Chosica»", async () => {
  const onChange = jest.fn();
  const user = userEvent.setup();
  render(
    <SecondAddressField
      value={{ ...emptyAddressForm, department: "Lima", province: "Lima" }}
      onChange={onChange}
      secondChosen={false}
      onChosenChange={jest.fn()}
      agency={false}
    />,
  );
  await user.click(screen.getByText("Distrito (2.ª)"));
  await user.type(screen.getByPlaceholderText("Buscar distrito..."), "chosica");
  await user.click(screen.getByText("Chosica (Lurigancho)"));
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ district: "Chosica" }));
});
