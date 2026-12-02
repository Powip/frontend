/**
 * Tests: /metricas/superadmin era una segunda vista; ahora lleva a /superadmin/ingresos.
 */
import { redirect } from "next/navigation";
import Page from "../page";

jest.mock("next/navigation", () => ({ redirect: jest.fn() }));

it("redirige a Ingresos del superadmin", () => {
  Page();
  expect(redirect).toHaveBeenCalledWith("/superadmin/ingresos");
});
