import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";

import { PickupContactField } from "../PickupContactField";
import { pickupContactError, pickupContactForm, pickupContactPayload, type PickupContactForm } from "../pickupContact";

describe("persona que recoge", () => {
  it("envía solo lo que se llenó", () => {
    expect(pickupContactPayload(null)).toBeNull();
    expect(pickupContactPayload({ name: " ", documentNumber: "12345678", phoneNumber: "", receives: false })).toBeNull();
    expect(pickupContactPayload({ name: " Rosa ", documentNumber: "", phoneNumber: " 999888777 ", receives: false })).toEqual({ name: "Rosa", phoneNumber: "999888777" });
    expect(pickupContactPayload({ name: "Rosa", documentNumber: "", phoneNumber: "999888777", receives: true })).toEqual({ name: "Rosa", phoneNumber: "999888777", receives: true });
    expect(pickupContactForm({ name: "Rosa", documentNumber: null, phoneNumber: null })).toEqual({ name: "Rosa", documentNumber: "", phoneNumber: "", receives: false });
    expect(pickupContactForm(null)).toBeNull();
  });

  it("avisa lo que ms-ventas rechazaría", () => {
    const base = { name: "Rosa", documentNumber: "", phoneNumber: "", receives: false };
    expect(pickupContactError(null)).toBeNull();
    expect(pickupContactError(base)).toBeNull();
    expect(pickupContactError({ ...base, name: "" })).toMatch(/nombre/);
    expect(pickupContactError({ ...base, documentNumber: "12" })).toMatch(/DNI/);
    expect(pickupContactError({ ...base, phoneNumber: "abc" })).toMatch(/teléfono/);
    // Si recibe el segundo contacto, hace falta su teléfono; en agencia, además su DNI.
    expect(pickupContactError({ ...base, receives: true })).toMatch(/teléfono/);
    expect(pickupContactError({ ...base, receives: true, phoneNumber: "999888777" })).toBeNull();
    expect(pickupContactError({ ...base, receives: true, phoneNumber: "999888777" }, true)).toMatch(/DNI/);
  });

  it("los campos aparecen al marcar la casilla y Ventas elige quién recibe", () => {
    function Host() {
      const [value, setValue] = useState<PickupContactForm | null>(null);
      return <PickupContactField value={value} onChange={setValue} agency />;
    }
    render(<Host />);
    expect(screen.queryByLabelText(/Nombre del segundo contacto/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.change(screen.getByLabelText(/Nombre del segundo contacto/), { target: { value: "Rosa" } });
    expect(screen.getByLabelText(/Nombre del segundo contacto/)).toHaveValue("Rosa");
    expect(screen.getByRole("button", { name: "El titular" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "El segundo contacto" }));
    expect(screen.getByRole("button", { name: "El segundo contacto" })).toHaveAttribute("aria-pressed", "true");
  });
});
