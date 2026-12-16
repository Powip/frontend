import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";

import { PickupContactField } from "../PickupContactField";
import { pickupContactError, pickupContactForm, pickupContactPayload, type PickupContactForm } from "../pickupContact";

describe("persona que recoge", () => {
  it("envía solo lo que se llenó", () => {
    expect(pickupContactPayload(null)).toBeNull();
    expect(pickupContactPayload({ name: " ", documentNumber: "12345678", phoneNumber: "" })).toBeNull();
    expect(pickupContactPayload({ name: " Rosa ", documentNumber: "", phoneNumber: " 999888777 " })).toEqual({ name: "Rosa", phoneNumber: "999888777" });
    expect(pickupContactForm({ name: "Rosa", documentNumber: null, phoneNumber: null })).toEqual({ name: "Rosa", documentNumber: "", phoneNumber: "" });
    expect(pickupContactForm(null)).toBeNull();
  });

  it("avisa lo que ms-ventas rechazaría", () => {
    const base = { name: "Rosa", documentNumber: "", phoneNumber: "" };
    expect(pickupContactError(null)).toBeNull();
    expect(pickupContactError(base)).toBeNull();
    expect(pickupContactError({ ...base, name: "" })).toMatch(/nombre/);
    expect(pickupContactError({ ...base, documentNumber: "12" })).toMatch(/DNI/);
    expect(pickupContactError({ ...base, phoneNumber: "abc" })).toMatch(/teléfono/);
  });

  it("los campos aparecen al marcar la casilla y aclara lo de Shalom", () => {
    function Host() {
      const [value, setValue] = useState<PickupContactForm | null>(null);
      return <PickupContactField value={value} onChange={setValue} shalom />;
    }
    render(<Host />);
    expect(screen.queryByLabelText(/Nombre de quien recoge/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.change(screen.getByLabelText(/Nombre de quien recoge/), { target: { value: "Rosa" } });
    expect(screen.getByLabelText(/Nombre de quien recoge/)).toHaveValue("Rosa");
    expect(screen.getByText(/a nombre del titular/)).toBeInTheDocument();
  });
});
