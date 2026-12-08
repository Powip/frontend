import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { LiquidationOverview } from "@/services/courierLiquidationsService";
import { cardSelection, cardTotal } from "../cardFilter";
import { courierKind, courierWho } from "../CourierProCard";
import { guidesWorkbookSpec } from "../liquidationExports";
import { LiquidacionesCourierView } from "../LiquidacionesCourierView";
import { soles } from "../liquidationFormat";
import { courier, guide, overview } from "./fixtures";

const getLiquidationOverview = jest.fn();
jest.mock("@/services/courierLiquidationsService", () => ({
  ...jest.requireActual("@/services/courierLiquidationsService"),
  getLiquidationOverview: (...args: unknown[]) => getLiquidationOverview(...args),
}));
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ auth: { company: { id: "company-1", name: "Mi Tienda" }, user: { id: "u1" } } }) }));
jest.mock("@/hooks/usePdfDownload", () => ({ usePdfDownload: () => jest.fn(), useReportAuthor: () => "Tester" }));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }), useSearchParams: () => new URLSearchParams() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

beforeAll(() => {
  Element.prototype.scrollIntoView = jest.fn();
});

const first = guide({ saldo: 100.1 });
const second = guide({ guideId: "g2", guideNumber: "GU-002", saldo: 200.2 });
// Guía de antes del período: solo aparece al tocar un monto que la incluye.
const old = guide({ guideId: "g3", guideNumber: "GU-VIEJA", saldo: 0, status: "liquidado" });

function data(): LiquidationOverview {
  const base = overview([first, second], [courier({ codPendiente: 100.1, detalle: { codPendiente: [{ guideId: "g1", amount: 100.1 }], enAgencia: [], fletePorPagar: [] } })]);
  return {
    ...base,
    otherGuides: [old],
    kpis: {
      ...base.kpis,
      codPendiente: { amount: 300.3, guides: 2, couriers: 1, detalle: [{ guideId: "g1", amount: 100.1 }, { guideId: "g2", amount: 200.2 }] },
      liquidadoMes: { amount: 40, guides: 1, month: "2026-12", detalle: [{ guideId: "g3", amount: 40 }] },
      vencido: { amount: 0, guides: 0, maxDays: 0, detalle: [] },
    },
  };
}

function renderView(result: LiquidationOverview) {
  getLiquidationOverview.mockResolvedValue(result);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return render(<LiquidacionesCourierView companyId="company-1" />, { wrapper });
}
const card = (name: RegExp) => screen.getByRole("button", { name });
const banner = () => screen.getByRole("status", { name: "Filtro por tarjeta" });

it("tocar una tarjeta deja solo las guías que la forman y tocarla de nuevo lo quita", async () => {
  const user = userEvent.setup();
  renderView(data());
  await screen.findByText("GU-001");
  expect(screen.queryByText("GU-VIEJA")).not.toBeInTheDocument();

  await user.click(card(/^Liquidado este mes/));
  expect(screen.getByText("GU-VIEJA")).toBeInTheDocument();
  expect(screen.queryByText("GU-001")).not.toBeInTheDocument();
  expect(within(banner()).getByText(soles(40))).toBeInTheDocument();

  await user.click(card(/^Liquidado este mes/));
  expect(screen.getByText("GU-001")).toBeInTheDocument();
  expect(screen.queryByText("GU-VIEJA")).not.toBeInTheDocument();
});

it("el total del filtro es la suma de las guías visibles y «Quitar filtro» vuelve a la tabla de siempre", async () => {
  const user = userEvent.setup();
  renderView(data());
  await screen.findByText("GU-001");

  await user.click(card(/^COD pendiente/));
  expect(within(banner()).getByText(soles(300.3))).toBeInTheDocument();
  expect(card(/^COD pendiente/)).toHaveAttribute("aria-pressed", "true");

  await user.type(screen.getByRole("textbox", { name: "Buscar guía o courier" }), "GU-002");
  expect(within(banner()).getByText(soles(200.2))).toBeInTheDocument();

  await user.click(within(banner()).getByRole("button", { name: "Quitar filtro" }));
  expect(screen.queryByRole("status", { name: "Filtro por tarjeta" })).not.toBeInTheDocument();
});

it("el monto de la tarjeta de un courier filtra sus guías", async () => {
  const user = userEvent.setup();
  renderView(data());
  await screen.findByText("GU-001");

  await user.click(card(/COD pend\.$/));
  expect(screen.getByText("GU-001")).toBeInTheDocument();
  expect(screen.queryByText("GU-002")).not.toBeInTheDocument();
  expect(banner()).toHaveTextContent("COD pendiente ·");
});

it("una tarjeta en cero deja la tabla vacía", async () => {
  const user = userEvent.setup();
  renderView(data());
  await screen.findByText("GU-001");

  await user.click(card(/^Vencido/));
  expect(screen.queryByText("GU-001")).not.toBeInTheDocument();
  expect(banner()).toHaveTextContent("0 guías");
});

it("con un ms-courier sin detalle las tarjetas solo informan, con su fórmula", async () => {
  renderView(overview([first]));
  await screen.findByText("GU-001");

  expect(screen.queryByRole("button", { name: /^COD pendiente/ })).not.toBeInTheDocument();
  expect(screen.getByText("Saldo de las guías que pasaron su plazo de pago")).toBeInTheDocument();
});

it("el Excel lleva la columna de la tarjeta y suma su monto", () => {
  const selection = cardSelection(data(), { kind: "kpi", kpi: "codPendiente" });
  const spec = guidesWorkbookSpec([first, second], [], "Tester", { card: selection });
  const sheet = spec.sheets[0];

  expect(sheet.columns.at(-1)).toMatchObject({ header: "COD pendiente", key: "tarjeta" });
  expect(sheet.rows.map((r) => r.tarjeta)).toEqual([100.1, 200.2]);
  expect(selection && cardTotal(selection, ["g1", "g2"])).toBe(300.3);
});

it("MERCourier y Dinsides son empresas courier, no motorizados independientes", () => {
  for (const name of ["MERCourier", "Mer Courier", "Dinsides"]) expect(courierKind(name).label).toBe("Empresa courier");
  expect(courierKind("Motorizado Propio").label).toBe("Independiente");
});

it("una guía sin courier no se presenta como un motorizado llamado «Sin courier»", () => {
  expect(courierKind("Sin courier").label).toBe("Sin courier asignado");
  expect(courierWho("Sin courier")).toBe("el courier");
  expect(courierWho("Olva Courier")).toBe("Olva Courier");
});

it("un rango al revés avisa y no deja exportar montos de otro período", async () => {
  const user = userEvent.setup();
  renderView(overview([first]));
  await screen.findByText("GU-001");

  await user.click(screen.getByRole("button", { name: "Personalizado" }));
  fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "2000-01-01" } });

  expect(screen.getByRole("alert")).toHaveTextContent("«Desde» igual o anterior a «Hasta»");
  expect(screen.getByRole("button", { name: /Exportar Excel/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: "PDF" })).toBeDisabled();
});

it("la pestaña Incobrables no desaparece mientras está elegida, aunque quede en cero", async () => {
  const user = userEvent.setup();
  renderView(overview([guide({ status: "incobrable" })]));
  await screen.findByText("GU-001");
  await user.click(screen.getByRole("button", { name: /^Incobrables/ }));

  await user.type(screen.getByRole("textbox", { name: "Buscar guía o courier" }), "zzz");
  expect(screen.getByRole("button", { name: /^Incobrables 0/ })).toBeInTheDocument();
});
