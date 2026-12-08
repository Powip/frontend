/**
 * Tests: Configuración del superadmin (FEAT-37 T4-1) — formulario de los supuestos de Unit Economics: vacío manda
 * null y 0 manda 0, errores por campo sin pedido, supuestos heredados como ayuda y su nota (solo la inversión no corta
 * la herencia; supuestos incompletos avisan), copiar del mes anterior, quién editó, bloqueo después de una falla sin
 * respuesta clara y requestId nuevo en cada guardado. Datos inventados.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { AVISO_INCIERTO } from "@/lib/superadmin/acciones";
import type { UnitEconomicsInputs, UnitEconomicsValues, UserSummary } from "@/lib/superadmin/types";
import { getUnitEconomicsInputs, guardarSupuestos } from "@/services/superadminUnitEconomics";
import { ConfiguracionView } from "../_components/ConfiguracionView";

let mockQuery = "";
const mockReplace = jest.fn();
jest.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(mockQuery),
  usePathname: () => "/superadmin/configuracion",
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
}));

const mockPorMes: Record<string, UnitEconomicsInputs> = {};
/** Un pedido de fondo fallido: React Query deja `status: error` pero conserva `data`. */
let mockErrorDeFondo = false;
let mockUsuarios: UserSummary[] | undefined;
jest.mock("@/hooks/useSuperadminData", () => ({
  useUnitEconomicsInputs: (mes: string | null) => ({
    data: mes ? mockPorMes[mes] : undefined,
    isPending: false,
    isError: mockErrorDeFondo,
    isFetching: false,
    error: mockErrorDeFondo ? new Error("Network Error") : null,
    refetch: jest.fn(),
  }),
  useUsersSummary: () => ({ data: mockUsuarios }),
}));
jest.mock("@/services/superadminUnitEconomics", () => ({ guardarSupuestos: jest.fn(), getUnitEconomicsInputs: jest.fn() }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const mockGuardar = guardarSupuestos as jest.Mock;
const mockLeer = getUnitEconomicsInputs as jest.Mock;
const NOW = new Date("2026-12-10T15:00:00Z");

/** La nota de un mes que hereda, tal como la dice el backend desde c74464c: solo la inversión no corta la herencia. */
const notaHerencia = (de: string) =>
  `Si solo cargás la inversión, el mes sigue usando los supuestos de ${de}. Si cargás algún supuesto, el mes pasa a tener los suyos y los vacíos quedan sin cargar: usá "Copiar del mes anterior" y cambiá lo que haga falta.`;
const AVISO_INCOMPLETOS =
  "Vas a guardar supuestos incompletos: los vacíos quedan sin cargar y este mes no va a mostrar costo de servir ni margen.";

const CANALES = [
  { code: "META_ADS", label: "Meta Ads" },
  { code: "GOOGLE_LANDING", label: "Google (landing)" },
  { code: "WHATSAPP_DIRECT", label: "WhatsApp directo" },
  { code: "REFERRAL_PARTNER", label: "Referido / Partner" },
  { code: "GOOGLE_FORM", label: "Google Form" },
  { code: "OTHER", label: "Otro" },
];

const valores = (over: Partial<UnitEconomicsValues> = {}): UnitEconomicsValues => ({
  infraPerClient: 8,
  gatewayPct: 3,
  supportPerClient: 12,
  courierOpsPerClient: 4,
  sunatOpsPerClient: 3,
  ...over,
});

const inputs = (month: string, over: Partial<UnitEconomicsInputs> = {}): UnitEconomicsInputs => ({
  month,
  values: null,
  inheritedFrom: null,
  inherited: null,
  adSpend: [],
  updatedBy: null,
  updatedAt: null,
  channels: CANALES,
  ...over,
});

const usuario = (id: string, name: string, surname: string): UserSummary => ({
  id,
  name,
  surname,
  email: `${id}@example.test`,
  phoneNumber: null,
  companyId: null,
  roleName: "SUPERADMIN",
  status: true,
  createdAt: "2026-10-05T15:00:00Z",
  lastSignInAt: null,
});

function errorHttp(status: number, data: unknown) {
  return Object.assign(new Error("Request failed"), { isAxiosError: true, response: { status, data } });
}

let queryClient: QueryClient;
const arbol = () => (
  <QueryClientProvider client={queryClient}>
    <ConfiguracionView now={NOW} />
  </QueryClientProvider>
);
const pintar = () => render(arbol());

const campo = (nombre: string) => screen.getByLabelText(nombre) as HTMLInputElement;
const escribir = (nombre: string, valor: string) => fireEvent.change(campo(nombre), { target: { value: valor } });
const guardar = () => fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

let uuids = 0;
beforeAll(() => {
  // jsdom no trae randomUUID; el navegador sí.
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => `00000000-0000-4000-8000-${String(++uuids).padStart(12, "0")}`,
  });
});

beforeEach(() => {
  queryClient = new QueryClient();
  mockQuery = "mes=2026-12";
  mockErrorDeFondo = false;
  mockReplace.mockClear();
  mockGuardar.mockReset();
  mockLeer.mockReset();
  (toast.success as jest.Mock).mockClear();
  for (const k of Object.keys(mockPorMes)) delete mockPorMes[k];
  mockPorMes["2026-12"] = inputs("2026-12");
  mockUsuarios = [];
});

it("mandaNullParaVacioYCeroParaCero", async () => {
  mockGuardar.mockResolvedValue(inputs("2026-12"));
  pintar();
  escribir("Soporte", "0");
  escribir("Meta Ads", "3200");
  guardar();
  await waitFor(() => expect(mockGuardar).toHaveBeenCalledTimes(1));
  expect(mockGuardar).toHaveBeenCalledWith("2026-12", {
    requestId: expect.any(String),
    infraPerClient: null,
    supportPerClient: 0,
    gatewayPct: null,
    courierOpsPerClient: null,
    sunatOpsPerClient: null,
    adSpend: {
      META_ADS: 3200,
      GOOGLE_LANDING: null,
      WHATSAPP_DIRECT: null,
      REFERRAL_PARTNER: null,
      GOOGLE_FORM: null,
      OTHER: null,
    },
  });
});

it("errorDeCampoNoManda", () => {
  pintar();
  escribir("Pasarela (Flow), % del cobro", "101");
  guardar();
  expect(screen.getByText("Usá un porcentaje de 0 a 100")).toBeInTheDocument();
  expect(campo("Pasarela (Flow), % del cobro")).toHaveAttribute("aria-invalid", "true");
  expect(mockGuardar).not.toHaveBeenCalled();
});

it("mesSinFilaMuestraHeredados", () => {
  mockPorMes["2026-12"] = inputs("2026-12", { inheritedFrom: "2026-10", inherited: valores() });
  pintar();
  expect(screen.getByText(notaHerencia("octubre 2026"))).toBeInTheDocument();
  expect(screen.queryByText("Este mes usa los supuestos de octubre 2026")).not.toBeInTheDocument();
  expect(campo("Infraestructura / servidor")).toHaveAttribute("placeholder", "8");
  expect(campo("Infraestructura / servidor")).toHaveValue("");
  expect(campo("Pasarela (Flow), % del cobro")).toHaveAttribute("placeholder", "3");
  expect(campo("Meta Ads")).not.toHaveAttribute("placeholder");
  expect(screen.queryByText(/Última edición/)).not.toBeInTheDocument();
});

it("sin fila ni heredados no hay nota ni placeholders", () => {
  pintar();
  expect(screen.queryByText(/el mes sigue usando los supuestos de/)).not.toBeInTheDocument();
  expect(campo("Soporte")).not.toHaveAttribute("placeholder");
});

it("con fila propia carga los valores y la inversión, sin nota de heredados", () => {
  mockPorMes["2026-12"] = inputs("2026-12", {
    values: valores({ gatewayPct: 2.9, courierOpsPerClient: null }),
    inheritedFrom: "2026-10",
    inherited: valores({ courierOpsPerClient: 99 }),
    adSpend: [{ channel: "META_ADS", amount: 3200 }],
  });
  pintar();
  expect(campo("Infraestructura / servidor")).toHaveValue("8");
  expect(campo("Pasarela (Flow), % del cobro")).toHaveValue("2.9");
  expect(campo("Operación Courier (por cliente con el add-on)")).toHaveValue("");
  expect(campo("Operación Courier (por cliente con el add-on)")).not.toHaveAttribute("placeholder");
  expect(campo("Meta Ads")).toHaveValue("3200");
  expect(campo("Google Form")).toHaveValue("");
  expect(screen.queryByText(/el mes sigue usando los supuestos de/)).not.toBeInTheDocument();
});

it("soloInversionSigueHeredando", async () => {
  const heredados = valores();
  mockPorMes["2026-12"] = inputs("2026-12", { inheritedFrom: "2026-10", inherited: heredados });
  // Lo que responde el backend: la fila de supuestos no se crea, el mes sigue heredando, la inversión queda guardada.
  mockGuardar.mockResolvedValue(
    inputs("2026-12", {
      values: null,
      inheritedFrom: "2026-10",
      inherited: heredados,
      adSpend: [{ channel: "META_ADS", amount: 3200 }],
      updatedBy: "u9",
      updatedAt: "2026-12-10T15:00:00Z",
    }),
  );
  pintar();
  expect(screen.getByText(notaHerencia("octubre 2026"))).toBeInTheDocument();

  escribir("Meta Ads", "3200");
  // Solo inversión: no es un supuesto incompleto, no hay aviso.
  expect(screen.queryByText(AVISO_INCOMPLETOS)).not.toBeInTheDocument();
  guardar();

  await waitFor(() => expect(mockGuardar).toHaveBeenCalledTimes(1));
  expect(mockGuardar).toHaveBeenCalledWith("2026-12", {
    requestId: expect.any(String),
    infraPerClient: null,
    supportPerClient: null,
    gatewayPct: null,
    courierOpsPerClient: null,
    sunatOpsPerClient: null,
    adSpend: {
      META_ADS: 3200,
      GOOGLE_LANDING: null,
      WHATSAPP_DIRECT: null,
      REFERRAL_PARTNER: null,
      GOOGLE_FORM: null,
      OTHER: null,
    },
  });
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Supuestos de diciembre 2026 guardados"));
  // El mes sigue heredando: la nota y los placeholders siguen, la inversión quedó cargada.
  expect(screen.getByText(notaHerencia("octubre 2026"))).toBeInTheDocument();
  expect(campo("Soporte")).toHaveAttribute("placeholder", "12");
  expect(campo("Soporte")).toHaveValue("");
  expect(campo("Meta Ads")).toHaveValue("3200");
});

it("supuestosIncompletosAvisan", async () => {
  mockPorMes["2026-12"] = inputs("2026-12", { inheritedFrom: "2026-10", inherited: valores() });
  mockGuardar.mockResolvedValue(inputs("2026-12"));
  pintar();
  expect(screen.queryByText(AVISO_INCOMPLETOS)).not.toBeInTheDocument();

  // De 1 a 4 de los cinco: avisa, junto a «Guardar».
  escribir("Soporte", "5");
  const aviso = screen.getByText(AVISO_INCOMPLETOS);
  // En la misma fila que «Guardar» (el aviso va en un contenedor propio dentro de ella).
  expect(aviso.parentElement?.parentElement).toContainElement(screen.getByRole("button", { name: "Guardar" }));
  escribir("Infraestructura / servidor", "8");
  escribir("Operación SUNAT (por cliente con el add-on)", "3");
  escribir("Operación Courier (por cliente con el add-on)", "4");
  expect(screen.getByText(AVISO_INCOMPLETOS)).toBeInTheDocument();

  // Los cinco: completo, sin aviso.
  escribir("Pasarela (Flow), % del cobro", "3");
  expect(screen.queryByText(AVISO_INCOMPLETOS)).not.toBeInTheDocument();

  // Volver a 4 avisa de nuevo.
  escribir("Pasarela (Flow), % del cobro", "");
  expect(screen.getByText(AVISO_INCOMPLETOS)).toBeInTheDocument();

  // Un cero escrito es un supuesto cargado; vaciar todo deja de avisar.
  for (const nombre of [
    "Infraestructura / servidor",
    "Operación SUNAT (por cliente con el add-on)",
    "Operación Courier (por cliente con el add-on)",
  ]) {
    escribir(nombre, "");
  }
  escribir("Soporte", "0");
  expect(screen.getByText(AVISO_INCOMPLETOS)).toBeInTheDocument();
  escribir("Soporte", "  ");
  expect(screen.queryByText(AVISO_INCOMPLETOS)).not.toBeInTheDocument();

  // Con el aviso a la vista igual se puede guardar.
  escribir("Soporte", "5");
  escribir("Infraestructura / servidor", "8");
  expect(screen.getByText(AVISO_INCOMPLETOS)).toBeInTheDocument();
  guardar();
  await waitFor(() => expect(mockGuardar).toHaveBeenCalledTimes(1));
  expect(mockGuardar.mock.calls[0][1]).toMatchObject({ supportPerClient: 5, infraPerClient: 8, gatewayPct: null });
});

it("un mes con fila propia no avisa de supuestos incompletos", () => {
  mockPorMes["2026-12"] = inputs("2026-12", { values: valores({ courierOpsPerClient: null }) });
  pintar();
  escribir("Soporte", "");
  expect(screen.queryByText(AVISO_INCOMPLETOS)).not.toBeInTheDocument();
});

it("un mes sin fila ni herencia no avisa de supuestos incompletos", () => {
  pintar();
  escribir("Soporte", "5");
  expect(screen.queryByText(AVISO_INCOMPLETOS)).not.toBeInTheDocument();
});

it("guardarSeDeshabilitaMientrasCopia", async () => {
  let resolver: (v: UnitEconomicsInputs) => void = () => {};
  mockLeer.mockReturnValue(new Promise<UnitEconomicsInputs>((resolve) => (resolver = resolve)));
  pintar();
  expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();

  fireEvent.click(screen.getByRole("button", { name: "Copiar del mes anterior" }));
  expect(await screen.findByRole("button", { name: "Copiando…" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();

  resolver(inputs("2026-11", { values: valores({ infraPerClient: 9.5 }) }));
  await waitFor(() => expect(campo("Infraestructura / servidor")).toHaveValue("9.5"));
  expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
});

it("copiarDelMesAnterior", async () => {
  mockPorMes["2026-12"] = inputs("2026-12", { adSpend: [{ channel: "META_ADS", amount: 3200 }] });
  mockLeer.mockResolvedValue(inputs("2026-11", { values: valores({ infraPerClient: 9.5 }), adSpend: [{ channel: "OTHER", amount: 700 }] }));
  pintar();
  escribir("Infraestructura / servidor", "1");
  expect(screen.getByText("La inversión en publicidad no se copia: es un gasto real de cada mes")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Copiar del mes anterior" }));

  await waitFor(() => expect(campo("Infraestructura / servidor")).toHaveValue("9.5"));
  expect(mockLeer).toHaveBeenCalledWith("2026-11");
  expect(campo("Soporte")).toHaveValue("12");
  expect(campo("Pasarela (Flow), % del cobro")).toHaveValue("3");
  // La inversión queda como estaba: ni la del mes anterior ni vaciada.
  expect(campo("Meta Ads")).toHaveValue("3200");
  expect(campo("Otro")).toHaveValue("");
  expect(mockGuardar).not.toHaveBeenCalled();
});

it("copiar usa lo heredado si el mes anterior no tiene fila propia", async () => {
  mockLeer.mockResolvedValue(inputs("2026-11", { inheritedFrom: "2026-09", inherited: valores({ supportPerClient: 15 }) }));
  pintar();
  fireEvent.click(screen.getByRole("button", { name: "Copiar del mes anterior" }));
  await waitFor(() => expect(campo("Soporte")).toHaveValue("15"));
});

it("copiar sin supuestos en el mes anterior avisa y no toca los campos", async () => {
  mockLeer.mockResolvedValue(inputs("2026-11"));
  pintar();
  escribir("Soporte", "7");
  fireEvent.click(screen.getByRole("button", { name: "Copiar del mes anterior" }));
  expect(await screen.findByText("No hay supuestos para copiar de noviembre 2026")).toBeInTheDocument();
  expect(campo("Soporte")).toHaveValue("7");
});

it("copiar con el pedido caído avisa y deja los campos", async () => {
  mockLeer.mockRejectedValue(errorHttp(500, {}));
  pintar();
  escribir("Soporte", "7");
  fireEvent.click(screen.getByRole("button", { name: "Copiar del mes anterior" }));
  expect(await screen.findByText("No se pudo leer noviembre 2026. Probá de nuevo")).toBeInTheDocument();
  expect(campo("Soporte")).toHaveValue("7");
  expect(screen.getByRole("button", { name: "Copiar del mes anterior" })).toBeEnabled();
});

it("ultimaEdicionConNombre", () => {
  mockUsuarios = [usuario("u9", "Ana", "Prueba"), usuario("u1", "Otro", "Usuario")];
  mockPorMes["2026-12"] = inputs("2026-12", { values: valores(), updatedBy: "u9", updatedAt: "2026-12-05T19:32:00Z" });
  pintar();
  expect(screen.getByText("Última edición: Ana Prueba el 05-12-2026 14:32")).toBeInTheDocument();
});

it("la última edición dice «un superadmin» si el usuario no está en el resumen", () => {
  mockUsuarios = [usuario("u1", "Otro", "Usuario")];
  mockPorMes["2026-12"] = inputs("2026-12", { values: valores(), updatedBy: "u9", updatedAt: "2026-12-05T19:32:00Z" });
  pintar();
  expect(screen.getByText("Última edición: un superadmin el 05-12-2026 14:32")).toBeInTheDocument();
});

it("la última edición dice «un superadmin» mientras el resumen no llegó", () => {
  mockUsuarios = undefined;
  mockPorMes["2026-12"] = inputs("2026-12", { values: valores(), updatedBy: "u9", updatedAt: "2026-12-05T19:32:00Z" });
  pintar();
  expect(screen.getByText(/^Última edición: un superadmin el /)).toBeInTheDocument();
});

it("fallaInciertaBloqueaCampos", async () => {
  mockGuardar.mockRejectedValueOnce(new Error("Network Error"));
  pintar();
  escribir("Soporte", "5");
  guardar();
  expect(await screen.findByRole("alert")).toHaveTextContent(AVISO_INCIERTO);
  expect(campo("Soporte")).toBeDisabled();
  expect(campo("Infraestructura / servidor")).toBeDisabled();
  expect(campo("Meta Ads")).toBeDisabled();
  expect(screen.getByRole("button", { name: "Copiar del mes anterior" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
});

it("un error de fondo al releer el mes no tapa el formulario ni el bloqueo después de una falla incierta", async () => {
  mockGuardar.mockRejectedValueOnce(new Error("Network Error")).mockResolvedValueOnce(inputs("2026-12"));
  const vista = pintar();
  escribir("Soporte", "5");
  guardar();
  expect(await screen.findByRole("alert")).toHaveTextContent(AVISO_INCIERTO);

  // useAccion relee el mes y, con la red caída, esa lectura falla: `isError` con los datos todavía puestos.
  mockErrorDeFondo = true;
  vista.rerender(arbol());

  expect(screen.queryByText(/No se pudo leer los supuestos/)).not.toBeInTheDocument();
  expect(campo("Soporte")).toHaveValue("5");
  expect(campo("Soporte")).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent(AVISO_INCIERTO);

  // Se puede reintentar lo mismo con el requestId de antes.
  guardar();
  await waitFor(() => expect(mockGuardar).toHaveBeenCalledTimes(2));
  expect(mockGuardar.mock.calls[1][1].requestId).toBe(mockGuardar.mock.calls[0][1].requestId);
});

it("si el primer pedido del mes falla y no hay datos, se ve el error con Reintentar y no el formulario", () => {
  mockErrorDeFondo = true;
  delete mockPorMes["2026-12"];
  pintar();
  expect(screen.getByText(/No se pudo leer los supuestos/)).toBeInTheDocument();
  expect(screen.queryByLabelText("Soporte")).not.toBeInTheDocument();
});

it("reintentar después de una falla incierta manda el mismo requestId", async () => {
  mockGuardar.mockRejectedValueOnce(new Error("Network Error")).mockResolvedValueOnce(inputs("2026-12"));
  pintar();
  escribir("Soporte", "5");
  guardar();
  await screen.findByRole("alert");
  guardar();
  await waitFor(() => expect(mockGuardar).toHaveBeenCalledTimes(2));
  expect(mockGuardar.mock.calls[1][1].requestId).toBe(mockGuardar.mock.calls[0][1].requestId);
  expect(mockGuardar.mock.calls[1][1].supportPerClient).toBe(5);
});

it("un rechazo claro del servidor deja corregir los campos", async () => {
  mockGuardar.mockRejectedValueOnce(errorHttp(403, {}));
  pintar();
  guardar();
  expect(await screen.findByRole("alert")).toHaveTextContent("No tenés permiso para esta acción.");
  expect(screen.getByRole("alert")).not.toHaveTextContent(AVISO_INCIERTO);
  expect(campo("Soporte")).toBeEnabled();
});

it("al guardar avisa con el mes y el siguiente guardado usa otro requestId", async () => {
  mockGuardar.mockImplementation(async (mes: string) =>
    inputs(mes, { values: valores({ supportPerClient: 5 }), updatedBy: "u9", updatedAt: "2026-12-10T15:00:00Z" }),
  );
  mockUsuarios = [usuario("u9", "Ana", "Prueba")];
  pintar();
  escribir("Soporte", "5");
  guardar();
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Supuestos de diciembre 2026 guardados"));

  // Con el mismo requestId el servidor devolvería lo ya guardado sin aplicar el cambio.
  await waitFor(() => expect(campo("Soporte")).toBeEnabled());
  expect(campo("Soporte")).toHaveValue("5");
  expect(screen.getByText("Última edición: Ana Prueba el 10-12-2026 10:00")).toBeInTheDocument();
  escribir("Soporte", "6");
  guardar();
  await waitFor(() => expect(mockGuardar).toHaveBeenCalledTimes(2));
  expect(mockGuardar.mock.calls[1][1].requestId).not.toBe(mockGuardar.mock.calls[0][1].requestId);
  expect(mockGuardar.mock.calls[1][1].supportPerClient).toBe(6);
});

it("acepta coma decimal y manda el número", async () => {
  mockGuardar.mockResolvedValue(inputs("2026-12"));
  pintar();
  escribir("Infraestructura / servidor", "8,5");
  escribir("Pasarela (Flow), % del cobro", "2,9");
  guardar();
  await waitFor(() => expect(mockGuardar).toHaveBeenCalledTimes(1));
  expect(mockGuardar.mock.calls[0][1]).toMatchObject({ infraPerClient: 8.5, gatewayPct: 2.9 });
});

it("un monto con más de 2 decimales marca ese campo y no manda nada", () => {
  pintar();
  escribir("Meta Ads", "10,555");
  guardar();
  const bloque = within(screen.getByRole("group", { name: "Inversión en publicidad del mes" }));
  expect(bloque.getByText("Usá un número de 0 o más, con hasta 2 decimales")).toBeInTheDocument();
  expect(mockGuardar).not.toHaveBeenCalled();
  // Al corregirlo el error se va y ya se puede guardar.
  escribir("Meta Ads", "10,55");
  expect(bloque.queryByText("Usá un número de 0 o más, con hasta 2 decimales")).not.toBeInTheDocument();
});

it("arranca en el mes de la URL y lista el mes en curso y los 23 anteriores", () => {
  pintar();
  const selector = screen.getByLabelText("Mes") as HTMLSelectElement;
  expect(selector).toHaveValue("2026-12");
  const opciones = within(selector).getAllByRole("option");
  expect(opciones).toHaveLength(24);
  expect(opciones[0]).toHaveTextContent("diciembre 2026 (en curso)");
  expect(opciones[1]).toHaveTextContent("noviembre 2026");
  expect(opciones[23]).toHaveTextContent("enero 2025");
});

it("sin ?mes= arranca en el mes en curso", () => {
  mockQuery = "";
  pintar();
  expect(screen.getByLabelText("Mes")).toHaveValue("2026-12");
  expect(campo("Soporte")).toBeInTheDocument();
});

it("un ?mes= inválido o futuro se ignora", () => {
  mockQuery = "mes=2027-03";
  pintar();
  expect(screen.getByLabelText("Mes")).toHaveValue("2026-12");
});

it("cambiar el mes actualiza la URL y conserva los otros parámetros", () => {
  mockQuery = "mes=2026-12&x=1";
  pintar();
  fireEvent.change(screen.getByLabelText("Mes"), { target: { value: "2026-11" } });
  expect(mockReplace).toHaveBeenCalledWith("/superadmin/configuracion?mes=2026-11&x=1", { scroll: false });
});

it("cambiar de mes arranca un formulario nuevo con su propio requestId", async () => {
  mockPorMes["2026-12"] = inputs("2026-12", { values: valores({ supportPerClient: 12 }) });
  mockPorMes["2026-11"] = inputs("2026-11", { values: valores({ supportPerClient: 20 }) });
  mockGuardar.mockResolvedValue(inputs("2026-12"));
  const vista = pintar();
  guardar();
  await waitFor(() => expect(mockGuardar).toHaveBeenCalledTimes(1));
  const primero = mockGuardar.mock.calls[0][1].requestId;

  mockQuery = "mes=2026-11";
  vista.rerender(arbol());
  expect(campo("Soporte")).toHaveValue("20");
  guardar();
  await waitFor(() => expect(mockGuardar).toHaveBeenCalledTimes(2));
  expect(mockGuardar.mock.calls[1][0]).toBe("2026-11");
  expect(mockGuardar.mock.calls[1][1].requestId).not.toBe(primero);
});
