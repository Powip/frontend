/**
 * Tests: Resumen del superadmin — tarjetas con los valores de control y «Qué atender hoy». Desde T5-1 los avisos llegan
 * armados en `alerts` de `admin/insights`; el navegador solo suma el de servicios caídos. Cuándo sale cada aviso se
 * prueba en ms-subscription. Datos inventados con los totales de control de tanda-1-diseno §4.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { AdminInsights, AdminOverview, InsightsAlert } from "@/lib/superadmin/types";
import { ResumenView } from "../_components/ResumenView";
import { colaActivacion, filaActivacion } from "./fixtures/activacion";
import { consultaCaida, consultaCargando, insights } from "./fixtures/insights";

const ok = <T,>(data: T) => ({ data, isPending: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });

const mes = (month: string, over: Partial<AdminOverview["months"][number]> = {}) => ({
  month,
  collectedPlan: 0,
  collectedOther: 0,
  customers: 0,
  newCustomers: 0,
  newAmount: 0,
  renewed: 0,
  renewedAmount: 0,
  returned: 0,
  returnedAmount: 0,
  lost: 0,
  lostAmount: 0,
  failed: 0,
  failedAmount: 0,
  closingMrr: 0,
  closingCustomers: 0,
  openingMrr: 0,
  newMrr: 0,
  returnedMrr: 0,
  expansionMrr: 0,
  expansionCount: 0,
  contractionMrr: 0,
  contractionCount: 0,
  churnMrr: 0,
  nrr: null,
  unbilledChange: null,
  ...over,
});

const overview: AdminOverview = {
  generatedAt: "2026-12-02T15:00:00Z",
  today: "2026-12-02",
  mrr: { total: 2917, plans: 2231, addOns: 656, extraRuc: 30 },
  payingCustomers: 19,
  payingByGateway: [],
  byPlan: [],
  overdue: { customers: 2, amount: 257 },
  comparable: { today: 2887, previousClose: 2887 },
  collected: { month: "2026-12", plan: 15, proration: 0, extraRuc: 0, total: 15 },
  projection: { collected: 15, automatic: 2315, manualToCollect: 413, renewalOff: 159, total: 2330 },
  expiring: [],
  months: [
    mes("2026-09"),
    mes("2026-10", { newCustomers: 17, closingMrr: 2680, closingCustomers: 17, lost: 1 }),
    mes("2026-11", { newCustomers: 9, renewed: 10, lost: 5, lostAmount: 934, closingMrr: 2887, closingCustomers: 19 }),
    mes("2026-12", { closingMrr: 2887, closingCustomers: 19 }),
  ],
  goals: { mrr: 15000, customers: 100 },
  byAddOn: [],
  addOnCatalog: [],
  arr: 35004,
  nrr3m: null,
};

const MORA: InsightsAlert = { id: "mora", tone: "bad", text: "2 en mora · S/ 257", href: "/superadmin/clientes?filtro=mora", count: 2, amount: 257 };
const RIESGO: InsightsAlert = {
  id: "en-riesgo",
  tone: "warn",
  text: "1 cliente que paga está en riesgo · S/ 99 de MRR",
  href: "/superadmin/clientes?filtro=en-riesgo",
  count: 1,
  amount: 99,
};
const SUNAT: InsightsAlert = { id: "sunat-rechazados", tone: "bad", text: "SUNAT: 2 rechazados en 24 h", href: "/superadmin/integraciones#servicios", count: 2, amount: null };

const cargando = () => ({ data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() });
const serviciosOk = (estados: string[] = []) =>
  ok({ generadoEn: "2026-12-02T15:00:00.000Z", servicios: estados.map((estado, i) => ({ id: `s${i}`, nombre: `s${i}`, estado, ms: null })) });

const mockHooks: Record<string, unknown> = {};
jest.mock("@/hooks/useSuperadminData", () => ({
  useAdminOverview: () => mockHooks.overview,
  useAdminInsights: () => mockHooks.insights,
  useServicios: () => mockHooks.servicios,
  useActivacion: () => mockHooks.activacion,
}));

const conInsights = (over: Partial<AdminInsights>) => {
  mockHooks.insights = ok(insights(over));
};

const pintar = () =>
  render(
    <TooltipProvider>
      <ResumenView />
    </TooltipProvider>,
  );
const lista = () => screen.getByRole("region", { name: "Qué atender hoy" });

beforeEach(() => {
  mockHooks.overview = ok(overview);
  conInsights({ alerts: [MORA] });
  mockHooks.servicios = serviciosOk(["ok"]);
  mockHooks.activacion = ok(colaActivacion([], { outOfTime: 0 }));
});

it("las tarjetas muestran los valores de control", () => {
  pintar();
  const mrr = screen.getByRole("region", { name: "MRR" });
  expect(within(mrr).getByText("S/ 2,917")).toBeInTheDocument();
  expect(within(mrr).getByText(/= cierre nov/)).toBeInTheDocument();
  expect(within(mrr).getByText("19%")).toBeInTheDocument();
  expect(within(screen.getByRole("region", { name: "Clientes que pagan" })).getByText("19")).toBeInTheDocument();
  const mora = screen.getByRole("region", { name: "En mora" });
  expect(within(mora).getByText("2")).toBeInTheDocument();
  expect(within(mora).getByText("S/ 257")).toBeInTheDocument();
  const bajas = screen.getByRole("region", { name: "Bajas de noviembre" });
  expect(within(bajas).getByText("5")).toBeInTheDocument();
  expect(within(screen.getByRole("region", { name: "Cobrado en diciembre" })).getByText(/proyección S\/ 2,330/)).toBeInTheDocument();
});

it.each([
  ["Cobrado en diciembre", "cobros automáticos (Flow y Shopify) que vencen en lo que queda del mes"],
  ["Clientes que pagan", "Clientes con una suscripción de Flow, Shopify o manual pagada y vigente, o con el cobro automático en curso"],
])("la definición de «%s» incluye a Shopify", async (tarjeta, texto) => {
  pintar();
  const boton = within(screen.getByRole("region", { name: tarjeta })).getByRole("button", { name: `Qué significa ${tarjeta}` });
  fireEvent.focus(boton);

  const definicion = (await screen.findAllByText(new RegExp(texto.replace(/[()]/g, "\\$&"))))[0];
  expect(definicion).toBeInTheDocument();
  expect(definicion.textContent).not.toMatch(/cobros automáticos de Flow|cobro de Flow en curso|suscripción de Flow o manual/);
});

describe("«Qué atender hoy»", () => {
  it("pinta los avisos del backend en su orden, con su texto y su enlace", () => {
    conInsights({ alerts: [SUNAT, MORA, RIESGO] });
    pintar();
    const items = within(lista()).getAllByRole("listitem");
    expect(items.map((i) => i.textContent?.replace("Ver →", ""))).toEqual([
      "SUNAT: 2 rechazados en 24 h",
      "2 en mora · S/ 257",
      "1 cliente que paga está en riesgo · S/ 99 de MRR",
    ]);
    expect(within(lista()).getByRole("link", { name: "Ver: 2 en mora · S/ 257" })).toHaveAttribute("href", "/superadmin/clientes?filtro=mora");
    expect(within(lista()).getByRole("link", { name: "Ver: 1 cliente que paga está en riesgo · S/ 99 de MRR" })).toHaveAttribute(
      "href",
      "/superadmin/clientes?filtro=en-riesgo",
    );
  });

  it("el punto de color sigue el tono del aviso", () => {
    conInsights({ alerts: [MORA, RIESGO, { ...MORA, id: "registrados", tone: "info", text: "3 registrados sin pagar" }] });
    pintar();
    const puntos = within(lista())
      .getAllByRole("listitem")
      .map((i) => i.querySelector("span[aria-hidden]")?.className ?? "");
    expect(puntos[0]).toContain("bg-pc-bad");
    expect(puntos[1]).toContain("bg-pc-warn");
    expect(puntos[2]).toContain("bg-pc-info");
  });

  it("suma primero «N servicios no responden» (de la ruta del servidor), con su enlace; «lento» no es una caída", () => {
    conInsights({ alerts: [SUNAT, MORA] });
    mockHooks.servicios = serviciosOk(["caido", "ok", "lento", "caido"]);
    pintar();
    const items = within(lista()).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("2 servicios no responden");
    expect(items[1]).toHaveTextContent("SUNAT: 2 rechazados en 24 h");
    expect(within(lista()).getByRole("link", { name: "Ver: 2 servicios no responden" })).toHaveAttribute("href", "/superadmin/integraciones#servicios");
  });

  it("un solo servicio caído va en singular", () => {
    mockHooks.servicios = serviciosOk(["caido"]);
    pintar();
    expect(within(lista()).getByText("1 servicio no responde")).toBeInTheDocument();
  });

  it("sin nada pendiente lo dice", () => {
    conInsights({ alerts: [] });
    pintar();
    expect(within(lista()).getByText("Nada pendiente")).toBeInTheDocument();
    expect(within(lista()).queryByText(/No se pudo leer/)).not.toBeInTheDocument();
  });

  it("mientras insights carga muestra el esqueleto, sin un «cargando» por aviso", () => {
    mockHooks.insights = consultaCargando();
    pintar();
    expect(within(lista()).getByRole("status", { name: "Cargando avisos" })).toBeInTheDocument();
    expect(within(lista()).queryByText("Nada pendiente")).not.toBeInTheDocument();
    // Las tarjetas no esperan a insights.
    expect(screen.getByRole("region", { name: "MRR" })).toBeInTheDocument();
  });

  it("los servicios que cargan no frenan los avisos; sin avisos, «Nada pendiente» espera su respuesta", () => {
    mockHooks.servicios = cargando();
    const vista = pintar();
    expect(within(lista()).getByText("2 en mora · S/ 257")).toBeInTheDocument();
    vista.unmount();

    conInsights({ alerts: [] });
    pintar();
    expect(within(lista()).getByRole("status", { name: "Cargando avisos" })).toBeInTheDocument();
    expect(within(lista()).queryByText("Nada pendiente")).not.toBeInTheDocument();
  });

  it("si suscripciones (overview) no responde, solo cae su bloque y los avisos salen", () => {
    mockHooks.overview = consultaCaida(404);
    pintar();
    expect(screen.getByText("No se pudo leer suscripciones")).toBeInTheDocument();
    expect(within(lista()).getByText("2 en mora · S/ 257")).toBeInTheDocument();
  });
});

describe("T5-3: altas fuera de plazo", () => {
  it("con `outOfTime` sale «N altas fuera de plazo» después de los rojos, con enlace a Altas filtrada", () => {
    conInsights({ alerts: [SUNAT, MORA, RIESGO] });
    mockHooks.activacion = ok(colaActivacion([filaActivacion()], { outOfTime: 3 }));
    pintar();
    const items = within(lista()).getAllByRole("listitem");
    expect(items.map((i) => i.textContent?.replace("Ver →", ""))).toEqual([
      "SUNAT: 2 rechazados en 24 h",
      "2 en mora · S/ 257",
      "3 altas fuera de plazo",
      "1 cliente que paga está en riesgo · S/ 99 de MRR",
    ]);
    expect(within(lista()).getByRole("link", { name: "Ver: 3 altas fuera de plazo" })).toHaveAttribute(
      "href",
      "/superadmin/altas?filtro=fuera-de-plazo",
    );
    expect(items[2].querySelector("span[aria-hidden]")?.className).toContain("bg-pc-warn");
  });

  it("una sola va en singular; con 0 no sale", () => {
    mockHooks.activacion = ok(colaActivacion([], { outOfTime: 1 }));
    const vista = pintar();
    expect(within(lista()).getByText("1 alta fuera de plazo")).toBeInTheDocument();
    vista.unmount();
    mockHooks.activacion = ok(colaActivacion([], { outOfTime: 0 }));
    pintar();
    expect(within(lista()).queryByText(/fuera de plazo/)).not.toBeInTheDocument();
  });

  it("si la cola no responde se dice y se reintenta; los demás avisos salen", () => {
    const refetch = jest.fn();
    mockHooks.activacion = { ...consultaCaida(503), refetch };
    pintar();
    expect(within(lista()).getByText("2 en mora · S/ 257")).toBeInTheDocument();
    const nota = within(lista()).getByText(/No se pudo leer la cola de Activación: el aviso de altas fuera de plazo no se muestra/);
    fireEvent.click(within(nota.closest("li") as HTMLElement).getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("sin otros avisos, «Nada pendiente» espera a la cola", () => {
    conInsights({ alerts: [] });
    mockHooks.activacion = cargando();
    pintar();
    expect(within(lista()).getByRole("status", { name: "Cargando avisos" })).toBeInTheDocument();
  });
});

describe("lo que no llegó se dice, y nunca «Nada pendiente»", () => {
  it("si falla la lectura de servicios, los avisos del backend salen y no se inventa uno de servicios", () => {
    const caida = consultaCaida(503);
    mockHooks.servicios = caida;
    pintar();
    expect(within(lista()).getByText("2 en mora · S/ 257")).toBeInTheDocument();
    expect(within(lista()).queryByText(/no responde/)).not.toBeInTheDocument();
    expect(within(lista()).getByText("No se pudo leer servicios de Powip: los avisos que dependen de eso no se muestran.")).toBeInTheDocument();
    fireEvent.click(within(lista()).getByRole("button", { name: "Reintentar" }));
    expect(caida.refetch).toHaveBeenCalledTimes(1);
  });

  it("serviciosCaidoNoDiceNadaPendiente: sin otros avisos dice «Sin avisos con los datos que llegaron»", () => {
    conInsights({ alerts: [] });
    mockHooks.servicios = consultaCaida(503);
    pintar();
    expect(within(lista()).queryByText("Nada pendiente")).not.toBeInTheDocument();
    expect(within(lista()).getByText("Sin avisos con los datos que llegaron")).toBeInTheDocument();
  });

  it("sin permiso para leer los servicios se dice, sin ofrecer reintentar", () => {
    conInsights({ alerts: [] });
    mockHooks.servicios = consultaCaida(403);
    pintar();
    expect(within(lista()).getByText("Tu cuenta no tiene permiso para ver servicios de Powip: los avisos que dependen de eso no se muestran.")).toBeInTheDocument();
    expect(within(lista()).queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    expect(within(lista()).queryByText("Nada pendiente")).not.toBeInTheDocument();
  });

  it("si insights falla, se dice y se puede reintentar; el aviso de servicios sale igual", () => {
    const caida = consultaCaida(500);
    mockHooks.insights = caida;
    mockHooks.servicios = serviciosOk(["caido"]);
    pintar();
    expect(within(lista()).getByText("1 servicio no responde")).toBeInTheDocument();
    expect(within(lista()).getByText("No se pudo leer clientes y suscripciones: los avisos que dependen de eso no se muestran.")).toBeInTheDocument();
    fireEvent.click(within(lista()).getByRole("button", { name: "Reintentar" }));
    expect(caida.refetch).toHaveBeenCalledTimes(1);
  });

  it("sin permiso para insights se dice sin reintentar", () => {
    mockHooks.insights = consultaCaida(403);
    pintar();
    expect(within(lista()).getByText(/Tu cuenta no tiene permiso para ver clientes y suscripciones/)).toBeInTheDocument();
    expect(within(lista()).queryByText("Nada pendiente")).not.toBeInTheDocument();
  });

  it.each([
    ["users", "No se pudo leer usuarios: los avisos que dependen de eso no se muestran.", true],
    ["usage", "No se pudo leer uso: los avisos que dependen de eso no se muestran.", true],
    ["companies", "No se pudo leer empresas: los avisos que dependen de eso no se muestran.", false],
    ["subscriptions", "No se pudo leer suscripciones: los avisos que dependen de eso no se muestran.", false],
    ["sunatProblems", "No se pudo leer problemas de SUNAT: los avisos que dependen de eso no se muestran.", false],
    ["integrations", "No se pudo leer integraciones: los avisos que dependen de eso no se muestran.", false],
    ["sunat", "No se pudo leer comprobantes de SUNAT: el aviso de riesgo cuenta sin esa regla.", false],
  ] as const)("una fuente «%s» en ERROR se dice con lo que se pierde", (fuente, texto, notaRiesgo) => {
    conInsights({ alerts: [RIESGO], sources: { ...insights().sources, [fuente]: "ERROR" } });
    pintar();
    expect(within(lista()).getByText(RIESGO.text)).toBeInTheDocument();
    expect(within(lista()).getByText(texto)).toBeInTheDocument();
    if (notaRiesgo) expect(within(lista()).getByText("El aviso de riesgo cuenta sin esa regla.")).toBeInTheDocument();
    else expect(within(lista()).queryByText("El aviso de riesgo cuenta sin esa regla.")).not.toBeInTheDocument();
  });

  it("«Reintentar» de una fuente en ERROR vuelve a pedir insights", () => {
    conInsights({ alerts: [], sources: { ...insights().sources, usage: "ERROR" } });
    pintar();
    expect(within(lista()).getByText("Sin avisos con los datos que llegaron")).toBeInTheDocument();
    fireEvent.click(within(lista()).getByRole("button", { name: "Reintentar" }));
    expect((mockHooks.insights as { refetch: jest.Mock }).refetch).toHaveBeenCalledTimes(1);
  });

  it("con todo leído no se escribe ninguna nota", () => {
    conInsights({ alerts: [RIESGO] });
    pintar();
    expect(screen.queryByText(/No se pudo leer/)).not.toBeInTheDocument();
    expect(screen.queryByText(/cuenta sin esa regla/i)).not.toBeInTheDocument();
  });
});
