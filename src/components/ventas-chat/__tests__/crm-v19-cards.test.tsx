import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import EmbudoAutoCard from "@/components/ventas-chat/EmbudoAutoCard";
import PermisosVentaCard from "@/components/ventas-chat/PermisosVentaCard";

jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
let mockAdmin = true;
jest.mock("@/hooks/useCrmMe", () => ({ useCrmMe: () => ({ isAdmin: mockAdmin, stores: [] }) }));

const save = jest.fn();
const reorder = jest.fn();
const stale = jest.fn();
const undo = jest.fn();
const savePerms = jest.fn();
const mut = (fn: jest.Mock) => ({ mutate: fn, isPending: false });
const cfg = {
  on: true, interesado: true, cotizado: false, link: true, pensando: true, pensando_hours: 4, count_phone_messages: false,
  lastStale: { at: "2026-12-29T10:00:00Z", count: 3 },
};
const perms = {
  role: "admin",
  permissions: [
    { key: "crm.chat.reassign", label: "Reasignar chats" },
    { key: "crm.discount.over_cap", label: "Descuento mayor al tope" },
  ],
  matrix: { supervisor: { "crm.chat.reassign": true, "crm.discount.over_cap": true }, agent: { "crm.chat.reassign": false, "crm.discount.over_cap": false } },
};
jest.mock("@/hooks/useCrmSaleProduct", () => ({
  useAutoStages: () => ({ data: cfg, isLoading: false, isError: false }),
  useAutoStagesActions: () => ({ save: mut(save), reorder: mut(reorder), stale: mut(stale), undo: mut(undo) }),
  useSalePermissions: () => ({ data: perms, isLoading: false, isError: false }),
  useSaveSalePermissions: () => mut(savePerms),
}));

beforeEach(() => {
  mockAdmin = true;
  [save, reorder, stale, undo, savePerms].forEach((f) => f.mockReset());
});

describe("El embudo se mueve solo (CRM v19, cap. 42)", () => {
  it("el administrador apaga una etapa, cambia horas y manda viejos a Perdido con confirmación", () => {
    render(<EmbudoAutoCard />);
    fireEvent.click(screen.getByRole("switch", { name: "Pasa a Interesado" }));
    expect(save).toHaveBeenLastCalledWith({ interesado: false }, expect.anything());
    const h = screen.getByLabelText("Horas sin respuesta");
    fireEvent.change(h, { target: { value: "60" } });
    fireEvent.blur(h);
    expect(save).toHaveBeenCalledTimes(1);
    fireEvent.change(h, { target: { value: "6" } });
    fireEvent.blur(h);
    expect(save).toHaveBeenLastCalledWith({ pensando_hours: 6 }, expect.anything());
    fireEvent.click(screen.getByRole("button", { name: "Chats viejos sin respuesta → Perdido" }));
    expect(stale).not.toHaveBeenCalled();
    const dlg = within(screen.getByRole("alertdialog"));
    expect(dlg.getByText(/vuelve a escribir/)).toBeInTheDocument();
    fireEvent.click(dlg.getByRole("button", { name: "Pasar a Perdido" }));
    expect(stale).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }));
    expect(undo).toHaveBeenCalled();
  });

  it("la vendedora lo ve sin poder cambiarlo ni ordenar", () => {
    mockAdmin = false;
    render(<EmbudoAutoCard />);
    expect(screen.getByRole("switch", { name: "El embudo se mueve solo" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Ordenar los chats ahora" })).toBeNull();
  });
});

describe("Permisos de venta por rol (CRM v19, cap. 47)", () => {
  it("Administrador fijo; marca la Asesora y guarda la matriz", () => {
    render(<PermisosVentaCard />);
    expect(screen.getByRole("checkbox", { name: "Administrador · Reasignar chats" })).toBeDisabled();
    const save = screen.getByRole("button", { name: "Guardar permisos" });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Asesora · Descuento mayor al tope" }));
    fireEvent.click(save);
    expect(savePerms).toHaveBeenCalledWith(
      { supervisor: perms.matrix.supervisor, agent: { "crm.chat.reassign": false, "crm.discount.over_cap": true } },
      expect.anything(),
    );
  });

  it("quien no es administrador solo lee", () => {
    mockAdmin = false;
    render(<PermisosVentaCard />);
    expect(screen.getByRole("checkbox", { name: "Asesora · Reasignar chats" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Guardar permisos" })).toBeNull();
  });
});
