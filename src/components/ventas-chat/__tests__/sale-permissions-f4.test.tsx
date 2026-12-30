import React from "react";
import { render, screen } from "@testing-library/react";
import type { SalePermissions } from "@/types/crmSaleProduct";
import { fichaTabLocked, saleCan, READ_ONLY_NOTICE } from "../salePermissions";
import { FichaTabBar } from "../ProductFichaTabs";
import { visibleCrmTabs, AJUSTES_TAB_HREF } from "@/app/comercial/ventas-chat/tabs";

/** Revisión F4/F5/F6: la pantalla respeta los permisos de venta y las pestañas no se cortan. */

const mockMe = { isAdmin: false, stores: [{ id: "s1", name: "KUNCA" }] };
jest.mock("@/hooks/useCrmMe", () => ({ useCrmMe: () => mockMe }));
const mockPerms: { data?: SalePermissions } = {};
jest.mock("@/hooks/useCrmSaleProduct", () => ({ useSalePermissions: () => ({ data: mockPerms.data }) }));
jest.mock("@/hooks/useCrmQuickReplies", () => ({
  useQuickReplies: () => ({ data: [] }),
  useQuickReplyActions: () => ({
    create: { mutate: jest.fn(), isPending: false },
    update: { mutate: jest.fn(), isPending: false },
    remove: { mutate: jest.fn(), isPending: false },
  }),
  useAttachableMaterials: () => ({ data: [] }),
}));
jest.mock("sonner", () => ({ toast: { info: jest.fn(), error: jest.fn(), success: jest.fn() } }));

import QuickRepliesDialog from "../QuickRepliesDialog";

const perms = (role: SalePermissions["role"], sup: Record<string, boolean> = {}, agent: Record<string, boolean> = {}): SalePermissions => ({
  role,
  permissions: [],
  matrix: { supervisor: sup, agent },
});

describe("saleCan", () => {
  it("el admin siempre puede, aunque no haya datos", () => {
    expect(saleCan(null, "crm.product.edit", true)).toBe(true);
    expect(saleCan(perms("admin"), "crm.product.edit")).toBe(true);
  });
  it("sin datos no se sabe: la pantalla no bloquea (null)", () => {
    expect(saleCan(null, "crm.qr.own")).toBeNull();
    expect(saleCan(undefined, "crm.qr.own")).toBeNull();
  });
  it("lee la matriz del rol", () => {
    const p = perms("supervisor", { "crm.pack.edit": true, "crm.product.edit": false });
    expect(saleCan(p, "crm.pack.edit")).toBe(true);
    expect(saleCan(p, "crm.product.edit")).toBe(false);
    expect(saleCan(p, "crm.data.export")).toBe(false);
  });
  it("un rol sin venta no puede", () => {
    expect(saleCan(perms(null as unknown as SalePermissions["role"]), "crm.qr.own")).toBe(false);
  });
});

describe("fichaTabLocked", () => {
  const agentNoEdit = perms("agent", {}, { "crm.product.edit": false });
  const agentEdit = perms("agent", {}, { "crm.product.edit": true });
  it("Guion y Ficha siguen siendo del admin", () => {
    expect(fichaTabLocked("guion", agentEdit, false)).toBe(true);
    expect(fichaTabLocked("ficha", agentEdit, false)).toBe(true);
    expect(fichaTabLocked("guion", null, true)).toBe(false);
  });
  it("Objeciones, Manual, Seguimiento y Cómo se reconoce piden «Editar productos en venta»", () => {
    for (const t of ["obj", "man", "rv", "disp"] as const) {
      expect(fichaTabLocked(t, agentNoEdit, false)).toBe(true);
      expect(fichaTabLocked(t, agentEdit, false)).toBe(false);
    }
  });
  it("las pestañas que ya tenían su control no se bloquean, y sin datos tampoco", () => {
    expect(fichaTabLocked("venta" as never, agentNoEdit, false)).toBe(false);
    expect(fichaTabLocked("obj", null, false)).toBe(false);
  });
});

describe("visibleCrmTabs con «Descargar la base de clientes»", () => {
  const hrefs = (o: Parameters<typeof visibleCrmTabs>[0]) => visibleCrmTabs(o).map((t) => t.href);
  it("sin el permiso, Ajustes sigue solo para el admin", () => {
    expect(hrefs({ isAdmin: false, pauPaid: false })).not.toContain(AJUSTES_TAB_HREF);
    expect(hrefs({ isAdmin: true, pauPaid: false })).toContain(AJUSTES_TAB_HREF);
  });
  it("con el permiso ve Ajustes y ninguna otra pantalla de admin", () => {
    const base = hrefs({ isAdmin: false, pauPaid: false });
    const withExport = hrefs({ isAdmin: false, pauPaid: false, canExport: true });
    expect(withExport.filter((h) => !base.includes(h))).toEqual([AJUSTES_TAB_HREF]);
  });
});

describe("Respuestas rápidas sin «Crear respuestas rápidas propias»", () => {
  afterEach(() => {
    mockPerms.data = undefined;
  });
  it("sin el permiso el formulario no deja llenar ni guardar", () => {
    mockPerms.data = perms("agent", {}, { "crm.qr.own": false });
    render(<QuickRepliesDialog open onClose={jest.fn()} storeId="s1" />);
    expect(screen.getByTestId("qr-readonly")).toHaveTextContent(READ_ONLY_NOTICE);
    expect(screen.getByRole("button", { name: /Guardar/ })).toBeDisabled();
  });
  it("con el permiso (o sin datos todavía) se puede crear como antes", () => {
    mockPerms.data = perms("agent", {}, { "crm.qr.own": true });
    const { unmount } = render(<QuickRepliesDialog open onClose={jest.fn()} storeId="s1" />);
    expect(screen.queryByTestId("qr-readonly")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Guardar/ })).not.toBeDisabled();
    unmount();
    mockPerms.data = undefined;
    render(<QuickRepliesDialog open onClose={jest.fn()} storeId="s1" />);
    expect(screen.queryByTestId("qr-readonly")).not.toBeInTheDocument();
  });
});

describe("F5: pestañas del producto", () => {
  it("bajan de línea en vez de cortarse con scroll escondido", () => {
    render(<FichaTabBar tab="guion" onTab={jest.fn()} />);
    const bar = screen.getByTestId("ficha-tabs");
    expect(bar.className).toContain("flex-wrap");
    expect(bar.outerHTML).not.toContain("overflow-x-auto");
    // Las 13 pestañas siguen ahí.
    expect(screen.getAllByRole("tab").length).toBeGreaterThanOrEqual(13);
  });
});
