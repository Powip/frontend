/**
 * Tests: Adquisición del superadmin (FEAT-37 T6-2b, B1) — el tablero de leads del mockup sobre el CRM de hoy: franja,
 * KPIs (reales y de ejemplo), dashboard de leads, bandeja, rendimiento por SDR, el pipeline de hoy sin su cabecera, demos
 * agendadas y pagos web de ejemplo. Lo que viene del resumen del CRM o de Unit Economics nunca se muestra como cero cuando
 * no se pudo leer. Datos inventados.
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { toast } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { addDays, hoyLima } from "@/lib/superadmin/fechas";
import type { UnitEconomics } from "@/lib/superadmin/types";
import { AdquisicionView } from "../_components/AdquisicionView";

jest.mock("sonner", () => ({ toast: jest.fn() }));

let mockQuery = "";
jest.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(mockQuery) }));

const mockHooks: { pipeline: unknown; economics: unknown } = { pipeline: null, economics: null };
jest.mock("@/hooks/usePipelineSummary", () => ({ usePipelineSummary: () => mockHooks.pipeline }));
jest.mock("@/hooks/useSuperadminData", () => ({ useUnitEconomics: () => mockHooks.economics }));
jest.mock("@/components/superadmin/CrmPipelineView", () => ({
  CrmPipelineView: (p: { cabecera?: boolean }) => <div data-testid="pipeline" data-cabecera={String(p.cabecera)} />,
}));
jest.mock("@/components/superadmin/LeadDetailsModal", () => ({
  LeadDetailsModal: ({ isOpen, lead }: { isOpen: boolean; lead?: { contact_name?: string } }) =>
    isOpen ? <div role="dialog" aria-label="Detalle del lead">{lead?.contact_name}</div> : null,
}));

const ok = <T,>(data: T) => ({ data, isPending: false, isLoading: false, isError: false, isFetching: false, error: null, refetch: jest.fn() });

/** Lo que manda `/api/superadmin/pipeline/summary` cuando pudo leer el CRM: sin `demo_count`, `targets` y los demás. */
const resumen = (over: Record<string, unknown> = {}) => ({
  leads_this_month: 9,
  leads_previous_month: 7,
  closed_count: 4,
  closed_this_month: 1,
  closed_previous_month: 2,
  contact_count: 12,
  contact_rate: 0.5,
  demo_rate: 0.2,
  close_rate: 0.1,
  effectiveness: 12,
  states_count: { nuevo: 3, contactado: 5, demo_agendada: 2 },
  salesperson_breakdown: [
    { salesperson: "Ana Pérez", managed_leads: 20, closed_leads: 3 },
    { salesperson: "Luis Gómez", managed_leads: 8, closed_leads: 1 },
  ],
  ...over,
});

const unitEconomics = (over: Record<string, unknown> = {}) =>
  ({
    month: "2026-12",
    assumptionsMonth: "2026-12",
    byChannel: [{ channel: "CANAL_A", label: "Canal A", investment: 3200, newCustomers: 4, cac: 800, ltvToCac: 2.9, ltvToCacInfinite: false }],
    withoutChannel: { channel: "NONE", label: "Sin canal", investment: null, newCustomers: 1, cac: null, ltvToCac: null, ltvToCacInfinite: false },
    blended: { channel: "BLENDED", label: "Blended", investment: 4200, newCustomers: 5, cac: 840, ltvToCac: 3.3, ltvToCacInfinite: false },
    ...over,
  }) as unknown as UnitEconomics;

const hoy = () => hoyLima();
/** Las 15:00 de Lima de un día (Lima es UTC-5 todo el año). */
const alas15 = (dia: string) => `${dia}T20:00:00Z`;
const haceMin = (min: number) => new Date(Date.now() - min * 60_000 - 5_000).toISOString();

interface LeadFixture {
  [campo: string]: unknown;
}
let secuencia = 0;
const lead = (over: LeadFixture = {}): LeadFixture => {
  secuencia += 1;
  return {
    id: `lead-${secuencia}`,
    contact_name: `Contacto ${secuencia}`,
    business_name: `Negocio ${secuencia}`,
    phone_whatsapp: `+51 900 000 0${String(secuencia).padStart(2, "0")}`,
    source: "landing",
    pipeline_stage: "nuevo",
    assigned_to: "Ana Pérez",
    created_at: haceMin(30),
    next_demo_date: null,
    ...over,
  };
};

interface Props {
  leads?: LeadFixture[];
  token?: string | undefined;
  isLoading?: boolean;
  leadsError?: boolean;
  leadsErrorCausa?: unknown;
  onReintentarLeads?: () => void;
}
const vista = ({ leads = [], isLoading = false, leadsError, leadsErrorCausa, onReintentarLeads, token = "tok" }: Props = {}) => (
  <TooltipProvider>
    <AdquisicionView
      leads={leads}
      plans={[]}
      token={token}
      auth={{ accessToken: "tok" }}
      isLoading={isLoading}
      leadsError={leadsError}
      leadsErrorCausa={leadsErrorCausa}
      onReintentarLeads={onReintentarLeads}
    />
  </TooltipProvider>
);
const pintar = (props: Props = {}) => render(vista(props));

const region = (nombre: string) => screen.getByRole("region", { name: nombre });

const original = process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS;

beforeEach(() => {
  secuencia = 0;
  mockQuery = "";
  jest.mocked(toast).mockClear();
  mockHooks.pipeline = ok(resumen());
  mockHooks.economics = ok(unitEconomics());
  delete process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS;
});
afterEach(() => {
  if (original === undefined) delete process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS;
  else process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS = original;
});

describe("Adquisición — franja y orden de los bloques", () => {
  it("dice que no son las empresas activas y lleva a Empresas", () => {
    pintar();
    expect(screen.getByText("Esto no son tus empresas activas: son los leads y pagos que llegan por la web.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver Empresas" })).toHaveAttribute("href", "/superadmin/clientes");
  });

  it("las secciones van en el orden del mockup", () => {
    pintar();
    const titulos = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(titulos).toEqual([
      "Dashboard de leads",
      "Bandeja — abordar ahora",
      "Rendimiento por SDR",
      "Pipeline de Leads Web",
      "Demos agendadas",
      "Pagos web (self-serve)",
    ]);
  });
});

describe("Adquisición — KPIs", () => {
  it("KPIs reales y de ejemplo", () => {
    mockHooks.pipeline = ok(resumen({ states_count: { nuevo: 3 }, leads_this_month: 9, leads_previous_month: 7 }));
    pintar();
    const sinAbordar = within(region("Sin abordar"));
    expect(sinAbordar.getByText("3")).toBeInTheDocument();
    expect(sinAbordar.queryByText("Datos de ejemplo")).not.toBeInTheDocument();
    const leadsMes = within(region("Leads este mes"));
    expect(leadsMes.getByText("9")).toBeInTheDocument();
    expect(leadsMes.getByText("vs 7 el mes anterior")).toBeInTheDocument();
    expect(leadsMes.queryByText("Datos de ejemplo")).not.toBeInTheDocument();
    // Los dos que Powip todavía no mide.
    const pagos = within(region("Pagos web hoy"));
    expect(pagos.getByText("2")).toBeInTheDocument();
    expect(pagos.getByText("Datos de ejemplo")).toBeInTheDocument();
    const conversion = within(region("Conversión web"));
    expect(conversion.getByText("31 %")).toBeInTheDocument();
    expect(conversion.getByText("Datos de ejemplo")).toBeInTheDocument();
  });

  it("la grilla de KPIs sigue la cantidad de KPIs que se muestran (5 con ejemplos, 3 sin ellos)", () => {
    pintar();
    expect(region("Sin abordar").parentElement).toHaveClass("lg:grid-cols-5");
    cleanup();
    process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS = "off";
    pintar();
    expect(region("Sin abordar").parentElement).toHaveClass("lg:grid-cols-3");
    expect(region("Sin abordar").parentElement).not.toHaveClass("lg:grid-cols-5");
  });

  it("Sin abordar es 0 si el resumen no trae «nuevo»", () => {
    mockHooks.pipeline = ok(resumen({ states_count: { contactado: 5 } }));
    pintar();
    expect(within(region("Sin abordar")).getByText("0")).toBeInTheDocument();
  });

  it("Demos hoy cuenta las demos agendadas para hoy en Lima", () => {
    const manana = addDays(hoy(), 1);
    pintar({
      leads: [
        lead({ contact_name: "Hoy tarde", pipeline_stage: "demo_agendada", next_demo_date: alas15(hoy()) }),
        // 23:30 de Lima de hoy: en UTC ya es mañana, pero para Lima es hoy.
        lead({ contact_name: "Hoy noche", pipeline_stage: "demo_agendada", next_demo_date: `${manana}T04:30:00Z` }),
        lead({ contact_name: "Mañana", pipeline_stage: "demo_agendada", next_demo_date: alas15(manana) }),
        // Hoy, pero ya no está agendada.
        lead({ contact_name: "Hecha", pipeline_stage: "demo_realizada", next_demo_date: alas15(hoy()) }),
        lead({ contact_name: "Sin demo", pipeline_stage: "demo_agendada", next_demo_date: null }),
      ],
    });
    expect(within(region("Demos hoy")).getByText("2")).toBeInTheDocument();
    expect(within(region("Demos hoy")).queryByText("Datos de ejemplo")).not.toBeInTheDocument();
  });

  it("campos que la ruta no manda no se usan", () => {
    // `resumen()` ya no trae demo_count, avg_cycle_time_days, uncontacted_24h, at_risk_7d, mrr_generated ni targets.
    const { container } = pintar({ leads: [lead()] });
    expect(container.textContent).not.toMatch(/undefined|NaN/);
  });

  it("un lead con una fecha de demo que no se entiende se salta, sin romper nada", () => {
    pintar({
      leads: [
        lead({ business_name: "Kunca", pipeline_stage: "demo_agendada", next_demo_date: "no-es-fecha" }),
        lead({ business_name: "Livii", pipeline_stage: "demo_agendada", next_demo_date: alas15(hoy()) }),
      ],
    });
    // «Demos hoy» solo cuenta la que tiene fecha.
    expect(within(region("Demos hoy")).getByText("1")).toBeInTheDocument();
    // «Demos agendadas» tampoco la lista (y no se rompe).
    const demos = within(region("Demos agendadas"));
    expect(demos.getByText("Livii")).toBeInTheDocument();
    expect(demos.queryByText("Kunca")).not.toBeInTheDocument();
    expect(demos.getAllByRole("row")).toHaveLength(2);
  });

  it("un resumen incompleto no inventa números", () => {
    mockHooks.pipeline = ok({ states_count: {}, salesperson_breakdown: [] });
    const { container } = pintar();
    expect(container.textContent).not.toMatch(/undefined|NaN/);
    expect(within(region("Leads este mes")).getByText("—")).toBeInTheDocument();
    expect(within(region("Leads este mes")).queryByText(/el mes anterior/)).not.toBeInTheDocument();
  });
});

describe("Adquisición — el resumen del CRM", () => {
  it("si no se pudo leer, los números dicen «—» (nunca 0), hay un solo aviso y Reintentar vuelve a pedirlo", () => {
    const refetch = jest.fn();
    mockHooks.pipeline = { data: undefined, isPending: false, isLoading: false, isError: true, isFetching: false, error: new Error("502"), refetch };
    pintar({ leads: [lead({ pipeline_stage: "demo_agendada", next_demo_date: alas15(hoy()) })] });

    for (const nombre of ["Sin abordar", "Leads este mes"]) {
      const kpi = within(region(nombre));
      expect(kpi.getByText("—")).toBeInTheDocument();
      expect(kpi.queryByText("0")).not.toBeInTheDocument();
    }
    // Lo que sale de los leads sigue.
    expect(within(region("Demos hoy")).getByText("1")).toBeInTheDocument();

    const estados = within(region("Leads por estado de seguimiento"));
    expect(estados.queryAllByRole("listitem")).toHaveLength(0);
    expect(estados.getByText("—")).toBeInTheDocument();

    const sdr = within(region("Rendimiento por SDR"));
    expect(sdr.queryByRole("table")).not.toBeInTheDocument();
    expect(sdr.getByText("—")).toBeInTheDocument();

    const avisos = screen.getAllByText(/No se pudo leer el resumen del CRM/);
    expect(avisos).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("mientras carga muestra el esqueleto y no un 0", () => {
    mockHooks.pipeline = { data: undefined, isPending: true, isLoading: true, isError: false, isFetching: true, error: null, refetch: jest.fn() };
    pintar();
    for (const nombre of ["Sin abordar", "Leads este mes"]) {
      const kpi = region(nombre);
      expect(within(kpi).getByRole("status", { name: `Cargando ${nombre}` })).toBeInTheDocument();
      expect(within(kpi).queryByText("0")).not.toBeInTheDocument();
    }
    expect(within(region("Leads por estado de seguimiento")).getByRole("status")).toBeInTheDocument();
    expect(within(region("Rendimiento por SDR")).getByRole("status")).toBeInTheDocument();
    expect(screen.queryByText(/No se pudo leer/)).not.toBeInTheDocument();
  });

  it("sin la consulta lista (sin token) tampoco muestra ceros", () => {
    mockHooks.pipeline = { data: undefined, isPending: true, isLoading: false, isError: false, isFetching: false, error: null, refetch: jest.fn() };
    pintar();
    expect(within(region("Sin abordar")).getByRole("status", { name: "Cargando Sin abordar" })).toBeInTheDocument();
    expect(within(region("Sin abordar")).queryByText("0")).not.toBeInTheDocument();
  });
});

describe("Adquisición — Dashboard de leads", () => {
  it("«Leads por estado de seguimiento» lista cada clave de states_count con la etiqueta del CRM", () => {
    mockHooks.pipeline = ok(resumen({ states_count: { demo_agendada: 2, nuevo: 3, perdido: 0 } }));
    pintar();
    const filas = within(region("Leads por estado de seguimiento")).getAllByRole("listitem");
    expect(filas.map((f) => f.textContent)).toEqual(["Lead nuevo3", "Demo agendada2", "Perdido0"]);
  });

  it("Origen & CAC es la tabla de Unit Economics con Blended", () => {
    pintar();
    const tarjeta = within(region("Origen & CAC — de dónde vienen"));
    const tabla = tarjeta.getByRole("table", { name: "CAC por canal" });
    expect(within(tabla).getByText("Canal A")).toBeInTheDocument();
    expect(within(tabla).getByText("Sin canal")).toBeInTheDocument();
    expect(within(tabla).getByText("Blended")).toBeInTheDocument();
    expect(tarjeta.queryByText("Datos de ejemplo")).not.toBeInTheDocument();
  });

  it("Origen & CAC dice de qué mes es la tabla y, si es el mes en curso, que es parcial", () => {
    pintar();
    const cerrado = within(region("Origen & CAC — de dónde vienen"));
    expect(cerrado.getByText("diciembre 2026")).toBeInTheDocument();
    expect(cerrado.queryByText(/mes en curso/i)).not.toBeInTheDocument();
  });

  it("Origen & CAC con el mes en curso avisa que sus nuevos e inversión son del mes parcial", () => {
    mockHooks.economics = ok(unitEconomics({ current: true }));
    pintar();
    const tarjeta = within(region("Origen & CAC — de dónde vienen"));
    expect(tarjeta.getByText(/diciembre 2026/)).toBeInTheDocument();
    expect(tarjeta.getByText(/mes en curso: nuevos e inversión son del mes parcial/i)).toBeInTheDocument();
  });

  it("si Unit Economics no responde, Origen & CAC lo dice con su propio aviso y Reintentar", () => {
    const refetch = jest.fn();
    mockHooks.economics = { data: undefined, isPending: false, isError: true, isFetching: false, error: new Error("500"), refetch };
    pintar();
    const tarjeta = within(region("Origen & CAC — de dónde vienen"));
    expect(tarjeta.getByText("No se pudo leer unit economics.")).toBeInTheDocument();
    expect(tarjeta.queryByRole("table")).not.toBeInTheDocument();
    fireEvent.click(tarjeta.getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalledTimes(1);
    // El aviso del CRM no aparece: el resumen sí llegó.
    expect(screen.queryByText(/resumen del CRM/)).not.toBeInTheDocument();
  });

  it("mientras Unit Economics carga muestra el esqueleto", () => {
    mockHooks.economics = { data: undefined, isPending: true, isError: false, isFetching: true, error: null, refetch: jest.fn() };
    pintar();
    const tarjeta = within(region("Origen & CAC — de dónde vienen"));
    expect(tarjeta.getByRole("status")).toBeInTheDocument();
    expect(tarjeta.queryByRole("table")).not.toBeInTheDocument();
  });
});

describe("Adquisición — Bandeja", () => {
  it("Bandeja: solo nuevos, Ver abre el detalle, WhatsApp avisa", () => {
    pintar({
      leads: [
        lead({ contact_name: "Ana Pérez", business_name: "Kunca", source: "landing", phone_whatsapp: "+51 900 000 001", created_at: haceMin(5) }),
        lead({ contact_name: "Sin etapa", business_name: "Livii", pipeline_stage: null, created_at: haceMin(90) }),
        lead({ contact_name: "Ya contactada", pipeline_stage: "contactado", created_at: haceMin(2) }),
      ],
    });
    const bandeja = within(region("Bandeja — abordar ahora"));
    const tarjetas = bandeja.getAllByRole("listitem");
    expect(tarjetas).toHaveLength(2);
    expect(bandeja.queryByText("Ya contactada")).not.toBeInTheDocument();

    const primera = within(tarjetas[0]);
    expect(primera.getByText("Ana Pérez")).toBeInTheDocument();
    expect(primera.getByText("Kunca")).toBeInTheDocument();
    expect(primera.getByText("landing")).toBeInTheDocument();
    expect(primera.getByText("+51 900 000 001")).toBeInTheDocument();
    expect(primera.getByText("hace 5 min")).toBeInTheDocument();
    expect(within(tarjetas[1]).getByText("hace 1 h")).toBeInTheDocument();

    fireEvent.click(primera.getByRole("button", { name: "Ver" }));
    expect(screen.getByRole("dialog", { name: "Detalle del lead" })).toHaveTextContent("Ana Pérez");

    fireEvent.click(primera.getByRole("button", { name: "WhatsApp" }));
    expect(toast).toHaveBeenLastCalledWith("Todavía no disponible");
    fireEvent.click(primera.getByRole("button", { name: "Demo" }));
    expect(toast).toHaveBeenCalledTimes(2);
  });

  it("va de los más nuevos a los más viejos y no pasa de 6", () => {
    const leads = Array.from({ length: 8 }, (_, i) => lead({ contact_name: `Lead ${i + 1}`, created_at: haceMin((i + 1) * 10) }));
    // Desordenados a propósito.
    pintar({ leads: [...leads].reverse() });
    const nombres = within(region("Bandeja — abordar ahora"))
      .getAllByRole("listitem")
      .map((t) => within(t).getByText(/^Lead \d$/).textContent);
    expect(nombres).toEqual(["Lead 1", "Lead 2", "Lead 3", "Lead 4", "Lead 5", "Lead 6"]);
  });

  it("sin leads nuevos lo dice", () => {
    pintar({ leads: [lead({ pipeline_stage: "contactado" })] });
    const bandeja = within(region("Bandeja — abordar ahora"));
    expect(bandeja.getByText("No hay leads sin abordar.")).toBeInTheDocument();
    expect(bandeja.queryAllByRole("listitem")).toHaveLength(0);
  });
});

describe("Adquisición — Rendimiento por SDR", () => {
  it("SDR sin efectividad ni porcentajes", () => {
    pintar();
    const sdr = within(region("Rendimiento por SDR"));
    expect(sdr.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Ejecutiva", "Leads", "Cierres"]);
    expect(sdr.queryByRole("columnheader", { name: "Efectividad" })).not.toBeInTheDocument();
    expect(sdr.queryByText(/%/)).not.toBeInTheDocument();
    const fila = within(sdr.getByText("Ana Pérez").closest("tr") as HTMLElement);
    expect(fila.getByText("20")).toBeInTheDocument();
    expect(fila.getByText("3")).toBeInTheDocument();
  });

  it("sin ejecutivas con leads dice que no hay datos", () => {
    mockHooks.pipeline = ok(resumen({ salesperson_breakdown: [] }));
    pintar();
    expect(within(region("Rendimiento por SDR")).getByText("No hay datos de vendedores asignados aún.")).toBeInTheDocument();
  });
});

describe("Adquisición — Pipeline de Leads Web", () => {
  it("el pipeline de hoy va sin su cabecera", () => {
    pintar();
    expect(screen.getByTestId("pipeline")).toHaveAttribute("data-cabecera", "false");
  });
});

describe("Adquisición — Demos agendadas", () => {
  const demos = () => {
    const manana = addDays(hoy(), 1);
    const pasado = addDays(hoy(), 3);
    const ayer = addDays(hoy(), -1);
    return [
      lead({ business_name: "Tech Store", contact_name: "Carla Ruiz", pipeline_stage: "demo_realizada", next_demo_date: alas15(ayer), assigned_to: "Luis Gómez", source: "google_form" }),
      lead({ business_name: "Moda Express", contact_name: "Jorge Díaz", pipeline_stage: "demo_agendada", next_demo_date: alas15(pasado), assigned_to: "Ana Pérez" }),
      lead({ business_name: "Kunca", contact_name: "Sofía Torres", pipeline_stage: "demo_agendada", next_demo_date: alas15(manana), assigned_to: "Ana Pérez" }),
      lead({ business_name: "Casa Verde", contact_name: "Luis Gómez", pipeline_stage: "cerrado", next_demo_date: alas15(addDays(hoy(), -10)) }),
      lead({ business_name: "Demo SAC", contact_name: "Jorge Díaz", pipeline_stage: "perdido", next_demo_date: alas15(addDays(hoy(), -20)) }),
      lead({ business_name: "Sin demo", pipeline_stage: "contactado", next_demo_date: null }),
    ];
  };
  const NEGOCIOS = ["Kunca", "Moda Express", "Tech Store", "Casa Verde", "Demo SAC", "Sin demo"];
  /** Los negocios de las filas, en el orden en que salen (la primera fila de la tabla es el encabezado). */
  const filas = () =>
    within(region("Demos agendadas"))
      .getAllByRole("row")
      .slice(1)
      .map((fila) => NEGOCIOS.find((negocio) => within(fila).queryByText(negocio)));

  it("lista los leads con demo: los próximos primero y después los pasados, del más reciente al más viejo", () => {
    pintar({ leads: demos() });
    expect(filas()).toEqual(["Kunca", "Moda Express", "Tech Store", "Casa Verde", "Demo SAC"]);
  });

  it("columnas y valores: negocio, fecha, hora de Lima, responsable, canal y etapa", () => {
    pintar({ leads: demos() });
    const tabla = within(region("Demos agendadas"));
    expect(tabla.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Negocio",
      "Fecha",
      "Hora",
      "Responsable",
      "Canal",
      "Etapa",
      "Acciones",
    ]);
    const kunca = within(tabla.getByText("Kunca").closest("tr") as HTMLElement);
    expect(kunca.getByText("Mañana")).toBeInTheDocument();
    expect(kunca.getByText("15:00")).toBeInTheDocument();
    expect(kunca.getByText("Ana Pérez")).toBeInTheDocument();
    expect(kunca.getByText("landing")).toBeInTheDocument();
    expect(kunca.getByText("Demo agendada")).toBeInTheDocument();
    const tech = within(tabla.getByText("Tech Store").closest("tr") as HTMLElement);
    expect(tech.getByText("Ayer")).toBeInTheDocument();
    expect(tech.getByText("google form")).toBeInTheDocument();
    expect(tech.getByText("Demo realizada")).toBeInTheDocument();
  });

  it("los chips filtran por etapa", () => {
    pintar({ leads: demos() });
    const grupo = within(screen.getByRole("group", { name: "Etapa de la demo" }));
    expect(grupo.getAllByRole("button").map((b) => b.textContent)).toEqual(["Todas", "Agendadas", "Realizadas", "Cerradas", "Perdidas"]);
    expect(grupo.getByRole("button", { name: "Todas" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(grupo.getByRole("button", { name: "Agendadas" }));
    expect(grupo.getByRole("button", { name: "Agendadas" })).toHaveAttribute("aria-pressed", "true");
    expect(filas()).toEqual(["Kunca", "Moda Express"]);
    fireEvent.click(grupo.getByRole("button", { name: "Realizadas" }));
    expect(filas()).toEqual(["Tech Store"]);
    fireEvent.click(grupo.getByRole("button", { name: "Cerradas" }));
    expect(filas()).toEqual(["Casa Verde"]);
    fireEvent.click(grupo.getByRole("button", { name: "Perdidas" }));
    expect(filas()).toEqual(["Demo SAC"]);
    fireEvent.click(grupo.getByRole("button", { name: "Todas" }));
    expect(filas()).toHaveLength(5);
  });

  it("«Ver» abre el detalle del lead", () => {
    pintar({ leads: demos() });
    const fila = within(within(region("Demos agendadas")).getByText("Kunca").closest("tr") as HTMLElement);
    fireEvent.click(fila.getByRole("button", { name: "Ver" }));
    expect(screen.getByRole("dialog", { name: "Detalle del lead" })).toHaveTextContent("Sofía Torres");
  });

  it("sin demos en esa etapa lo dice", () => {
    pintar({ leads: [lead({ pipeline_stage: "demo_agendada", next_demo_date: alas15(addDays(hoy(), 1)) })] });
    fireEvent.click(screen.getByRole("button", { name: "Perdidas" }));
    expect(within(region("Demos agendadas")).queryByRole("table")).not.toBeInTheDocument();
    expect(within(region("Demos agendadas")).getByText("Sin demos en esta etapa.")).toBeInTheDocument();
  });
});

describe("Adquisición — Pagos web (self-serve)", () => {
  it("son de ejemplo, con su insignia, y «Pasar a Empresa» avisa", () => {
    pintar();
    const pagos = within(region("Pagos recibidos"));
    expect(pagos.getByText("Datos de ejemplo")).toBeInTheDocument();
    expect(pagos.getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Negocio",
      "Plan",
      "Monto",
      "Pagó",
      "Estado onboarding",
      "Acciones",
    ]);
    const botones = pagos.getAllByRole("button", { name: "Pasar a Empresa" });
    expect(botones.length).toBeGreaterThan(0);
    fireEvent.click(botones[0]);
    expect(toast).toHaveBeenLastCalledWith("Todavía no disponible");
  });
});

describe("Adquisición — estados de los leads", () => {
  it("mientras cargan los leads, sus bloques muestran el esqueleto y no un 0", () => {
    pintar({ isLoading: true });
    expect(within(region("Demos hoy")).getByRole("status", { name: "Cargando Demos hoy" })).toBeInTheDocument();
    expect(within(region("Bandeja — abordar ahora")).getByRole("status")).toBeInTheDocument();
    expect(within(region("Demos agendadas")).getByRole("status")).toBeInTheDocument();
    expect(screen.queryByText("No hay leads sin abordar.")).not.toBeInTheDocument();
  });

  it("sin sesión todavía (sin token) los leads esperan: no dice «no hay» ni 0", () => {
    pintar({ token: "" });
    expect(within(region("Demos hoy")).getByRole("status", { name: "Cargando Demos hoy" })).toBeInTheDocument();
    expect(within(region("Bandeja — abordar ahora")).getByRole("status")).toBeInTheDocument();
    expect(screen.queryByText("No hay leads sin abordar.")).not.toBeInTheDocument();
    expect(screen.queryByText("Todavía no hay demos agendadas.")).not.toBeInTheDocument();
  });

  it("si no se pudieron leer los leads, lo dice y no muestra vacíos ni ceros", () => {
    const reintentar = jest.fn();
    pintar({ leadsError: true, onReintentarLeads: reintentar });
    const avisos = screen.getAllByText("No se pudo leer la lista de leads.");
    expect(avisos).toHaveLength(1);
    const demosHoy = within(region("Demos hoy"));
    expect(demosHoy.getByText("—")).toBeInTheDocument();
    expect(demosHoy.queryByText("0")).not.toBeInTheDocument();
    expect(screen.queryByText("No hay leads sin abordar.")).not.toBeInTheDocument();
    expect(screen.queryByText("Sin demos en esta etapa.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(reintentar).toHaveBeenCalledTimes(1);
  });
});

describe("Adquisición — los leads sin permiso", () => {
  it("si la cuenta no tiene permiso para los leads, el aviso lo dice y no ofrece Reintentar", () => {
    pintar({ leadsError: true, leadsErrorCausa: { response: { status: 403 } } });
    expect(screen.getByText("Tu cuenta no tiene permiso para ver la lista de leads.")).toBeInTheDocument();
    expect(screen.queryByText("No se pudo leer la lista de leads.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    // Sigue sin mostrar ceros ni vacíos como reales.
    expect(within(region("Demos hoy")).getByText("—")).toBeInTheDocument();
    expect(screen.queryByText("No hay leads sin abordar.")).not.toBeInTheDocument();
  });
});

describe("Adquisición — el buscador global lleva al pipeline", () => {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
  afterEach(() => {
    if (original) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", original);
    else delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
  });
  const espiar = () => {
    const bajar = jest.fn();
    HTMLElement.prototype.scrollIntoView = bajar;
    return bajar;
  };

  it("con ?buscar= baja una sola vez a la sección «Pipeline de Leads Web»", () => {
    mockQuery = "buscar=ana";
    const bajar = espiar();
    const { rerender } = pintar();
    expect(bajar).toHaveBeenCalledTimes(1);
    expect(bajar.mock.contexts[0]).toBe(region("Pipeline de Leads Web"));
    expect(region("Pipeline de Leads Web")).toHaveAttribute("id", "pipeline-de-leads");
    // Otro render (por ejemplo, llegan los leads) no vuelve a bajar.
    rerender(vista({ leads: [lead()] }));
    expect(bajar).toHaveBeenCalledTimes(1);
  });

  it("un ?buscar= nuevo en la misma página vuelve a bajar, y el mismo no", () => {
    mockQuery = "buscar=ana";
    const bajar = espiar();
    const { rerender } = pintar();
    expect(bajar).toHaveBeenCalledTimes(1);
    mockQuery = "buscar=luis";
    rerender(vista());
    expect(bajar).toHaveBeenCalledTimes(2);
    rerender(vista({ leads: [lead()] }));
    expect(bajar).toHaveBeenCalledTimes(2);
  });

  it("sin ?buscar= no baja", () => {
    const bajar = espiar();
    pintar();
    expect(bajar).not.toHaveBeenCalled();
  });

  it("con ?buscar= espera a que los leads dejen de cargar (si no, la bandeja de arriba la sacaría de la vista)", () => {
    mockQuery = "buscar=ana";
    const bajar = espiar();
    const { rerender } = pintar({ isLoading: true });
    expect(bajar).not.toHaveBeenCalled();
    rerender(vista({ isLoading: false }));
    expect(bajar).toHaveBeenCalledTimes(1);
  });

  it("si el navegador no tiene scrollIntoView, no se rompe", () => {
    mockQuery = "buscar=ana";
    delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    expect(() => pintar()).not.toThrow();
  });
});

describe("Adquisición — datos de ejemplo apagados", () => {
  it("con off no queda ninguna insignia y lo real sigue", () => {
    process.env.NEXT_PUBLIC_SUPERADMIN_EJEMPLOS = "off";
    pintar({ leads: [lead({ contact_name: "Ana Pérez" })] });
    expect(screen.queryByText("Datos de ejemplo")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Pagos web hoy" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Conversión web" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Pagos recibidos" })).not.toBeInTheDocument();
    // Lo real sigue.
    expect(within(region("Sin abordar")).getByText("3")).toBeInTheDocument();
    expect(region("Demos hoy")).toBeInTheDocument();
    expect(region("Leads este mes")).toBeInTheDocument();
    expect(region("Leads por estado de seguimiento")).toBeInTheDocument();
    expect(region("Origen & CAC — de dónde vienen")).toBeInTheDocument();
    expect(within(region("Bandeja — abordar ahora")).getByText("Ana Pérez")).toBeInTheDocument();
    expect(region("Rendimiento por SDR")).toBeInTheDocument();
    expect(screen.getByTestId("pipeline")).toBeInTheDocument();
    expect(region("Demos agendadas")).toBeInTheDocument();
    // La sección que es todo ejemplo dice «Próximamente».
    expect(within(region("Pagos web (self-serve)")).getByText("Próximamente")).toBeInTheDocument();
  });
});
