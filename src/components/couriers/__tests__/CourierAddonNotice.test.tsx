import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  type CourierAccess,
  daysLeft,
  formatCutoff,
  needsPaymentReminder,
  reminderStorageKey,
} from "@/lib/courierAccess";
import { CourierAddonGate, CourierAddonNotice, CourierAddonReminder } from "../CourierAddonNotice";

const mockGet = jest.fn();
jest.mock("@/lib/axiosAuth", () => ({
  __esModule: true,
  default: { get: (...args: unknown[]) => mockGet(...args) },
}));
jest.mock("@/lib/api", () => ({ API: { integrations: "http://int" } }));
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    auth: { accessToken: "t", company: { id: "c-1" }, user: { id: "u-1", companyId: "c-1" } },
  }),
}));

// 11/12/2026 10:00 en Lima. Solo se fija la fecha: los timers siguen reales para react-query.
const NOW = new Date("2026-12-11T15:00:00Z");
const CUTOFF = "2026-12-18T15:00:00.000Z";
const access = (patch: Partial<CourierAccess>): CourierAccess => ({
  state: "grace",
  allowed: true,
  graceUntil: CUTOFF,
  message: null,
  ...patch,
});

async function settle() {
  await waitFor(() => expect(mockGet).toHaveBeenCalled());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function renderWith(ui: React.ReactNode, data: CourierAccess) {
  mockGet.mockResolvedValue({ data });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  jest.useFakeTimers({
    now: NOW,
    doNotFake: [
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "setImmediate",
      "queueMicrotask",
      "nextTick",
    ],
  });
  window.localStorage.clear();
  mockGet.mockReset();
});
afterEach(() => jest.useRealTimers());

test("fecha de corte y días que quedan en hora de Lima", () => {
  expect(formatCutoff(CUTOFF)).toBe("18/12/2026");
  expect(daysLeft(CUTOFF, NOW)).toBe(7);
  // 23:30 de Lima del 11 ya es 12 en UTC: sigue siendo el día 11 en Lima.
  expect(daysLeft("2026-12-12T04:30:00Z", NOW)).toBe(0);
  expect(daysLeft("2026-12-10T15:00:00Z", NOW)).toBe(-1);
});

test("el recordatorio es para plazo de aviso o bloqueadas que ya usaban couriers", () => {
  expect(needsPaymentReminder(access({}))).toBe(true);
  expect(needsPaymentReminder(access({ state: "locked", allowed: false }))).toBe(true);
  expect(needsPaymentReminder(access({ state: "locked", allowed: false, graceUntil: null }))).toBe(
    false,
  );
  for (const state of ["paid", "pending_charge", "exempt", "unverified", "off"] as const) {
    expect(needsPaymentReminder(access({ state, graceUntil: null }))).toBe(false);
  }
  expect(needsPaymentReminder(undefined)).toBe(false);
});

test("ventana diaria: corte, días, precio, qué se corta y botón para pagar; «Entendido» la guarda hasta mañana", async () => {
  const { unmount } = renderWith(<CourierAddonReminder />, access({}));
  const dialog = await screen.findByTestId("courier-addon-reminder");
  expect(dialog).toHaveTextContent("18/12/2026");
  expect(dialog).toHaveTextContent("quedan 7 días");
  expect(dialog).toHaveTextContent("S/ 30");
  expect(dialog).toHaveTextContent(
    "cotizar y enviar pedidos con Shalom, Olva, Aliclik, EVA, MERCourier y Dinsides",
  );
  expect(screen.getByRole("link", { name: "Pagar S/ 30" })).toHaveAttribute(
    "href",
    "/configuracion/plan",
  );

  fireEvent.click(screen.getByRole("button", { name: "Entendido" }));
  expect(window.localStorage.getItem(reminderStorageKey("c-1"))).toBe("2026-12-11");
  expect(screen.queryByTestId("courier-addon-reminder")).toBeNull();
  unmount();

  // Mismo día: no vuelve a salir.
  const again = renderWith(<CourierAddonReminder />, access({}));
  await settle();
  expect(screen.queryByTestId("courier-addon-reminder")).toBeNull();
  again.unmount();

  // Al día siguiente vuelve.
  jest.setSystemTime(new Date("2026-12-12T15:00:00Z"));
  renderWith(<CourierAddonReminder />, access({}));
  expect(await screen.findByTestId("courier-addon-reminder")).toHaveTextContent("quedan 6 días");
});

test("pasada la fecha de corte sigue saliendo y dice que ya está cortado", async () => {
  renderWith(
    <CourierAddonReminder />,
    access({ state: "locked", allowed: false, graceUntil: "2026-12-04T15:00:00.000Z" }),
  );
  const dialog = await screen.findByTestId("courier-addon-reminder");
  expect(dialog).toHaveTextContent("Tus couriers ya están cortados");
  expect(dialog).toHaveTextContent("04/12/2026");
  expect(dialog).toHaveTextContent("Ya no puedes");
});

test.each(["exempt", "paid", "pending_charge", "unverified"] as const)(
  "sin ventana ni aviso para %s",
  async (state) => {
    renderWith(
      <>
        <CourierAddonReminder />
        <CourierAddonNotice />
      </>,
      access({ state, graceUntil: null }),
    );
    await settle();
    expect(mockGet).toHaveBeenCalledWith("http://int/courier-access", expect.anything());
    expect(screen.queryByTestId("courier-addon-reminder")).toBeNull();
    expect(screen.queryByTestId("courier-addon-notice")).toBeNull();
  },
);

test("página de courier en plazo de aviso: aviso con fecha de corte y todo usable", async () => {
  renderWith(
    <CourierAddonGate>
      <button type="button">Conectar</button>
    </CourierAddonGate>,
    access({}),
  );
  expect(await screen.findByTestId("courier-addon-notice")).toHaveTextContent(
    "antes del 18/12/2026",
  );
  expect(screen.getByRole("button", { name: "Conectar" })).toBeEnabled();
});

test("página de courier bloqueada: aviso rojo y botones deshabilitados", async () => {
  renderWith(
    <CourierAddonGate>
      <button type="button">Conectar</button>
    </CourierAddonGate>,
    access({ state: "locked", allowed: false, graceUntil: null }),
  );
  expect(await screen.findByTestId("courier-addon-notice")).toHaveTextContent(
    "Couriers bloqueados",
  );
  expect(screen.getByRole("button", { name: "Conectar" })).toBeDisabled();
  expect(screen.getByRole("link", { name: "Activar complemento" })).toHaveAttribute(
    "href",
    "/configuracion/plan",
  );
});

test("si no se puede consultar el candado no bloquea nada", async () => {
  mockGet.mockRejectedValue(new Error("caído"));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CourierAddonGate>
        <button type="button">Conectar</button>
      </CourierAddonGate>
    </QueryClientProvider>,
  );
  await screen.findByRole("button", { name: "Conectar" });
  expect(screen.getByRole("button", { name: "Conectar" })).toBeEnabled();
  expect(screen.queryByTestId("courier-addon-notice")).toBeNull();
});
