/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Tests: SendToShalomModal
 *
 * Comportamiento verificado:
 * 1. El dropdown de "Declaración jurada" se renderiza con el sentinel "__ninguna__"
 *    (label "Ninguna") como valor seleccionado por default.
 * 2. Las opciones del dropdown son la lista actual de Shalom Pro (desde 2026-12-04):
 *    "__ninguna__" (Ninguna) y los 8 valores con «(Uso personal)». NO existen los de la
 *    lista anterior ("Artículos de uso personal", "Ropa"…) ni "Mercadería general".
 * 3. Cada orden muestra el selector de modalidad (Terrestre activo por default).
 * 4. Al confirmar el envío con el default, axios.post recibe `declaracionJurada: ""`
 *    (el sentinel se mapea a vacío antes de enviar). Al seleccionar "Documentos (Uso personal)",
 *    el payload lleva ese mismo texto en `declaracionJurada`.
 * 5. Si la respuesta trae `shalomChangedToAereo: true`, se muestra el aviso de
 *    discrepancia en pantalla y se llama toast.warning con el texto correspondiente.
 * 6. Regresión: un re-render del padre (GuideDetailsModal) que pase una nueva
 *    referencia de `orders` (mismo contenido) DESPUÉS de un envío exitoso no
 *    debe hacer desaparecer la pantalla de éxito. Reproduce fielmente el bug
 *    real ya corregido (deps del useEffect de inicialización limitadas a
 *    `[open]`).
 * 7. Fallo total (ms-courier responde 200 OK con `success: false` porque
 *    `successCount === 0`): el componente ya no usa `res.data.success` como
 *    gate, así que igual procesa la respuesta y avisa con toast.warning con
 *    el detalle del error — pero NO dispara el flujo de éxito (onSuccess /
 *    pantalla de check); el modal se queda en la vista de configuración para
 *    que el usuario pueda corregir y reintentar.
 *
 * Work-arounds jsdom aplicados:
 * - @/components/ui/select → mock de <select> nativo para evitar problemas de
 *   ResizeObserver / pointer-events de Radix UI en jsdom.
 * - @/components/ui/dialog → mock que renderiza children directamente cuando open=true.
 * - window.open → mock para evitar errores del flujo de impresión.
 */

import React from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// ── Mocks de infraestructura ──────────────────────────────────────────────────

import { shalomSleep } from '../shalomSleep';
// Sin esperar de verdad entre grupos ni en las esperas por el freno de Shalom.
jest.mock('../shalomSleep', () => ({ shalomSleep: jest.fn(async () => undefined) }));

jest.mock('axios', () => ({
  default: {
    get: jest.fn(),
    post: jest.fn(),
    defaults: { withCredentials: false },
  },
  get: jest.fn(),
  post: jest.fn(),
  defaults: { withCredentials: false },
}));

jest.mock('sonner', () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
    warning: jest.fn(),
  },
}));

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: jest.fn(),
}));

// FEAT-40 F5: el modal de etiquetas, la única forma de imprimir las etiquetas de despacho.
let mockLabelsDialog: React.ReactNode = null;
const mockOpenLabels = jest.fn();
const mockCloseLabels = jest.fn();
jest.mock('@/components/order-labels/useOrderLabelPrint', () => ({
  useOrderLabelPrint: () => ({ open: mockOpenLabels, close: mockCloseLabels, dialog: mockLabelsDialog }),
}));

jest.mock('@/services/userService', () => ({
  getUserProfile: jest.fn(),
}));

// FEAT-39 T2/T6: la ficha del courier de la guía (solo se pide si la guía trae courierId).
jest.mock('@/features/shipping/shippingService', () => ({
  ...jest.requireActual('@/features/shipping/shippingService'),
  getCourierCard: jest.fn(),
}));

// FEAT-24 SEC: el costo cotizado se guarda con `PATCH order-header/:id` autenticado.
const mockAuthPatch = jest.fn();
// FEAT-24 SEC (sec6a): la búsqueda de agencias y la cotización (`/shalom/*` de ms-integrations) van con axiosAuth.
// Por defecto delegan en los mocks de axios, así los casos de siempre siguen armando sus respuestas en `axios.get`
// y `axios.post`; el bloque «sec6a» las separa para comprobar que no salen con axios sin token.
const delegateAuthGet = (...args: unknown[]) => (jest.requireMock('axios') as { get: jest.Mock }).get(...args);
const delegateAuthPost = (...args: unknown[]) => (jest.requireMock('axios') as { post: jest.Mock }).post(...args);
const mockAuthGet = jest.fn(delegateAuthGet);
const mockAuthPost = jest.fn(delegateAuthPost);
jest.mock('@/lib/axiosAuth', () => ({
  __esModule: true,
  default: {
    patch: (...args: unknown[]) => mockAuthPatch(...args),
    get: (...args: unknown[]) => mockAuthGet(...args),
    post: (...args: unknown[]) => mockAuthPost(...args),
  },
}));
jest.mock('@/utils/printShippingGuide', () => ({
  printShippingGuide: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/components/modals/ShalomShippingLabelsModal', () => ({
  __esModule: true,
  default: ({ open, orders }: { open: boolean; orders: unknown[] }) => open
    ? <div data-testid="shalom-label-orders">{JSON.stringify(orders)}</div>
    : null,
}));

// Mock de @/lib/api para que las URLs sean strings predecibles
jest.mock('@/lib/api', () => ({
  API: {
    integrations: 'http://integrations',
    courier: 'http://courier',
    productos: 'http://productos',
    companies: 'http://companies',
    ventas: 'http://ventas',
    clientes: 'http://clientes',
    inventory: 'http://inventory',
  },
}));

/**
 * Mock de Radix Select → <select> nativo.
 * Permite testear el valor inicial y los cambios con userEvent.selectOptions.
 */
jest.mock('@/components/ui/select', () => {
  const React = require('react');

  const Select = ({
    value,
    onValueChange,
    children,
  }: {
    value?: string;
    onValueChange?: (v: string) => void;
    children?: React.ReactNode;
  }) => {
    // Recoge los items hijos para renderizar <option>s
    const options: { value: string; label: string }[] = [];
    React.Children.forEach(children, (child: React.ReactElement<{ children?: React.ReactNode }>) => {
      if (!child || !child.props) return;
      // SelectContent wraps SelectItems
      if (child.props.children) {
        React.Children.forEach(child.props.children, (item: React.ReactElement<{ value?: string; children?: React.ReactNode }>) => {
          if (item && item.props && item.props.value !== undefined) {
            options.push({ value: item.props.value, label: item.props.children as string });
          }
        });
      }
    });
    return (
      <select
        value={value}
        onChange={(e) => onValueChange?.(e.target.value)}
        data-testid="select-mock"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    );
  };

  const SelectContent = ({ children }: { children?: React.ReactNode }) => <>{children}</>;
  const SelectItem = ({
    value,
    children,
  }: {
    value: string;
    children?: React.ReactNode;
  }) => <option value={value}>{children}</option>;
  const SelectTrigger = ({ children }: { children?: React.ReactNode }) => <>{children}</>;
  const SelectValue = ({ placeholder }: { placeholder?: string }) => (
    <span>{placeholder}</span>
  );

  return { Select, SelectContent, SelectItem, SelectTrigger, SelectValue };
});

/**
 * Mock de Radix Dialog → div simple.
 * Renderiza children directamente cuando open=true, ignorando portales/animaciones.
 */
jest.mock('@/components/ui/dialog', () => {
  const React = require('react');
  const Dialog = ({
    open,
    children,
  }: {
    open?: boolean;
    children?: React.ReactNode;
  }) => (open ? <div data-testid="dialog">{children}</div> : null);

  const DialogContent = ({ children }: { children?: React.ReactNode }) => (
    <div data-testid="dialog-content">{children}</div>
  );
  const DialogHeader = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  const DialogTitle = ({ children }: { children?: React.ReactNode }) => <h2>{children}</h2>;

  return { Dialog, DialogContent, DialogHeader, DialogTitle };
});

// Mock mínimo de lucide-react para no compilar SVGs en tests
jest.mock('lucide-react', () => ({
  CheckIcon: () => null,
  Loader2: () => null,
  Truck: () => null,
  AlertCircle: () => null,
  Package: () => null,
  CheckCircle2: () => null,
  Plus: () => null,
  Printer: () => null,
  FileText: () => null,
}));

// ── Imports bajo prueba (después de los mocks) ────────────────────────────────

import axios from 'axios';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { getUserProfile } from '@/services/userService';
import SendToShalomModal, { generateDistinctSecurityCodes, isValidSecurityCode } from '../SendToShalomModal';
import { printShippingGuide } from '@/utils/printShippingGuide';
import type { OrderLabelPrintRequest } from '@/components/order-labels/types';

const lastLabelsRequest = () => mockOpenLabels.mock.calls.at(-1)![0] as OrderLabelPrintRequest;

// ── Casts ─────────────────────────────────────────────────────────────────────

const mockAxiosPost = jest.mocked(axios.post);
const mockUseAuth = jest.mocked(useAuth);
const mockGetUserProfile = jest.mocked(getUserProfile);
const mockToast = toast as jest.Mocked<typeof toast>;

// ── Fixtures ──────────────────────────────────────────────────────────────────

const MOCK_AUTH = {
  auth: {
    user: { id: 'user-1' },
    company: { id: 'company-1', name: 'Powip Test', stores: [] },
    accessToken: 'fake-token',
  },
};

const MOCK_ORDER = {
  id: 'order-abc',
  orderNumber: 'ORD-001',
  customer: {
    fullName: 'Juan Pérez',
    dni: '12345678',
    phoneNumber: '987654321',
    address: 'Av. Test 123',
    district: 'Miraflores',
    city: 'Lima',
    province: 'Lima',
  },
};

/** Props mínimas para abrir el modal con una sola orden */
const BASE_PROPS = {
  open: true,
  onClose: jest.fn(),
  orders: [MOCK_ORDER],
  onSuccess: jest.fn(),
  guideId: 'guide-1',
  companyId: 'company-1',
};

// ── Helpers ───────────────────────────────────────────────────────────────────

async function renderModal(propOverrides: Partial<typeof BASE_PROPS> = {}) {
  const result = render(<SendToShalomModal {...BASE_PROPS} {...propOverrides} />);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return result;
}

it("shows the accepted agency as guidance without treating free text as a Shalom branch id", async () => {
  const delivery = { type: "AGENCY", department: "Ancash", province: "Huaraz", district: "Huaraz", address: "Av. Nueva 456", agency: "Agencia elegida Huaraz" };
  await renderModal({ orders: [{ ...MOCK_ORDER, delivery } as typeof MOCK_ORDER] });
  expect(screen.getAllByText(/Agencia elegida Huaraz/).length).toBeGreaterThan(0);
  const selects = screen.getAllByRole("combobox") as HTMLSelectElement[];
  expect(selects.some((select) => select.value === delivery.agency)).toBe(false);
});

/**
 * Agencia de prueba que retorna axios.get.
 * lugar_over se mapea a api_name en fetchAgencies, así que el <select>
 * tendrá <option value="LIMA">.
 */
const MOCK_AGENCY = {
  ter_id: 'ag-1',
  nombre: 'Agencia Lima',
  lugar_over: 'LIMA',
  lugar: 'Av. Lima 123',
  ter_aereo: 1,
};

/**
 * Completa todos los campos obligatorios (origen, código de seguridad
 * global, destino) para que allDestinationsSet=true y el botón "Confirmar y
 * enviar a Shalom" quede habilitado. Asume que el modal YA fue renderizado
 * (por `renderModal()` o por un wrapper equivalente, p.ej.
 * `GuideModalTestWrapper`) y que `axios.get` ya está mockeado para devolver
 * MOCK_AGENCY.
 *
 * Flujo:
 * 1. El useEffect dispara fetchAgencies para origen (distrito del perfil)
 *    y para destino (distrito del cliente de la orden).
 * 2. Esperamos a que las opciones 'LIMA' aparezcan en los <select>.
 * 3. Seleccionamos origen y destino.
 * 4. El código de seguridad global '1357' es válido y se propaga a cada orden.
 * 5. recipientDoc='12345678' (8 dígitos) y recipientPhone='987654321' (9 dígitos)
 *    ya están prellenados por los fixtures del MOCK_ORDER.
 * 6. Esperamos a que el botón se habilite.
 *
 * NOTA: solo soporta un único pedido con destino (un solo <select> de
 * destino) — suficiente para el único MOCK_ORDER que usa este archivo.
 */
async function fillValidForm(user: ReturnType<typeof userEvent.setup>, puedeEnviar = true) {
  // Esperar a que las opciones 'LIMA' aparezcan en al menos un <select> (origen)
  await waitFor(() => {
    const selects = screen.getAllByRole('combobox') as HTMLSelectElement[];
    const withLima = selects.filter((s) =>
      Array.from(s.options).some((o) => o.value === 'LIMA'),
    );
    expect(withLima.length).toBeGreaterThan(0);
  });

  // Identificar el select de origen (primer select con opción LIMA)
  const allSelects = screen.getAllByRole('combobox') as HTMLSelectElement[];
  const originSelect = allSelects.find((s) =>
    Array.from(s.options).some((o) => o.value === 'LIMA'),
  )!;

  await user.selectOptions(originSelect, 'LIMA');

  // Ingresar código de seguridad global válido
  // Hay dos inputs con placeholder "Ej: 1357": el global y el por-orden.
  // El global es el primero en el DOM (aparece antes de la tarjeta de orden).
  const securityInputs = screen.getAllByPlaceholderText('Ej: 1357') as HTMLInputElement[];
  const globalSecurityInput = securityInputs[0];
  await user.clear(globalSecurityInput);
  await user.type(globalSecurityInput, '1357');

  // Esperar a que aparezca el select de destino con opción LIMA
  await waitFor(() => {
    const selectsNow = screen.getAllByRole('combobox') as HTMLSelectElement[];
    const destOptions = selectsNow.filter(
      (s) =>
        s !== originSelect &&
        Array.from(s.options).some((o) => o.value === 'LIMA'),
    );
    expect(destOptions.length).toBeGreaterThan(0);
  });

  const allSelectsNow = screen.getAllByRole('combobox') as HTMLSelectElement[];
  const destSelect = allSelectsNow.find(
    (s) =>
      s !== originSelect &&
      Array.from(s.options).some((o) => o.value === 'LIMA'),
  )!;

  await user.selectOptions(destSelect!, 'LIMA');

  // Esperar a que el botón se habilite (allDestinationsSet = true)
  const sendBtn = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
  await waitFor(() => {
    if (puedeEnviar) expect(sendBtn).not.toBeDisabled();
  });

  return { originSelect, destSelect };
}

/**
 * Renderiza el modal (vía `renderModal()`, con las BASE_PROPS de este
 * archivo) y completa el formulario con `fillValidForm`. Ver ese helper para
 * el detalle del flujo.
 */
async function setupValidForm(propOverrides: Partial<typeof BASE_PROPS> = {}, puedeEnviar = true) {
  (axios.get as jest.Mock).mockResolvedValue({
    data: { success: true, data: [MOCK_AGENCY] },
  });

  const user = userEvent.setup();
  await renderModal(propOverrides);

  const { originSelect, destSelect } = await fillValidForm(user, puedeEnviar);

  return { user, originSelect, destSelect };
}

/** Tipo de pedido usado por el wrapper de regresión — mismo shape que MOCK_ORDER. */
type ShalomOrderFixture = typeof MOCK_ORDER;

/**
 * Wrapper de test que reproduce el patrón real de `GuideDetailsModal`: los
 * `orders` que recibe `SendToShalomModal` viven en un `useState` propio de
 * este wrapper y se derivan con `.filter()` en el cuerpo del render — igual
 * que `ordersDetails.filter(...)` en el componente real. Por eso CUALQUIER
 * re-render de este wrapper produce una referencia NUEVA de `orders`, aunque
 * el contenido no cambie.
 *
 * El botón "Simular fetchGuide" NO es parte de la UI real: es el gancho de
 * este harness para forzar, en un paso explícito y separado del envío, el
 * mismo tipo de re-render que dispara `fetchGuide()` en el padre real tras
 * `onSuccess()` (que en producción vuelve a pedir la guía al backend y
 * actualiza `ordersDetails` con una respuesta nueva, misma data, otra
 * referencia).
 */
function GuideModalTestWrapper({
  initialOrders,
  onSuccessSpy,
}: {
  initialOrders: ShalomOrderFixture[];
  onSuccessSpy: () => void;
}) {
  const [ordersState, setOrdersState] = React.useState(initialOrders);

  return (
    <>
      <SendToShalomModal
        open
        onClose={jest.fn()}
        orders={ordersState.filter(() => true)}
        onSuccess={onSuccessSpy}
        guideId="guide-1"
        companyId="company-1"
      />
      <button
        type="button"
        onClick={() =>
          setOrdersState((prev) => prev.map((order) => ({ ...order })))
        }
      >
        Simular fetchGuide
      </button>
    </>
  );
}

// ── Setup ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  jest.clearAllMocks();
  mockLabelsDialog = null;
  mockUseAuth.mockReturnValue(MOCK_AUTH as unknown as ReturnType<typeof useAuth>);
  mockGetUserProfile.mockResolvedValue({
    id: 'user-1',
    name: 'Juan',
    surname: 'Test',
    email: 'juan@test.com',
    district: 'Miraflores',
    status: true,
  });
  // axios.get: respuesta vacía por defecto para búsquedas de agencias
  (axios.get as jest.Mock).mockResolvedValue({
    data: { success: true, data: [] },
  });
  // window.open: mock para el flujo de impresión
  Object.defineProperty(window, 'open', {
    value: jest.fn().mockReturnValue({
      document: { write: jest.fn(), close: jest.fn() },
      focus: jest.fn(),
      print: jest.fn(),
    }),
    writable: true,
  });
});

afterEach(() => jest.restoreAllMocks());

describe('SendToShalomModal — private serialized guide', () => {
  const guide = {
    id: 'guide-1', guideNumber: 'G-1', storeId: 'store-1',
    orderIds: [MOCK_ORDER.id], status: 'CREADA' as const, courierName: 'Shalom',
    created_at: '2026-10-17T12:00:00Z', updated_at: '2026-10-17T12:00:00Z',
  };
  async function successfulModal(unitAssignmentStatus = 'CONFIRMED', withGuide = false) {
    const order = { ...MOCK_ORDER, unitAssignmentStatus, stockVersion: 2,
      ...(withGuide ? { grandTotal: 500, totals: { grandTotal: 500, totalPaid: 10, pendingAmount: 490 },
        payments: [{ id: 'payment-1', amount: 10, status: 'PAID' }],
        items: [{ productName: 'Header product', quantity: 1 }],
      } : {}),
    };
    (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY] } });
    mockAxiosPost.mockResolvedValue({ data: {
      success: true, summary: { total: 1, successful: 1, failed: 0 }, data: [], errors: [],
    } });
    const user = userEvent.setup();
    const view = render(<SendToShalomModal {...BASE_PROPS} orders={[order]} guide={withGuide ? guide : undefined} />);
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));
    await screen.findByRole('button', { name: /imprimir etiquetas/i });
    (axios.get as jest.Mock).mockClear();
    mockToast.success.mockClear();
    return { user, view, order };
  }

  const guideReceipt = () => ({
    orderId: MOCK_ORDER.id, companyId: 'company-1', status: 'EN_ENVIO',
    unitAssignmentStatus: 'CONFIRMED', unitCatalogValidated: true,
    stockVersion: 2, confirmedStockVersion: 2,
    items: [{ productName: 'Teléfono', quantity: 1, trackingMode: 'IMEI',
      unitIds: ['00000000-0000-4000-8000-000000000001'],
      units: [{ id: '00000000-0000-4000-8000-000000000001', code: '000000000000001', status: 'RESERVED' }],
    }],
    totals: { grandTotal: 999 }, payments: [],
  });

  it.each(['CONFIRMED', 'UNKNOWN'])('hydrates %s guide rows with authenticated unit snapshots while preserving finances and ordering', async (state) => {
    const { user, view, order } = await successfulModal(state, true);
    const normal = { ...order, id: 'normal-order', orderNumber: 'ORD-002', unitAssignmentStatus: 'NONE' };
    view.rerender(<SendToShalomModal {...BASE_PROPS} guide={guide} orders={[normal, order]} />);
    const receipt = guideReceipt();
    (axios.get as jest.Mock).mockResolvedValue({ data: receipt });
    const courierCallsBefore = mockAxiosPost.mock.calls.length;
    await user.click(screen.getByRole('button', { name: /^imprimir guía$/i }));
    await waitFor(() => expect(printShippingGuide).toHaveBeenCalledTimes(1));
    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(axios.get).toHaveBeenCalledWith(`http://ventas/order-header/manual/${MOCK_ORDER.id}/receipt`, {
      headers: { Authorization: 'Bearer fake-token' }, signal: expect.any(AbortSignal),
    });
    const [printedGuide, printedOrders, company, options] = jest.mocked(printShippingGuide).mock.calls[0];
    expect(printedGuide).toBe(guide);
    expect(printedOrders[0]).toBe(normal);
    expect(printedOrders[1]).toMatchObject({ id: order.id, grandTotal: 500, payments: order.payments,
      totals: order.totals, items: receipt.items, status: 'EN_ENVIO', unitAssignmentStatus: 'CONFIRMED',
      unitCatalogValidated: true, stockVersion: 2, confirmedStockVersion: 2,
    });
    expect(company).toBe(MOCK_AUTH.auth.company);
    expect(options).toEqual({ isCurrent: expect.any(Function), signal: expect.any(AbortSignal) });
    expect(mockAxiosPost).toHaveBeenCalledTimes(courierCallsBefore);
  });

  it('keeps NONE guide rows unchanged without any receipt fetch', async () => {
    const { user, order } = await successfulModal('NONE', true);
    await user.click(screen.getByRole('button', { name: /^imprimir guía$/i }));
    await waitFor(() => expect(printShippingGuide).toHaveBeenCalledTimes(1));
    expect(axios.get).not.toHaveBeenCalled();
    expect(jest.mocked(printShippingGuide).mock.calls[0][1][0]).toBe(order);
  });

  it('does not fall back to public receipts or headers after a private guide read fails', async () => {
    const { user } = await successfulModal('CONFIRMED', true);
    (axios.get as jest.Mock).mockRejectedValue({ response: { status: 401 } });
    await user.click(screen.getByRole('button', { name: /^imprimir guía$/i }));
    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith(expect.stringMatching(/imprimir la guía/)));
    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(printShippingGuide).not.toHaveBeenCalled();
  });

  it.each(['missing token', 'different owner'])('blocks guide printing with %s before any receipt request', async (caseName) => {
    const { user, view, order } = await successfulModal(caseName === 'different owner' ? 'NONE' : 'CONFIRMED', true);
    mockUseAuth.mockReturnValue({ auth: { ...MOCK_AUTH.auth,
      ...(caseName === 'missing token' ? { accessToken: null } : { user: { id: 'user-2' } }),
    } } as unknown as ReturnType<typeof useAuth>);
    view.rerender(<SendToShalomModal {...BASE_PROPS} orders={[order]} guide={guide} />);
    await user.click(screen.getByRole('button', { name: /^imprimir guía$/i }));
    expect(axios.get).not.toHaveBeenCalled();
    expect(printShippingGuide).not.toHaveBeenCalled();
  });

  it.each([
    { orderId: 'different-order' }, { companyId: 'different-company' }, { stockVersion: 1 }, { items: undefined },
  ])('rejects a guide receipt with invalid scope, identity, version or items %p', async (override) => {
    const { user } = await successfulModal('CONFIRMED', true);
    (axios.get as jest.Mock).mockResolvedValue({ data: { ...guideReceipt(), ...override } });
    await user.click(screen.getByRole('button', { name: /^imprimir guía$/i }));
    await waitFor(() => expect(mockToast.error).toHaveBeenCalled());
    expect(printShippingGuide).not.toHaveBeenCalled();
  });

  it.each(['company', 'user', 'token', 'version', 'guide', 'close'])('discards a late guide receipt after %s changes', async (change) => {
    const { user, view, order } = await successfulModal('CONFIRMED', true);
    let resolveReceipt!: (value: unknown) => void;
    (axios.get as jest.Mock).mockImplementation(() => new Promise(resolve => { resolveReceipt = resolve; }));
    await user.click(screen.getByRole('button', { name: /^imprimir guía$/i }));
    await waitFor(() => expect(axios.get).toHaveBeenCalledTimes(1));
    const signal = (jest.mocked(axios.get).mock.calls[0][1] as { signal: AbortSignal }).signal;
    if (['company', 'user', 'token'].includes(change)) mockUseAuth.mockReturnValue({ auth: {
      ...MOCK_AUTH.auth,
      ...(change === 'company' ? { company: { ...MOCK_AUTH.auth.company, id: 'company-2' } } : {}),
      ...(change === 'user' ? { user: { id: 'user-2' } } : {}),
      ...(change === 'token' ? { accessToken: 'new-token' } : {}),
    } } as unknown as ReturnType<typeof useAuth>);
    view.rerender(<SendToShalomModal {...BASE_PROPS} open={change !== 'close'}
      guide={change === 'guide' ? { ...guide, id: 'guide-2' } : guide}
      orders={[change === 'version' ? { ...order, stockVersion: 3 } : order]} />);
    await act(async () => resolveReceipt({ data: guideReceipt() }));
    expect(signal.aborted).toBe(true);
    expect(printShippingGuide).not.toHaveBeenCalled();
  });
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('SendToShalomModal', () => {
  // ── 1. Render inicial ───────────────────────────────────────────────────────

  describe('render inicial', () => {
    it('muestra el título "Enviar a Shalom Pro"', async () => {
      await renderModal();
      expect(screen.getByText('Enviar a Shalom Pro')).toBeInTheDocument();
    });

    it('muestra el label "Declaración jurada"', async () => {
      await renderModal();
      expect(screen.getByText(/declaración jurada/i)).toBeInTheDocument();
    });

    it('el dropdown de declaración jurada tiene el sentinel "__ninguna__" (Ninguna) como valor seleccionado por default', async () => {
      await renderModal();
      // El <select> mockeado tiene value=estado; buscamos el <select> que tenga la opción __ninguna__
      const selects = screen.getAllByRole('combobox') as HTMLSelectElement[];
      const djSelect = selects.find((s) =>
        Array.from(s.options).some((o) => o.value === '__ninguna__'),
      );
      expect(djSelect).toBeDefined();
      expect(djSelect!.value).toBe('__ninguna__');
    });

    it('renderiza las opciones de la lista actual de Shalom Pro y no las antiguas', async () => {
      await renderModal();
      const options = screen.getAllByRole('option');
      const optionValues = options.map((o) => (o as HTMLOptionElement).value);
      // Opciones nuevas que deben estar presentes
      expect(optionValues).toContain('__ninguna__');
      expect(optionValues).toContain('Documentos (Uso personal)');
      expect(optionValues).toContain('Ropa (Uso personal)');
      expect(optionValues).toContain('Electrodomésticos (Uso personal)');
      expect(optionValues).toContain('Calzado (Uso personal)');
      expect(optionValues).toContain('Herramientas / Ferretería (Uso personal)');
      // Opciones de la lista anterior (Shalom dejó de aceptarlas el 2026-12-04) que NO deben existir
      expect(optionValues).not.toContain('Artículos de uso personal');
      expect(optionValues).not.toContain('Ropa');
      expect(optionValues).not.toContain('Calzado');
      expect(optionValues).not.toContain('Mercadería general');
    });

    it('no muestra el mensaje "No hay pedidos seleccionados" cuando hay órdenes', async () => {
      await renderModal();
      expect(
        screen.queryByText('No hay pedidos seleccionados'),
      ).not.toBeInTheDocument();
    });

    it('muestra el mensaje vacío cuando orders=[]', async () => {
      await renderModal({ orders: [] });
      expect(screen.getByText('No hay pedidos seleccionados')).toBeInTheDocument();
    });
  });

  describe('búsqueda de agencias sin saturar Shalom', () => {
    const agencyCalls = () =>
      (axios.get as jest.Mock).mock.calls
        .map(([url]) => String(url))
        .filter((url) => url.includes('/shalom/agencies/search/'));

    it('varios pedidos del mismo distrito hacen una sola búsqueda al abrir', async () => {
      (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY] } });
      const second = { ...MOCK_ORDER, id: 'order-def', orderNumber: 'ORD-002' };
      const third = { ...MOCK_ORDER, id: 'order-ghi', orderNumber: 'ORD-003', customer: { ...MOCK_ORDER.customer, district: 'MIRAFLORES ' } };

      await renderModal({ orders: [MOCK_ORDER, second, third] });

      const miraflores = agencyCalls().filter((url) => /miraflores/i.test(decodeURIComponent(url)));
      expect(miraflores).toHaveLength(1);
    });

    it('al escribir en el buscador espera a que se deje de tipear (una llamada, no una por tecla)', async () => {
      (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY] } });
      const user = userEvent.setup();
      await renderModal();
      const before = agencyCalls().length;

      const originInput = screen.getByPlaceholderText('Lima, Arequipa, etc.');
      await user.clear(originInput);
      await user.type(originInput, 'Cusco');

      await waitFor(() => {
        expect(agencyCalls().length).toBe(before + 1);
      });
      expect(decodeURIComponent(agencyCalls().at(-1)!)).toMatch(/\/Cusco$/);
    });
  });

  // ── 2. Selector de modalidad por orden ─────────────────────────────────────

  describe('selector de modalidad de envío', () => {
    it('muestra el botón "Terrestre" por cada orden', async () => {
      await renderModal();
      expect(screen.getByRole('button', { name: /terrestre/i })).toBeInTheDocument();
    });

    it('muestra el botón "Aéreo" por cada orden', async () => {
      await renderModal();
      expect(screen.getByRole('button', { name: /aéreo/i })).toBeInTheDocument();
    });

    it('el botón "Terrestre" está activo por default (tiene clase de fondo activo)', async () => {
      await renderModal();
      const terrestreBtn = screen.getByRole('button', { name: /terrestre/i });
      // El componente usa bg-slate-700 cuando !data.aereo (default false)
      expect(terrestreBtn.className).toMatch(/bg-slate-700/);
    });

    it('el botón "Aéreo" no está activo por default', async () => {
      await renderModal();
      const aereoBtn = screen.getByRole('button', { name: /aéreo/i });
      // bg-sky-600 solo se aplica cuando aereo=true
      expect(aereoBtn.className).not.toMatch(/bg-sky-600/);
    });

    it('al hacer click en "Aéreo" cambia su estilo al estado activo', async () => {
      const user = userEvent.setup();
      await renderModal();
      const aereoBtn = screen.getByRole('button', { name: /aéreo/i });
      await user.click(aereoBtn);
      expect(aereoBtn.className).toMatch(/bg-sky-600/);
    });

    it('al hacer click en "Terrestre" después de "Aéreo" vuelve a ser activo', async () => {
      const user = userEvent.setup();
      await renderModal();
      const terrestreBtn = screen.getByRole('button', { name: /terrestre/i });
      const aereoBtn = screen.getByRole('button', { name: /aéreo/i });
      await user.click(aereoBtn);
      await user.click(terrestreBtn);
      expect(terrestreBtn.className).toMatch(/bg-slate-700/);
    });

    it('renderiza un selector de modalidad por cada orden en la lista', async () => {
      const orders = [
        { ...MOCK_ORDER, id: 'order-1', orderNumber: 'ORD-001' },
        { ...MOCK_ORDER, id: 'order-2', orderNumber: 'ORD-002' },
      ];
      await renderModal({ orders });
      expect(screen.getAllByRole('button', { name: /terrestre/i })).toHaveLength(2);
      expect(screen.getAllByRole('button', { name: /aéreo/i })).toHaveLength(2);
    });
  });

  // ── 3. Payload de handleSend ────────────────────────────────────────────────

  describe('handleSend — payload de axios.post', () => {
    it('llama a axios.post con el endpoint correcto al confirmar el envío', async () => {
      mockAxiosPost.mockResolvedValue({
        data: {
          success: true,
          summary: { total: 1, successful: 1, failed: 0 },
          data: [],
          errors: [],
        },
      });

      const { user } = await setupValidForm();

      const sendBtn = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
      expect(sendBtn).not.toBeDisabled();

      await user.click(sendBtn);

      await waitFor(() => {
        expect(mockAxiosPost).toHaveBeenCalledWith(
          expect.stringContaining('send-to-shalom'),
          expect.any(Object),
        );
      });
    });

    it('el payload lleva declaracionJurada="" cuando no se modifica el default (sentinel __ninguna__ se mapea a vacío)', async () => {
      mockAxiosPost.mockResolvedValue({
        data: {
          success: true,
          summary: { total: 1, successful: 1, failed: 0 },
          data: [],
          errors: [],
        },
      });

      const { user } = await setupValidForm();

      const sendBtn = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
      expect(sendBtn).not.toBeDisabled();

      await user.click(sendBtn);

      await waitFor(() => {
        // handleSend cotiza automáticamente antes de enviar si no se cotizó
        // a mano (ver SendToShalomModal), así que el POST a send-to-shalom
        // ya no es necesariamente calls[0] — se busca por URL.
        const sendCall = mockAxiosPost.mock.calls.find(([url]) =>
          String(url).includes('send-to-shalom'),
        )!;
        const [, payload] = sendCall as [unknown, { declaracionJurada?: string; packageDetails?: Record<string, { aereo?: boolean }> }];
        expect(payload).toHaveProperty('declaracionJurada', '');
      });
    });

    it('el payload lleva declaracionJurada="Documentos (Uso personal)" cuando el usuario selecciona esa opción', async () => {
      mockAxiosPost.mockResolvedValue({
        data: {
          success: true,
          summary: { total: 1, successful: 1, failed: 0 },
          data: [],
          errors: [],
        },
      });

      const { user } = await setupValidForm();

      // Buscar el <select> del dropdown de declaración jurada
      const allSelects = screen.getAllByRole('combobox') as HTMLSelectElement[];
      const djSelect = allSelects.find((s) =>
        Array.from(s.options).some((o) => o.value === '__ninguna__'),
      )!;
      await user.selectOptions(djSelect, 'Documentos (Uso personal)');

      const sendBtn = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
      expect(sendBtn).not.toBeDisabled();

      await user.click(sendBtn);

      await waitFor(() => {
        // handleSend cotiza automáticamente antes de enviar si no se cotizó
        // a mano (ver SendToShalomModal), así que el POST a send-to-shalom
        // ya no es necesariamente calls[0] — se busca por URL.
        const sendCall = mockAxiosPost.mock.calls.find(([url]) =>
          String(url).includes('send-to-shalom'),
        )!;
        const [, payload] = sendCall as [unknown, { declaracionJurada?: string; packageDetails?: Record<string, { aereo?: boolean }> }];
        expect(payload).toHaveProperty('declaracionJurada', 'Documentos (Uso personal)');
      });
    });

    it('el payload incluye packageDetails[orderId].aereo=false por default', async () => {
      mockAxiosPost.mockResolvedValue({
        data: {
          success: true,
          summary: { total: 1, successful: 1, failed: 0 },
          data: [],
          errors: [],
        },
      });

      const { user } = await setupValidForm();

      const sendBtn = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
      expect(sendBtn).not.toBeDisabled();

      await user.click(sendBtn);

      await waitFor(() => {
        // handleSend cotiza automáticamente antes de enviar si no se cotizó
        // a mano (ver SendToShalomModal), así que el POST a send-to-shalom
        // ya no es necesariamente calls[0] — se busca por URL.
        const sendCall = mockAxiosPost.mock.calls.find(([url]) =>
          String(url).includes('send-to-shalom'),
        )!;
        const [, payload] = sendCall as [unknown, { declaracionJurada?: string; packageDetails?: Record<string, { aereo?: boolean }> }];
        expect(payload.packageDetails![MOCK_ORDER.id].aereo).toBe(false);
      });
    });

    it('el payload incluye packageDetails[orderId].aereo=true cuando se selecciona Aéreo', async () => {
      mockAxiosPost.mockResolvedValue({
        data: {
          success: true,
          summary: { total: 1, successful: 1, failed: 0 },
          data: [],
          errors: [],
        },
      });

      const { user } = await setupValidForm();

      // Cambiar a modalidad aérea
      const aereoBtn = screen.getByRole('button', { name: /aéreo/i });
      await user.click(aereoBtn);

      const sendBtn = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
      expect(sendBtn).not.toBeDisabled();

      await user.click(sendBtn);

      await waitFor(() => {
        // handleSend cotiza automáticamente antes de enviar si no se cotizó
        // a mano (ver SendToShalomModal), así que el POST a send-to-shalom
        // ya no es necesariamente calls[0] — se busca por URL.
        const sendCall = mockAxiosPost.mock.calls.find(([url]) =>
          String(url).includes('send-to-shalom'),
        )!;
        const [, payload] = sendCall as [unknown, { declaracionJurada?: string; packageDetails?: Record<string, { aereo?: boolean }> }];
        expect(payload.packageDetails![MOCK_ORDER.id].aereo).toBe(true);
      });
    });

    it('FEAT-39 T2: manda lo cotizado a ms-courier y no reparte el costo por su cuenta (lo guarda ms-courier por pedido)', async () => {
      mockAuthPatch.mockResolvedValue({ data: {} });
      mockAxiosPost.mockImplementation(async (url: string) => String(url).includes('shalom/quote')
        ? { data: { success: true, data: { total_amount: 30 } } }
        : { data: { success: true, summary: { total: 1, successful: 1, failed: 0 }, data: [], errors: [] } });

      const { user } = await setupValidForm();
      await user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));

      await waitFor(() => {
        const sendCall = mockAxiosPost.mock.calls.find(([url]) => String(url).includes('send-to-shalom'));
        expect(sendCall?.[1]).toMatchObject({ quotedAmount: 30 });
      });
      expect(mockAuthPatch).not.toHaveBeenCalledWith(expect.stringContaining('/order-header/'), expect.objectContaining({ carrierShippingCost: expect.anything() }));
      expect((axios as unknown as { patch?: jest.Mock }).patch).toBeUndefined();
    });
  });

  // ── 3b. FEAT-24 SEC (sec6a): /shalom/* de ms-integrations con la sesión ─────

  describe('FEAT-24 SEC (sec6a) — agencias y cotización con la sesión', () => {
    afterEach(() => {
      mockAuthGet.mockImplementation(delegateAuthGet);
      mockAuthPost.mockImplementation(delegateAuthPost);
    });

    it('busca agencias y cotiza con axiosAuth; ninguna llamada a /shalom/* sale con axios sin token', async () => {
      mockAuthGet.mockImplementation(async () => ({ data: { success: true, data: [MOCK_AGENCY] } }));
      const sent = { data: { success: true, summary: { total: 1, successful: 1, failed: 0 }, data: [], errors: [] } };
      // El envío (send-to-shalom) también sale por axiosAuth.
      mockAuthPost.mockImplementation(async (url: unknown) =>
        String(url).includes('send-to-shalom') ? sent : { data: { success: true, data: { total_amount: 30 } } },
      );
      mockAuthPatch.mockResolvedValue({ data: {} });
      mockAxiosPost.mockResolvedValue(sent);

      const { user } = await setupValidForm();
      await user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));

      await waitFor(() => {
        expect(mockAuthPost).toHaveBeenCalledWith('http://integrations/shalom/quote', expect.any(Object));
      });
      expect(mockAuthGet).toHaveBeenCalledWith(expect.stringMatching(/^http:\/\/integrations\/shalom\/agencies\/search\//));
      const sinToken = [...(axios.get as jest.Mock).mock.calls, ...mockAxiosPost.mock.calls]
        .map(([url]) => String(url))
        .filter((url) => url.startsWith('http://integrations/shalom/'));
      expect(sinToken).toEqual([]);
    });

    it('envía a Shalom (send-to-shalom) con axiosAuth', async () => {
      const sent = { data: { success: true, summary: { total: 1, successful: 1, failed: 0 }, data: [], errors: [] } };
      mockAuthGet.mockImplementation(async () => ({ data: { success: true, data: [MOCK_AGENCY] } }));
      mockAuthPost.mockImplementation(async (url: unknown) =>
        String(url).includes('send-to-shalom') ? sent : { data: { success: true, data: { total_amount: 30 } } },
      );
      mockAuthPatch.mockResolvedValue({ data: {} });
      mockAxiosPost.mockResolvedValue(sent);

      const { user } = await setupValidForm();
      await user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));

      await waitFor(() => {
        expect(mockAuthPost).toHaveBeenCalledWith(
          expect.stringMatching(/^http:\/\/courier\/shipping-guides\/[^/]+\/send-to-shalom$/),
          expect.any(Object),
        );
      });
      const sinToken = mockAxiosPost.mock.calls
        .map(([url]) => String(url))
        .filter((url) => url.startsWith('http://courier/'));
      expect(sinToken).toEqual([]);
    });
  });

  // ── 4. Aviso de discrepancia aéreo ─────────────────────────────────────────

  describe('aviso de discrepancia shalomChangedToAereo', () => {
    it('llama a toast.warning cuando la respuesta incluye shalomChangedToAereo=true', async () => {
      mockAxiosPost.mockResolvedValue({
        data: {
          success: true,
          summary: { total: 1, successful: 1, failed: 0 },
          data: [
            {
              trackingNumber: 'TRACK-001',
              recipientName: 'Juan Pérez',
              shalomChangedToAereo: true,
            },
          ],
          errors: [],
        },
      });

      const { user } = await setupValidForm();

      const sendBtn = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
      expect(sendBtn).not.toBeDisabled();

      await user.click(sendBtn);

      await waitFor(() => {
        expect(mockToast.warning).toHaveBeenCalledWith(
          expect.stringContaining('cambiados a aéreo por Shalom'),
        );
      });
    });

    it('muestra el bloque de aviso de discrepancia en la pantalla de éxito', async () => {
      mockAxiosPost.mockResolvedValue({
        data: {
          success: true,
          summary: { total: 1, successful: 1, failed: 0 },
          data: [
            {
              trackingNumber: 'TRACK-001',
              recipientName: 'Juan Pérez',
              shalomChangedToAereo: true,
            },
          ],
          errors: [],
        },
      });

      const { user } = await setupValidForm();

      const sendBtn = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
      expect(sendBtn).not.toBeDisabled();

      await user.click(sendBtn);

      await waitFor(() => {
        expect(
          screen.getByText(/cambiado a aéreo por Shalom, no por Powip/i),
        ).toBeInTheDocument();
      });
    });

    it('muestra el título del bloque de aviso "Aviso: modalidad cambiada por Shalom"', async () => {
      mockAxiosPost.mockResolvedValue({
        data: {
          success: true,
          summary: { total: 1, successful: 1, failed: 0 },
          data: [
            {
              trackingNumber: 'TRACK-002',
              recipientName: 'Juan Pérez',
              shalomChangedToAereo: true,
            },
          ],
          errors: [],
        },
      });

      const { user } = await setupValidForm();

      const sendBtn = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
      expect(sendBtn).not.toBeDisabled();

      await user.click(sendBtn);

      await waitFor(() => {
        expect(
          screen.getByText(/aviso: modalidad cambiada por shalom/i),
        ).toBeInTheDocument();
      });
    });

    it('NO llama a toast.warning si ningún envío tiene shalomChangedToAereo=true', async () => {
      mockAxiosPost.mockResolvedValue({
        data: {
          success: true,
          summary: { total: 1, successful: 1, failed: 0 },
          data: [
            {
              trackingNumber: 'TRACK-003',
              recipientName: 'Juan Pérez',
              shalomChangedToAereo: false,
            },
          ],
          errors: [],
        },
      });

      const { user } = await setupValidForm();

      const sendBtn = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
      expect(sendBtn).not.toBeDisabled();

      await user.click(sendBtn);

      await waitFor(() => {
        expect(mockAxiosPost).toHaveBeenCalled();
      });

      expect(mockToast.warning).not.toHaveBeenCalledWith(
        expect.stringContaining('cambiados a aéreo por Shalom'),
      );
    });
  });

  // ── 5. Comportamiento de cierre y props ────────────────────────────────────

  describe('props y comportamiento del modal', () => {
    it('no renderiza el contenido cuando open=false', async () => {
      await renderModal({ open: false });
      expect(screen.queryByText('Enviar a Shalom Pro')).not.toBeInTheDocument();
    });

    it('muestra el número de orden del pedido', async () => {
      await renderModal();
      expect(screen.getByText(`#${MOCK_ORDER.orderNumber}`)).toBeInTheDocument();
    });

    it('muestra el nombre del cliente del pedido', async () => {
      await renderModal();
      expect(screen.getByText(MOCK_ORDER.customer.fullName)).toBeInTheDocument();
    });

    it('el botón de envío está deshabilitado inicialmente', async () => {
      await renderModal();
      const sendBtn = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
      expect(sendBtn).toBeDisabled();
    });

    it('llama a toast.error cuando axios.post falla', async () => {
      mockAxiosPost.mockRejectedValue({
        response: { data: { message: 'Error del servidor Shalom' } },
      });

      const { user } = await setupValidForm();

      const sendBtn = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
      expect(sendBtn).not.toBeDisabled();

      await user.click(sendBtn);

      await waitFor(() => {
        expect(mockToast.error).toHaveBeenCalledWith('Error del servidor Shalom');
      });
    });
  });

  // ── 6. Código de seguridad inválido ────────────────────────────────────────

  describe('validación del código de seguridad', () => {
    it('muestra el label "FALTANTE" cuando el código de seguridad está vacío', async () => {
      await renderModal();
      // Hay múltiples "FALTANTE" por los campos pendientes — verificamos que existe alguno
      expect(screen.getAllByText('FALTANTE').length).toBeGreaterThan(0);
    });

    it('llama a toast.error al ingresar un código de seguridad secuencial (ej: 1234)', async () => {
      const user = userEvent.setup();
      await renderModal();
      // Hay dos inputs con placeholder "Ej: 1357": el global (primero en DOM)
      // y el por-orden (segundo). Apuntamos al global, que es el que dispara
      // toast.error con el mensaje "Código inválido: no uses..."
      const securityInputs = screen.getAllByPlaceholderText('Ej: 1357') as HTMLInputElement[];
      const globalInput = securityInputs[0];
      await user.clear(globalInput);
      await user.type(globalInput, '1234');
      await waitFor(() => {
        expect(mockToast.error).toHaveBeenCalledWith(
          expect.stringContaining('Código inválido'),
        );
      });
    });

    it('llama a toast.error al ingresar un código de seguridad repetido (ej: 1111)', async () => {
      const user = userEvent.setup();
      await renderModal();
      // Apuntamos al input global (primero en DOM)
      const securityInputs = screen.getAllByPlaceholderText('Ej: 1357') as HTMLInputElement[];
      const globalInput = securityInputs[0];
      await user.clear(globalInput);
      await user.type(globalInput, '1111');
      await waitFor(() => {
        expect(mockToast.error).toHaveBeenCalledWith(
          expect.stringContaining('Código inválido'),
        );
      });
    });
  });

  // ── 7. Regresión: éxito no debe revertirse por re-render del padre ──────
  //
  // Reproduce el bug real de producción: GuideDetailsModal pasa `orders`
  // como `ordersDetails.filter(...)`, un array NUEVO en cada render del
  // padre. Un envío exitoso llama a `onSuccess()`, que en el padre dispara
  // `fetchGuide()` (actualiza `ordersDetails`), lo que crea una nueva
  // referencia de `orders` — con el bug viejo (`orders` en las deps del
  // useEffect de inicialización), eso re-disparaba el efecto, que hacía
  // `setIsSuccess(false)` y pisaba el `setIsSuccess(true)` recién hecho: el
  // modal mostraba la pantalla de éxito por un instante y volvía a la de
  // configuración (agencias/código de seguridad reseteados), como si el
  // envío hubiera fallado, aunque en el backend sí se había registrado
  // correctamente en Shalom.

  describe('regresión: la pantalla de éxito no debe revertirse por un re-render del padre', () => {
    it('mantiene la pantalla de éxito visible aunque el wrapper (imitando a GuideDetailsModal) re-renderice pasando una nueva referencia de `orders` con el mismo contenido', async () => {
      (axios.get as jest.Mock).mockResolvedValue({
        data: { success: true, data: [MOCK_AGENCY] },
      });
      mockAxiosPost.mockResolvedValue({
        data: {
          success: true,
          summary: { total: 1, successful: 1, failed: 0 },
          data: [],
          errors: [],
        },
      });

      const onSuccessSpy = jest.fn();
      const user = userEvent.setup();
      render(
        <GuideModalTestWrapper
          initialOrders={[MOCK_ORDER]}
          onSuccessSpy={onSuccessSpy}
        />,
      );

      await fillValidForm(user);

      const sendBtn = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
      await user.click(sendBtn);

      // Aparece la pantalla de éxito.
      expect(await screen.findByText('¡Registro Exitoso!')).toBeInTheDocument();
      expect(onSuccessSpy).toHaveBeenCalledTimes(1);

      // Paso explícito y POSTERIOR a que la pantalla de éxito ya está
      // confirmada en pantalla: simula lo que hace GuideDetailsModal real
      // (fetchGuide() tras onSuccess()) forzando un re-render del wrapper
      // que pasa una referencia NUEVA de `orders`, mismo contenido.
      await user.click(screen.getByRole('button', { name: /simular fetchguide/i }));

      // Con el bug viejo, este re-render disparaba de nuevo el efecto de
      // inicialización y el modal volvía a la pantalla de configuración
      // (agencia de origen/destino y código de seguridad reseteados) aunque
      // el envío a Shalom ya se hubiera completado. Con el fix (deps
      // limitadas a [open]), la pantalla de éxito debe seguir intacta.
      expect(screen.getByText('¡Registro Exitoso!')).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /confirmar y enviar a shalom/i }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText('Agencia de origen (tu tienda)'),
      ).not.toBeInTheDocument();
    });
  });

  // ── 8. Fallo total: success=false y successful=0 ───────────────────────────
  //
  // ms-courier calcula `success = successCount > 0`, así que un fallo total
  // (todos los envíos del lote fallan) resuelve la request HTTP con 200 OK
  // pero `res.data.success === false` y `summary.successful === 0`. Antes del
  // fix, el componente usaba `res.data.success` como gate para procesar la
  // respuesta, así que en este escenario no se ejecutaba ninguna rama de
  // feedback — silencio total para el usuario (bug). Ahora el procesamiento
  // de la respuesta (summary/enrichedErrors, toasts) corre siempre que la
  // request resuelva, y con successful=0 se debe:
  //   - avisar con toast.warning (no toast.success) con el detalle del error
  //   - NO disparar el flujo de éxito (onSuccess / pantalla de check): el
  //     modal permanece en la vista de configuración para reintentar.

  describe('fallo total: success=false y successful=0 (todos los envíos fallaron)', () => {
    const FAILED_ALL_RESPONSE = {
      data: {
        success: false,
        summary: { total: 1, successful: 0, failed: 1 },
        errors: [
          {
            index: 0,
            error: 'Error en Shalom API: No se pudo generar la guía',
            shipmentInfo: {
              recipientDoc: MOCK_ORDER.customer.dni,
              recipientName: MOCK_ORDER.customer.fullName,
            },
          },
        ],
        data: [],
      },
    };

    it('llama a toast.warning con el detalle del error (mensaje + descripción) cuando todos los envíos fallan', async () => {
      mockAxiosPost.mockResolvedValue(FAILED_ALL_RESPONSE);

      const { user } = await setupValidForm();

      const sendBtn = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
      expect(sendBtn).not.toBeDisabled();

      await user.click(sendBtn);

      await waitFor(() => {
        expect(mockToast.warning).toHaveBeenCalledWith(
          expect.stringContaining('0 de 1 procesados correctamente'),
          expect.objectContaining({
            description: expect.stringContaining('No se pudo generar la guía'),
          }),
        );
      });

      // El número de orden se cruza por DNI (recipientDoc) y se antepone
      // entre corchetes en la descripción del toast.
      expect(mockToast.warning).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          description: expect.stringContaining(`[${MOCK_ORDER.orderNumber}]`),
        }),
      );
    });

    it('NO llama a toast.success cuando falla el 100% de los envíos', async () => {
      mockAxiosPost.mockResolvedValue(FAILED_ALL_RESPONSE);

      const { user } = await setupValidForm();

      await user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));

      await waitFor(() => {
        expect(mockToast.warning).toHaveBeenCalled();
      });

      expect(mockToast.success).not.toHaveBeenCalled();
    });

    it('NO dispara el flujo de éxito (onSuccess ni pantalla de check) cuando falla el 100% de los envíos', async () => {
      mockAxiosPost.mockResolvedValue(FAILED_ALL_RESPONSE);

      const { user } = await setupValidForm();

      await user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));

      // Esperamos la señal de que la respuesta ya fue procesada.
      await waitFor(() => {
        expect(mockToast.warning).toHaveBeenCalled();
      });

      expect(BASE_PROPS.onSuccess).not.toHaveBeenCalled();
      expect(screen.queryByText('¡Registro Exitoso!')).not.toBeInTheDocument();
      expect(screen.queryByText('¡Registro Parcial!')).not.toBeInTheDocument();

      // El modal se queda en la vista de configuración (no la de éxito) para
      // que el usuario pueda corregir y reintentar.
      expect(
        screen.getByRole('button', { name: /confirmar y enviar a shalom/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByText('Agencia de origen (tu tienda)'),
      ).toBeInTheDocument();
    });
  });
});

describe('SendToShalomModal: etiqueta oficial de envío', () => {
  type LabelOrder = typeof MOCK_ORDER & {
    externalTrackingNumber?: string;
    shippingCode?: string;
    external_tracking_number?: string;
    shipping_code?: string;
  };
  const successResponse = {
    data: {
      success: true,
      summary: { total: 1, successful: 1, failed: 0 },
      data: [{ orderId: MOCK_ORDER.id, success: true }],
      trackingData: { [MOCK_ORDER.id]: { orderNumber: '101818469', orderCode: 'WJPH' } },
      errors: [],
    },
  };

  async function submitOrders(orders: LabelOrder[], response: unknown = successResponse) {
    (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY] } });
    mockAxiosPost.mockResolvedValue(response);
    const user = userEvent.setup();
    const props = { ...BASE_PROPS, orders };
    const view = render(<SendToShalomModal {...props} />);
    await waitFor(() => {
      const selects = screen.getAllByRole('combobox') as HTMLSelectElement[];
      expect(selects.filter(select => Array.from(select.options).some(option => option.value === 'LIMA'))).toHaveLength(orders.length + 1);
    });
    for (const select of screen.getAllByRole('combobox') as HTMLSelectElement[]) {
      if (Array.from(select.options).some(option => option.value === 'LIMA')) {
        await user.selectOptions(select, 'LIMA');
      }
    }
    await user.type(screen.getAllByPlaceholderText('Ej: 1357')[0], '1357');
    const send = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
    await waitFor(() => expect(send).toBeEnabled());
    await user.click(send);
    await screen.findByRole('button', { name: 'Etiqueta de envío Shalom' });
    return { user, view, props };
  }

  it('abre el documento oficial con el tracking nuevo aunque el padre aún conserve valores anteriores', async () => {
    const staleOrder = { ...MOCK_ORDER, externalTrackingNumber: 'OLD-GUIDE', shippingCode: 'OLD-CODE' };
    const { user } = await submitOrders([staleOrder]);
    expect(screen.getByRole('button', { name: /imprimir etiquetas de despacho/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Etiqueta de envío Shalom' }));
    expect(JSON.parse(screen.getByTestId('shalom-label-orders').textContent!)).toEqual([
      expect.objectContaining({ id: MOCK_ORDER.id, courier: 'Shalom', externalTrackingNumber: '101818469', shippingCode: 'WJPH' }),
    ]);
    expect(printShippingGuide).not.toHaveBeenCalled();
  });

  it('cruza respuestas desordenadas por ID y excluye al fallido sin descartar destinatarios homónimos', async () => {
    const orders = [MOCK_ORDER, { ...MOCK_ORDER, id: 'order-failed', orderNumber: 'ORD-002', customer: { ...MOCK_ORDER.customer, dni: '22345678' } },
      { ...MOCK_ORDER, id: 'order-third', orderNumber: 'ORD-003', customer: { ...MOCK_ORDER.customer, dni: '32345678' } }];
    const response = {
      data: {
        success: true,
        summary: { total: 3, successful: 2, failed: 1 },
        data: [{ orderId: 'order-third', success: true }, { orderId: 'order-failed', success: false }, { orderId: MOCK_ORDER.id, success: true }],
        trackingData: {
          'order-third': { orderNumber: '303838679', orderCode: 'THRD' },
          [MOCK_ORDER.id]: { orderNumber: '101818469', orderCode: 'FRST' },
        },
        errors: [{ index: 1, error: 'Destino inválido', shipmentInfo: { recipientName: MOCK_ORDER.customer.fullName, recipientDoc: '22345678' } }],
      },
    };
    const { user } = await submitOrders(orders, response);
    await user.click(screen.getByRole('button', { name: 'Etiqueta de envío Shalom' }));
    expect(JSON.parse(screen.getByTestId('shalom-label-orders').textContent!)).toEqual([
      expect.objectContaining({ id: MOCK_ORDER.id, externalTrackingNumber: '101818469', shippingCode: 'FRST' }),
      expect.objectContaining({ id: 'order-third', externalTrackingNumber: '303838679', shippingCode: 'THRD' }),
    ]);
  });

  it.each(['company', 'user', 'logout', 'close'])('oculta el rótulo abierto y sus datos anteriores al cambiar %s', async change => {
    const { user, view, props } = await submitOrders([MOCK_ORDER]);
    await user.click(screen.getByRole('button', { name: 'Etiqueta de envío Shalom' }));
    expect(screen.getByTestId('shalom-label-orders')).toBeInTheDocument();
    if (change === 'company') mockUseAuth.mockReturnValue({ ...MOCK_AUTH, auth: { ...MOCK_AUTH.auth, company: { ...MOCK_AUTH.auth.company, id: 'company-2' } } } as unknown as ReturnType<typeof useAuth>);
    if (change === 'user') mockUseAuth.mockReturnValue({ ...MOCK_AUTH, auth: { ...MOCK_AUTH.auth, user: { id: 'user-2' } } } as unknown as ReturnType<typeof useAuth>);
    if (change === 'logout') mockUseAuth.mockReturnValue({ auth: null } as ReturnType<typeof useAuth>);
    view.rerender(<SendToShalomModal {...props} open={change !== 'close'} />);
    expect(screen.queryByTestId('shalom-label-orders')).not.toBeInTheDocument();
    if (change !== 'close') expect(screen.getByRole('button', { name: 'Etiqueta de envío Shalom' })).toBeDisabled();
  });
});

describe('SendToShalomModal: adelantos sin aprobar antes de enviar', () => {
  const SEND_OK = { data: { success: true, summary: { total: 1, successful: 1, failed: 0 }, data: [], errors: [] } };
  const withPayments = (payments: Array<{ amount: number; status: string }>) =>
    ({ ...MOCK_ORDER, grandTotal: 179, payments }) as typeof MOCK_ORDER;
  const sendCalls = () => mockAxiosPost.mock.calls.filter(([url]) => String(url).includes('send-to-shalom'));

  async function openForm(order: typeof MOCK_ORDER) {
    (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY] } });
    mockAxiosPost.mockResolvedValue(SEND_OK);
    const user = userEvent.setup();
    await renderModal({ orders: [order] });
    await fillValidForm(user);
    return user;
  }
  const clickSend = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));

  it('avisa qué pedidos tienen adelanto sin aprobar y NO envía hasta que se confirme', async () => {
    const user = await openForm(withPayments([{ amount: 20, status: 'PENDING' }]));

    await clickSend(user);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('adelanto sin aprobar');
    expect(dialog).toHaveTextContent('ORD-001');
    expect(dialog).toHaveTextContent('S/ 20.00');
    expect(dialog).toHaveTextContent('S/ 179.00');
    expect(sendCalls()).toHaveLength(0);
  });

  it('"Enviar igual" continúa con el envío a Shalom', async () => {
    const user = await openForm(withPayments([{ amount: 20, status: 'PENDING' }]));
    await clickSend(user);

    await user.click(await screen.findByRole('button', { name: /enviar igual/i }));

    await waitFor(() => expect(sendCalls()).toHaveLength(1));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('"Cancelar" cierra el aviso sin enviar nada', async () => {
    const user = await openForm(withPayments([{ amount: 20, status: 'PENDING' }]));
    await clickSend(user);

    await user.click(await screen.findByRole('button', { name: /cancelar/i }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(sendCalls()).toHaveLength(0);
  });

  it('envía directo, sin aviso, cuando el adelanto ya está aprobado', async () => {
    const user = await openForm(withPayments([{ amount: 20, status: 'PAID' }]));

    await clickSend(user);

    await waitFor(() => expect(sendCalls()).toHaveLength(1));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('envía directo, sin aviso, cuando el pedido no tiene pagos', async () => {
    const user = await openForm(MOCK_ORDER);

    await clickSend(user);

    await waitFor(() => expect(sendCalls()).toHaveLength(1));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

// ── Agencia guardada en el pedido y código distinto por pedido ───────────────

const MOCK_AGENCY_SURCO = {
  ter_id: 'ag-2',
  nombre: 'Agencia Surco',
  lugar_over: 'SURCO',
  lugar: 'Av. Surco 456',
  ter_aereo: 0,
};

const withSavedAgency = (agency: string, agencyId?: string, overrides: Record<string, unknown> = {}) =>
  ({
    ...MOCK_ORDER,
    delivery: { type: 'AGENCY', district: 'Miraflores', address: 'Av. Test 123', agency, ...(agencyId ? { agencyId } : {}) },
    ...overrides,
  }) as typeof MOCK_ORDER;

// El <select> simulado no tiene opción vacía: sin valor muestra la primera (LIMA). Por eso la
// agencia guardada de estos casos es SURCO (la segunda): solo queda elegida si se precargó.
const selectsWithValue = (value: string) =>
  (screen.getAllByRole('combobox') as HTMLSelectElement[]).filter((s) => s.value === value);

const agencySearchTerms = () =>
  (axios.get as jest.Mock).mock.calls
    .map(([url]) => String(url))
    .filter((url) => url.includes('/shalom/agencies/search/'))
    .map((url) => decodeURIComponent(url.split('/shalom/agencies/search/')[1]));

describe('precarga de la agencia guardada en el pedido', () => {
  it('preselecciona la agencia por su id cuando el pedido la trae guardada', async () => {
    (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY, MOCK_AGENCY_SURCO] } });

    await renderModal({ orders: [withSavedAgency('Shalom — Nombre viejo', 'ag-2')] });

    await waitFor(() => expect(selectsWithValue('SURCO')).toHaveLength(1));
  });

  it('sin id, la preselecciona por el nombre guardado («Shalom — <nombre>»)', async () => {
    (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY, MOCK_AGENCY_SURCO] } });

    await renderModal({ orders: [withSavedAgency('Shalom — agencia surco')] });

    await waitFor(() => expect(selectsWithValue('SURCO')).toHaveLength(1));
  });

  it('si no está entre las del distrito, la busca una vez por su nombre y la preselecciona', async () => {
    (axios.get as jest.Mock).mockImplementation((url: string) =>
      Promise.resolve({
        data: {
          success: true,
          data: /Agencia%20Surco$/.test(String(url)) ? [MOCK_AGENCY_SURCO] : [MOCK_AGENCY],
        },
      }),
    );

    await renderModal({ orders: [withSavedAgency('Shalom — Agencia Surco', 'ag-2')] });

    await waitFor(() => expect(selectsWithValue('SURCO')).toHaveLength(1));
    expect(agencySearchTerms().filter((term) => term === 'Agencia Surco')).toHaveLength(1);
  });

  it('si la agencia guardada no existe en Shalom, deja el destino vacío y no repite búsquedas', async () => {
    (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY, MOCK_AGENCY_SURCO] } });

    await renderModal({ orders: [withSavedAgency('Shalom — Agencia Fantasma', 'ag-9')] });

    await waitFor(() => expect(agencySearchTerms()).toContain('Agencia Fantasma'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(selectsWithValue('SURCO')).toHaveLength(0);
    expect(agencySearchTerms().filter((term) => term === 'Agencia Fantasma')).toHaveLength(1);
  });

  it('si por el nombre no aparece, vuelve a las agencias del distrito', async () => {
    (axios.get as jest.Mock).mockImplementation((url: string) =>
      Promise.resolve({ data: { success: true, data: /Fantasma$/.test(String(url)) ? [] : [MOCK_AGENCY, MOCK_AGENCY_SURCO] } }),
    );

    await renderModal({ orders: [withSavedAgency('Shalom — Agencia Fantasma')] });

    await waitFor(() => expect(agencySearchTerms()).toContain('Agencia Fantasma'));
    await waitFor(() => expect(screen.getAllByPlaceholderText('Buscar distrito / provincia').some((i) => (i as HTMLInputElement).value === MOCK_ORDER.customer.district)).toBe(true));
  });

  it('con «SHALOM» a secas no busca esa palabra y sugiere la agencia escrita en la dirección', async () => {
    (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY, MOCK_AGENCY_SURCO] } });
    const user = userEvent.setup();

    await renderModal({
      orders: [withSavedAgency('SHALOM', undefined, { customer: { ...MOCK_ORDER.customer, address: 'SURCO SHALOM' } })],
    });

    await user.click(await screen.findByRole('button', { name: 'Usar Agencia Surco en ORD-001' }));
    expect(selectsWithValue('SURCO')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /^Usar / })).not.toBeInTheDocument();
    expect(agencySearchTerms()).not.toContain('SHALOM');
  });

  it('un pedido a domicilio (sin agencia guardada) no preselecciona nada', async () => {
    (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY, MOCK_AGENCY_SURCO] } });

    await renderModal();

    await waitFor(() => expect(agencySearchTerms().length).toBeGreaterThan(0));
    expect(selectsWithValue('SURCO')).toHaveLength(0);
  });

  it('el usuario puede cambiar la agencia precargada', async () => {
    (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY, MOCK_AGENCY_SURCO] } });
    const user = userEvent.setup();

    await renderModal({ orders: [withSavedAgency('Shalom — Agencia Surco', 'ag-2')] });
    await waitFor(() => expect(selectsWithValue('SURCO')).toHaveLength(1));
    const destSelect = selectsWithValue('SURCO')[0];

    await user.selectOptions(destSelect, 'LIMA');

    expect(destSelect.value).toBe('LIMA');
    expect(selectsWithValue('SURCO')).toHaveLength(0);
  });
});

describe('código de seguridad distinto por pedido', () => {
  const ORDER_2 = { ...MOCK_ORDER, id: 'order-def', orderNumber: 'ORD-002' };
  const ORDER_3 = { ...MOCK_ORDER, id: 'order-ghi', orderNumber: 'ORD-003' };
  const codeInputs = () => screen.getAllByPlaceholderText('Ej: 1357') as HTMLInputElement[];
  const generateButton = () => screen.getByRole('button', { name: /generar código distinto por pedido/i });

  it('generateDistinctSecurityCodes devuelve códigos de 4 dígitos, válidos y sin repetir', () => {
    const codes = generateDistinctSecurityCodes(200);

    expect(codes).toHaveLength(200);
    expect(new Set(codes).size).toBe(200);
    codes.forEach((code) => {
      expect(code).toMatch(/^\d{4}$/);
      expect(isValidSecurityCode(code)).toBe(true);
    });
  });

  it('el botón pone un código válido y distinto en cada pedido y deja vacío el campo general', async () => {
    const user = userEvent.setup();
    await renderModal({ orders: [MOCK_ORDER, ORDER_2, ORDER_3] });

    await user.click(generateButton());

    const [globalInput, ...perOrder] = codeInputs();
    expect(globalInput.value).toBe('');
    expect(perOrder).toHaveLength(3);
    const codes = perOrder.map((input) => input.value);
    expect(new Set(codes).size).toBe(3);
    codes.forEach((code) => expect(isValidSecurityCode(code)).toBe(true));
    expect(screen.getByText('— un código distinto por pedido')).toBeInTheDocument();
  });

  it('escribir un código en el campo general vuelve a aplicar el mismo a todos los pedidos', async () => {
    const user = userEvent.setup();
    await renderModal({ orders: [MOCK_ORDER, ORDER_2, ORDER_3] });
    await user.click(generateButton());

    await user.type(codeInputs()[0], '1357');

    await waitFor(() => {
      const [, ...perOrder] = codeInputs();
      expect(perOrder.map((input) => input.value)).toEqual(['1357', '1357', '1357']);
    });
    expect(screen.getAllByText('— aplica a todos los pedidos').length).toBeGreaterThan(0);
    expect(screen.queryByText('— un código distinto por pedido')).not.toBeInTheDocument();
  });

  it('envía a Shalom un código distinto por pedido, sin exigir el código general', async () => {
    (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY] } });
    mockAxiosPost.mockResolvedValue({
      data: { success: true, summary: { total: 2, successful: 2, failed: 0 }, data: [], errors: [] },
    });
    const user = userEvent.setup();
    await renderModal({ orders: [MOCK_ORDER, ORDER_2] });

    // Origen + destino de cada pedido: los tres <select> con la opción LIMA.
    await waitFor(() => {
      const withLima = (screen.getAllByRole('combobox') as HTMLSelectElement[]).filter((s) =>
        Array.from(s.options).some((o) => o.value === 'LIMA'),
      );
      expect(withLima).toHaveLength(3);
    });
    for (const select of (screen.getAllByRole('combobox') as HTMLSelectElement[]).filter((s) =>
      Array.from(s.options).some((o) => o.value === 'LIMA'),
    )) {
      await user.selectOptions(select, 'LIMA');
    }

    await user.click(generateButton());
    const [, ...perOrder] = codeInputs();
    const codes = perOrder.map((input) => input.value);

    const sendBtn = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
    await waitFor(() => expect(sendBtn).not.toBeDisabled());
    await user.click(sendBtn);

    await waitFor(() => {
      const sendCall = mockAxiosPost.mock.calls.find(([url]) => String(url).includes('send-to-shalom'))!;
      const [, payload] = sendCall as [unknown, { packageDetails: Record<string, { securityCode?: string }> }];
      expect(payload.packageDetails[MOCK_ORDER.id].securityCode).toBe(codes[0]);
      expect(payload.packageDetails[ORDER_2.id].securityCode).toBe(codes[1]);
      expect(codes[0]).not.toBe(codes[1]);
    });
  });
});

// ── Declaración jurada con RUC: reenvío con DNI solo del pedido que falló ────────
//
// Shalom responde «La declaración jurada solo es para persona natural» cuando el
// destinatario va con RUC. El modal ofrece escribir el DNI y reenvía solo ese pedido
// (`onlyOrderIds`), con el DNI en `packageDetails[orderId].recipientDoc`. El cliente no
// se modifica.
describe('SendToShalomModal: declaración jurada con RUC (reenvío con DNI)', () => {
  const RUC_ORDER = {
    ...MOCK_ORDER,
    id: 'order-ruc',
    orderNumber: 'ORD-RUC',
    customer: { ...MOCK_ORDER.customer, dni: '20123456789', fullName: 'Empresa Test SAC' },
  };
  const PERSONA_NATURAL_MSG = 'Error en Shalom API: La declaración jurada solo es para persona natural';
  const HINT =
    'Si desea continuar con la declaración jurada, ingrese el DNI del cliente (actualmente solo tiene RUC)';

  const failedResponse = (doc: string) => ({
    data: {
      success: false,
      summary: { total: 1, successful: 0, failed: 1 },
      errors: [
        {
          index: 0,
          orderId: 'order-ruc',
          error: PERSONA_NATURAL_MSG,
          shipmentInfo: { recipientDoc: doc, recipientName: 'Empresa Test SAC' },
        },
      ],
      data: [],
    },
  });

  /** El reenvío lleva el DNI del cliente en vez del RUC (todos los envíos llevan `onlyOrderIds`). */
  const isDniResend = (body: unknown) => {
    const payload = body as { onlyOrderIds?: string[]; packageDetails?: Record<string, { recipientDoc?: string }> };
    return payload?.onlyOrderIds?.[0] === 'order-ruc' && payload.packageDetails?.['order-ruc']?.recipientDoc === '87654321';
  };

  async function setupRucForm(declaracion: string | null) {
    (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY] } });
    const user = userEvent.setup();
    await renderModal({ orders: [RUC_ORDER] });
    await fillValidForm(user);
    if (declaracion) {
      const djSelect = (screen.getAllByRole('combobox') as HTMLSelectElement[]).find((s) =>
        Array.from(s.options).some((o) => o.value === '__ninguna__'),
      )!;
      await user.selectOptions(djSelect, declaracion);
    }
    return { user };
  }

  it('muestra el texto y el campo DNI debajo del error y reenvía solo ese pedido con el DNI', async () => {
    mockAxiosPost.mockImplementation(async (url: string, body?: unknown) => {
      if (String(url).includes('send-to-shalom') && isDniResend(body)) {
        return {
          data: {
            success: true,
            summary: { total: 1, successful: 1, failed: 0 },
            errors: [],
            data: [{ orderId: 'order-ruc', success: true, ose_id: 99, orderNumber: 'ORD-RUC' }],
            trackingData: { 'order-ruc': { ose_id: 99 } },
          },
        };
      }
      return failedResponse('20123456789');
    });

    const { user } = await setupRucForm('Ropa (Uso personal)');
    await user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));

    expect(await screen.findByText(HINT)).toBeInTheDocument();
    expect(screen.getByTestId('shalom-send-errors-panel')).toHaveTextContent(
      'La declaración jurada solo es para persona natural',
    );

    const retryBtn = screen.getByRole('button', { name: /reenviar con dni/i });
    expect(retryBtn).toBeDisabled();
    await user.type(screen.getByLabelText('DNI del cliente'), '87654321');
    expect(retryBtn).not.toBeDisabled();
    await user.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByText('¡Registro Exitoso!')).toBeInTheDocument();
    });

    const retryCall = mockAxiosPost.mock.calls.find(
      ([url, body]) =>
        String(url).includes('send-to-shalom') && isDniResend(body),
    )!;
    const [, payload] = retryCall as [
      unknown,
      {
        onlyOrderIds: string[];
        declaracionJurada: string;
        packageDetails: Record<string, { recipientDoc: string }>;
        orderDestinations: Record<string, string>;
      },
    ];
    expect(payload.onlyOrderIds).toEqual(['order-ruc']);
    expect(payload.declaracionJurada).toBe('Ropa (Uso personal)');
    expect(payload.packageDetails['order-ruc'].recipientDoc).toBe('87654321');
    expect(Object.keys(payload.orderDestinations)).toEqual(['order-ruc']);
    expect(BASE_PROPS.onSuccess).toHaveBeenCalled();
    // No se edita el cliente (el RUC sigue para la facturación).
    expect(mockAuthPatch).not.toHaveBeenCalledWith(
      expect.stringContaining('/client'),
      expect.anything(),
    );
  });

  it('no ofrece el DNI si no hay declaración jurada elegida', async () => {
    mockAxiosPost.mockResolvedValue(failedResponse('20123456789'));
    const { user } = await setupRucForm(null);
    await user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));

    expect(await screen.findByTestId('shalom-send-errors-panel')).toBeInTheDocument();
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
  });

  it('no ofrece el DNI si el pedido ya se envió con DNI (8 dígitos)', async () => {
    mockAxiosPost.mockResolvedValue(failedResponse('12345678'));
    (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY] } });
    const user = userEvent.setup();
    await renderModal({ orders: [{ ...RUC_ORDER, customer: { ...RUC_ORDER.customer, dni: '12345678' } }] });
    await fillValidForm(user);
    const djSelect = (screen.getAllByRole('combobox') as HTMLSelectElement[]).find((s) =>
      Array.from(s.options).some((o) => o.value === '__ninguna__'),
    )!;
    await user.selectOptions(djSelect, 'Ropa (Uso personal)');
    await user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));

    expect(await screen.findByTestId('shalom-send-errors-panel')).toBeInTheDocument();
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
  });

  it('si Shalom vuelve a fallar con el DNI, muestra el nuevo error y no pasa a éxito', async () => {
    mockAxiosPost.mockImplementation(async (url: string, body?: unknown) => {
      if (String(url).includes('send-to-shalom') && isDniResend(body)) {
        return {
          data: {
            success: false,
            summary: { total: 1, successful: 0, failed: 1 },
            errors: [{ index: 0, orderId: 'order-ruc', error: 'Error en Shalom API: DNI no válido' }],
            data: [],
          },
        };
      }
      return failedResponse('20123456789');
    });

    const { user } = await setupRucForm('Ropa (Uso personal)');
    await user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));
    await user.type(await screen.findByLabelText('DNI del cliente'), '87654321');
    await user.click(screen.getByRole('button', { name: /reenviar con dni/i }));

    await waitFor(() => {
      expect(screen.getByTestId('shalom-send-errors-panel')).toHaveTextContent('DNI no válido');
    });
    expect(screen.queryByText('¡Registro Exitoso!')).not.toBeInTheDocument();
    expect(mockToast.error).toHaveBeenCalledWith(expect.stringContaining('DNI no válido'));
  });

  // El reenvío de un pedido también va con axiosAuth.
  // `axiosAuth.post` delega en el mock de `axios.post`, así que la llamada tiene que aparecer en `mockAuthPost`.
  it('reenvía con DNI por axiosAuth (con la sesión)', async () => {
    mockAxiosPost.mockImplementation(async (url: string, body?: unknown) => {
      if (String(url).includes('send-to-shalom') && isDniResend(body)) {
        return {
          data: {
            success: true,
            summary: { total: 1, successful: 1, failed: 0 },
            errors: [],
            data: [{ orderId: 'order-ruc', success: true, ose_id: 99, orderNumber: 'ORD-RUC' }],
          },
        };
      }
      return failedResponse('20123456789');
    });

    const { user } = await setupRucForm('Ropa (Uso personal)');
    await user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));
    await user.type(await screen.findByLabelText('DNI del cliente'), '87654321');
    await user.click(screen.getByRole('button', { name: /reenviar con dni/i }));

    await waitFor(() => {
      expect(screen.getByText('¡Registro Exitoso!')).toBeInTheDocument();
    });
    const resendConSesion = mockAuthPost.mock.calls.filter(
      ([url, body]) =>
        /^http:\/\/courier\/shipping-guides\/[^/]+\/send-to-shalom$/.test(String(url)) &&
        isDniResend(body),
    );
    expect(resendConSesion).toHaveLength(1);
  });
});

// ── Envío en grupos y sin guías duplicadas (incidente 30-11-2026) ────────────────
describe('SendToShalomModal: envío en grupos y pedidos que ya tienen guía', () => {
  const buildOrders = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      ...MOCK_ORDER,
      id: `order-${i + 1}`,
      orderNumber: `ORD-${i + 1}`,
      customer: { ...MOCK_ORDER.customer, fullName: `Cliente ${i + 1}` },
    }));

  type Payload = {
    onlyOrderIds?: string[];
    reRegisterOrderIds?: string[];
    orderDestinations: Record<string, string>;
    packageDetails: Record<string, unknown>;
  };
  const sendPayloads = () =>
    mockAxiosPost.mock.calls
      .filter(([url]) => String(url).includes('send-to-shalom'))
      .map(([, body]) => body as Payload);

  /** Responde como ms-courier; `already` son los pedidos que ya tenían guía. */
  const mockCourier = (already: Record<string, object> = {}) =>
    mockAxiosPost.mockImplementation(async (url: string, body?: unknown) => {
      if (String(url).includes('shalom/quote')) return { data: { success: true, data: { total_amount: 120 } } };
      const payload = body as Payload;
      const ids = Object.keys(payload.orderDestinations);
      const isAlready = (id: string) => already[id] && !payload.reRegisterOrderIds?.includes(id);
      const alreadyIds = ids.filter(isAlready);
      return {
        data: {
          success: true,
          summary: { total: ids.length, successful: ids.length, failed: 0, alreadyRegistered: alreadyIds.length },
          errors: [],
          data: ids.map((id) =>
            isAlready(id)
              ? { orderId: id, success: true, alreadyRegistered: true, ...already[id] }
              : { orderId: id, success: true },
          ),
          trackingData: Object.fromEntries(ids.map((id) => [id, { orderNumber: `N-${id}` }])),
        },
      };
    });

  async function openWith(count: number) {
    (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY] } });
    mockAuthPatch.mockResolvedValue({ data: {} });
    const user = userEvent.setup();
    await renderModal({ orders: buildOrders(count) });
    await waitFor(() => {
      const withLima = (screen.getAllByRole('combobox') as HTMLSelectElement[]).filter((s) =>
        Array.from(s.options).some((o) => o.value === 'LIMA'),
      );
      expect(withLima).toHaveLength(count + 1);
    });
    for (const select of screen.getAllByRole('combobox') as HTMLSelectElement[]) {
      if (Array.from(select.options).some((o) => o.value === 'LIMA')) await user.selectOptions(select, 'LIMA');
    }
    await user.type((screen.getAllByPlaceholderText('Ej: 1357') as HTMLInputElement[])[0], '1357');
    const button = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
    await waitFor(() => expect(button).not.toBeDisabled());
    return { user, send: () => user.click(button) };
  }

  beforeEach(() => {
    mockAxiosPost.mockReset();
    mockAuthPatch.mockReset();
  });

  /** Shalom frena en `order-3` la primera vez: ese y los que siguen no crearon guía. */
  const mockThrottledOnce = () => {
    mockCourier();
    const ok = mockAxiosPost.getMockImplementation()!;
    let sends = 0;
    mockAxiosPost.mockImplementation(async (url: string, body?: unknown) => {
      if (!String(url).includes('send-to-shalom') || sends++ > 0) return ok(url, body);
      const [first, second, ...rest] = Object.keys((body as Payload).orderDestinations);
      return {
        data: {
          success: true,
          summary: { total: rest.length + 2, successful: 2, failed: rest.length },
          data: [first, second].map((orderId) => ({ orderId, success: true })),
          errors: rest.map((orderId) => ({ orderId, error: '429', throttled: true, retrySafe: true })),
        },
      };
    });
  };

  it('ante el freno de Shalom avisa cuánto falta, sigue solo y no repite las guías creadas', async () => {
    mockThrottledOnce();
    let resume: () => void = () => undefined;
    jest.mocked(shalomSleep).mockImplementationOnce(() => new Promise<void>((r) => (resume = r)));
    const { send } = await openWith(4);
    await send();

    expect(await screen.findByText(/Shalom pidió esperar, seguimos en/)).toBeInTheDocument();
    expect(screen.getByText(/Van 2 de 4\. Faltan 2\./)).toBeInTheDocument();
    await act(async () => resume());

    expect(await screen.findByText('¡Registro Exitoso!')).toBeInTheDocument();
    expect(sendPayloads().map((p) => p.onlyOrderIds)).toEqual([
      ['order-1', 'order-2', 'order-3', 'order-4'],
      ['order-3', 'order-4'],
    ]);
  });

  it('«Cancelar espera» no manda más y deja los pendientes a la vista', async () => {
    mockThrottledOnce();
    jest.mocked(shalomSleep).mockImplementationOnce(
      (_ms, signal) => new Promise<void>((r) => signal?.addEventListener('abort', () => r())),
    );
    const { user, send } = await openWith(4);
    await send();
    await user.click(await screen.findByRole('button', { name: 'Cancelar espera' }));

    expect(await screen.findByText('¡Registro Parcial!')).toBeInTheDocument();
    expect(screen.getAllByText(/detuviste el envío/).length).toBeGreaterThan(0);
    expect(sendPayloads()).toHaveLength(1);
  });

  it('con más de 5 pedidos manda grupos con solo sus pedidos y muestra el avance', async () => {
    mockCourier();
    const { send } = await openWith(7);
    await send();

    expect(await screen.findByText('¡Registro Exitoso!')).toBeInTheDocument();
    const payloads = sendPayloads();
    expect(payloads.map((p) => p.onlyOrderIds)).toEqual([
      ['order-1', 'order-2', 'order-3', 'order-4', 'order-5'],
      ['order-6', 'order-7'],
    ]);
    expect(Object.keys(payloads[1].packageDetails)).toEqual(['order-6', 'order-7']);
    expect(screen.getByText('N-order-7')).toBeInTheDocument();
  });

  // Con 5 pedidos o menos también se indica cuáles: el modal puede tener solo los marcados de la guía y,
  // sin la lista, ms-courier toma todos los de la guía → «Falta la agencia de destino» de otro pedido.
  it('con 5 pedidos o menos manda igual la lista de sus pedidos (onlyOrderIds)', async () => {
    mockCourier();
    const { send } = await openWith(2);
    await send();

    expect(await screen.findByText('¡Registro Exitoso!')).toBeInTheDocument();
    expect(sendPayloads().map((p) => p.onlyOrderIds)).toEqual([['order-1', 'order-2']]);
  });

  it('muestra cuántos pedidos van mientras envía', async () => {
    mockCourier();
    const respond = mockAxiosPost.getMockImplementation()!;
    let release: () => void = () => undefined;
    mockAxiosPost.mockImplementation(async (url: string, body?: unknown) => {
      if ((body as Payload)?.onlyOrderIds?.includes('order-6')) await new Promise<void>((r) => (release = r));
      return respond(url, body);
    });
    const { send } = await openWith(7);
    await send();

    expect(await screen.findByText(/Enviando 5 de 7/)).toBeInTheDocument();
    await act(async () => release());
    expect(await screen.findByText('¡Registro Exitoso!')).toBeInTheDocument();
  });

  it('avisa los pedidos que ya tenían guía y no les pisa el costo', async () => {
    mockCourier({ 'order-1': { orderNumber: '105935474', pickupKeyUnknown: true } });
    const { send } = await openWith(2);
    await send();

    const panel = await screen.findByTestId('shalom-already-registered');
    expect(panel).toHaveTextContent('ORD-1');
    expect(panel).toHaveTextContent('105935474');
    expect(panel).toHaveTextContent('clave de recojo');
    expect(panel).not.toHaveTextContent('ORD-2');
    // FEAT-39 T2: el frontend ya no reparte lo cotizado; ms-courier guarda el precio de Shalom de cada pedido.
    expect(mockAuthPatch).not.toHaveBeenCalledWith(expect.stringContaining('/order-header/'), expect.objectContaining({ carrierShippingCost: expect.anything() }));
  });

  it('si todos ya tenían guía no dice que se generaron guías nuevas', async () => {
    mockCourier({ 'order-1': { orderNumber: '105935474' } });
    const { send } = await openWith(1);
    await send();

    expect(await screen.findByText('Estos pedidos ya tenían guía')).toBeInTheDocument();
    expect(screen.queryByText('¡Registro Exitoso!')).not.toBeInTheDocument();
    expect(mockToast.success).not.toHaveBeenCalledWith(expect.stringContaining('han sido generadas'));
  });

  it('registrar otra guía pide confirmación y manda reRegisterOrderIds solo de ese pedido', async () => {
    mockCourier({ 'order-1': { orderNumber: '105935474' } });
    const { user, send } = await openWith(2);
    await send();

    await user.click(await screen.findByRole('button', { name: /registrar otra guía/i }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('105935474');
    expect(sendPayloads()).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: /sí, registrar otra/i }));
    await waitFor(() => expect(sendPayloads()).toHaveLength(2));
    expect(sendPayloads()[1]).toMatchObject({ onlyOrderIds: ['order-1'], reRegisterOrderIds: ['order-1'] });
    expect(Object.keys(sendPayloads()[1].packageDetails)).toEqual(['order-1']);
    await waitFor(() => expect(screen.queryByTestId('shalom-already-registered')).not.toBeInTheDocument());
  });

  it('cancelar la confirmación no manda nada', async () => {
    mockCourier({ 'order-1': { orderNumber: '105935474' } });
    const { user, send } = await openWith(2);
    await send();

    await user.click(await screen.findByRole('button', { name: /registrar otra guía/i }));
    await user.click(await screen.findByRole('button', { name: /cancelar/i }));
    expect(sendPayloads()).toHaveLength(1);
  });
});

// ── FEAT-39 T6 (6.11): la ficha de Shalom y la venta, con sus pastillas ──────

describe('FEAT-39 T6: precarga de la ficha de Shalom y de la venta', () => {
  const { getCourierCard } = jest.requireMock('@/features/shipping/shippingService') as { getCourierCard: jest.Mock };
  const FROM_CARD = 'De la ficha de Shalom';
  const FROM_SALE = 'de la venta';
  const CARD_PRO = { originAgencyName: 'LIMA', content: 'PAQUETE S', weightKg: 2, declaracionTipo: 'Ropa (Uso personal)' };
  const shalomCard = (proDefaults: Record<string, unknown>) => ({ profile: { integration: 'SHALOM', proDefaults } });
  const selectWithOption = (value: string) =>
    (screen.getAllByRole('combobox') as HTMLSelectElement[]).find((s) => Array.from(s.options).some((o) => o.value === value))!;
  const declaracionSelect = () => selectWithOption('__ninguna__');
  const packageSelect = () => selectWithOption('PAQUETE XXS');

  async function renderWithCard(orders: (typeof MOCK_ORDER)[] = [MOCK_ORDER]) {
    const result = render(
      <SendToShalomModal {...BASE_PROPS} orders={orders} guide={{ id: 'guide-1', courierId: 'cour-1' } as never} />,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    return result;
  }

  beforeEach(() => {
    (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY, MOCK_AGENCY_SURCO] } });
  });

  it('precarga agencia de origen, declaración y paquete de la ficha, cada uno con su pastilla', async () => {
    getCourierCard.mockResolvedValue(shalomCard(CARD_PRO));

    await renderWithCard();

    await waitFor(() => expect(screen.getAllByText(FROM_CARD)).toHaveLength(3));
    expect(getCourierCard).toHaveBeenCalledWith('company-1', 'cour-1', expect.anything());
    expect(declaracionSelect().value).toBe('Ropa (Uso personal)');
    expect(packageSelect().value).toBe('PAQUETE S');
    expect(screen.getByDisplayValue('2')).toBeInTheDocument();
    expect(selectsWithValue('LIMA')[0]).toBeDefined();
  });

  it('cada pastilla de la ficha desaparece al editar su campo', async () => {
    getCourierCard.mockResolvedValue(shalomCard(CARD_PRO));
    const user = userEvent.setup();
    await renderWithCard();
    await waitFor(() => expect(screen.getAllByText(FROM_CARD)).toHaveLength(3));

    await user.selectOptions(declaracionSelect(), 'Documentos (Uso personal)');
    expect(screen.getAllByText(FROM_CARD)).toHaveLength(2);

    const weight = screen.getByDisplayValue('2');
    await user.clear(weight);
    await user.type(weight, '3');
    expect(screen.getAllByText(FROM_CARD)).toHaveLength(1);

    // La agencia de origen es el primer selector de agencias (va antes de los pedidos).
    await user.selectOptions(selectsWithValue('LIMA')[0], 'SURCO');
    expect(screen.queryByText(FROM_CARD)).not.toBeInTheDocument();
  });

  it('una ficha que solo trae la modalidad la aplica sin la pastilla del paquete', async () => {
    getCourierCard.mockResolvedValue(shalomCard({ aereo: true }));

    await renderWithCard();

    await waitFor(() => expect(screen.getByRole('button', { name: 'Aéreo' })).toHaveClass('bg-sky-600'));
    expect(screen.queryByText(FROM_CARD)).not.toBeInTheDocument();
  });

  it('cambiar la modalidad no saca la pastilla del paquete', async () => {
    getCourierCard.mockResolvedValue(shalomCard({ ...CARD_PRO, aereo: false }));
    const user = userEvent.setup();
    await renderWithCard();
    await waitFor(() => expect(screen.getAllByText(FROM_CARD)).toHaveLength(3));

    await user.click(screen.getByRole('button', { name: 'Aéreo' }));

    expect(screen.getAllByText(FROM_CARD)).toHaveLength(3);
  });

  it('la agencia de destino guardada en la venta lleva «de la venta» hasta que se cambia', async () => {
    getCourierCard.mockRejectedValue(new Error('sin ficha'));
    const user = userEvent.setup();

    await renderWithCard([withSavedAgency('Shalom — Agencia Surco', 'ag-2')]);

    await waitFor(() => expect(selectsWithValue('SURCO')).toHaveLength(1));
    expect(screen.getByText(FROM_SALE)).toBeInTheDocument();

    await user.selectOptions(selectsWithValue('SURCO')[0], 'LIMA');
    expect(screen.queryByText(FROM_SALE)).not.toBeInTheDocument();
  });

  it('un pedido sin agencia guardada no muestra «de la venta»', async () => {
    getCourierCard.mockRejectedValue(new Error('sin ficha'));

    await renderWithCard();

    await waitFor(() => expect(agencySearchTerms().length).toBeGreaterThan(0));
    expect(screen.queryByText(FROM_SALE)).not.toBeInTheDocument();
  });

  it('si la ficha no carga, el formulario queda como siempre y sin pastillas', async () => {
    getCourierCard.mockRejectedValue(new Error('ms-courier caído'));

    await renderWithCard();

    await waitFor(() => expect(getCourierCard).toHaveBeenCalled());
    expect(screen.queryByText(FROM_CARD)).not.toBeInTheDocument();
    expect(declaracionSelect().value).toBe('__ninguna__');
    expect(packageSelect().value).toBe('PAQUETE XXS');
  });

  it('una ficha vieja con «declaración jurada: sí» sin tipo no precarga la declaración', async () => {
    getCourierCard.mockResolvedValue(shalomCard({ declaracionJurada: true }));

    await renderWithCard();

    await waitFor(() => expect(getCourierCard).toHaveBeenCalled());
    expect(declaracionSelect().value).toBe('__ninguna__');
    expect(screen.queryByText(FROM_CARD)).not.toBeInTheDocument();
  });

  it('la ficha que llega tarde no pisa lo que el usuario ya editó', async () => {
    let resolveCard: (card: unknown) => void = () => undefined;
    getCourierCard.mockReturnValue(new Promise((resolve) => { resolveCard = resolve; }));
    const user = userEvent.setup();
    await renderWithCard();

    await user.selectOptions(declaracionSelect(), 'Documentos (Uso personal)');
    await user.selectOptions(packageSelect(), 'PAQUETE M');
    await act(async () => {
      resolveCard(shalomCard(CARD_PRO));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(declaracionSelect().value).toBe('Documentos (Uso personal)');
    expect(packageSelect().value).toBe('PAQUETE M');
    // Solo la agencia de origen (no la había tocado) viene de la ficha.
    await waitFor(() => expect(screen.getAllByText(FROM_CARD)).toHaveLength(1));
  });

  it.each([
    ['PAQUETE XS', 15, 20, 12],
    ['PAQUETE M', 24, 30, 20],
    ['PAQUETE L', 30, 42, 23],
  ])('el tamaño elegido (%s) viaja en el envío con sus medidas', async (content, height, width, length) => {
    getCourierCard.mockResolvedValue(shalomCard({}));
    mockAxiosPost.mockResolvedValue({ data: { success: true, summary: { total: 1, successful: 1, failed: 0 }, data: [], errors: [] } });
    const user = userEvent.setup();
    await renderWithCard();
    await fillValidForm(user);
    await user.selectOptions(packageSelect(), content);
    await user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));

    await waitFor(() => {
      const sendCall = mockAxiosPost.mock.calls.find(([url]) => String(url).includes('send-to-shalom'));
      expect(sendCall?.[1].packageDetails[MOCK_ORDER.id]).toMatchObject({ content, height, width, length });
    });
  });

  it('la declaración de la ficha viaja en el envío', async () => {
    getCourierCard.mockResolvedValue(shalomCard({ declaracionTipo: 'Ropa (Uso personal)' }));
    mockAxiosPost.mockResolvedValue({ data: { success: true, summary: { total: 1, successful: 1, failed: 0 }, data: [], errors: [] } });
    const user = userEvent.setup();
    await renderWithCard();
    await waitFor(() => expect(declaracionSelect().value).toBe('Ropa (Uso personal)'));

    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));

    await waitFor(() => {
      const sendCall = mockAxiosPost.mock.calls.find(([url]) => String(url).includes('send-to-shalom'));
      expect(sendCall?.[1]).toHaveProperty('declaracionJurada', 'Ropa (Uso personal)');
    });
  });
});

describe('SendToShalomModal — solo parte de la guía y «Ya lo registré» antes de enviar', () => {
  const FAILED = { ...MOCK_ORDER, id: 'order-failed', orderNumber: 'ORD-002', shalomStatus: 'FALLIDO' };
  const OK = { data: { success: true, summary: { total: 1, successful: 1, failed: 0 }, data: [], errors: [] } };
  const sendPayloads = () => mockAxiosPost.mock.calls
    .filter(([url]) => String(url).includes('send-to-shalom'))
    .map(([, payload]) => payload as { onlyOrderIds?: string[] });

  beforeEach(() => {
    mockAxiosPost.mockReset();
    mockAuthGet.mockImplementation(delegateAuthGet);
    mockAuthPost.mockImplementation(delegateAuthPost);
  });

  it.each([
    ['solo uno de los pedidos de la guía', ['order-abc', 'order-otro'], ['order-abc']],
    ['la guía entera', ['order-abc'], ['order-abc']],
  ])('al enviar %s manda onlyOrderIds con los pedidos mostrados',async (_caso, guideOrderIds, expected) => {
    mockAxiosPost.mockResolvedValue(OK);
    const { user } = await setupValidForm({ guide: { id: 'guide-1', orderIds: guideOrderIds } } as never);
    await user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));
    await waitFor(() => expect(sendPayloads()).toHaveLength(1));
    expect(sendPayloads()[0].onlyOrderIds).toEqual(expected);
  });

  it('guarda la guía de un pedido fallido sin enviar nada y lo saca del formulario', async () => {
    mockAxiosPost.mockResolvedValue({ data: {} });
    const user = userEvent.setup();
    const onSuccess = jest.fn();
    await renderModal({ orders: [MOCK_ORDER, FAILED], onSuccess });

    expect(screen.getAllByRole('button', { name: 'Ya lo registré en Shalom' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Ya lo registré en Shalom' }));
    await user.type(screen.getByLabelText('Número de guía'), '12345678');
    await user.type(screen.getByLabelText('Código'), 'AB12');
    await user.click(screen.getByRole('button', { name: 'Guardar guía' }));

    await waitFor(() => expect(screen.queryByText('#ORD-002')).not.toBeInTheDocument());
    expect(screen.getByText('#ORD-001')).toBeInTheDocument();
    expect(mockAxiosPost).toHaveBeenCalledWith('http://integrations/shalom/manual-register', {
      orderId: 'order-failed', orderNumber: '12345678', orderCode: 'AB12',
    });
    expect(sendPayloads()).toHaveLength(0);
    // El padre se recarga al cerrar, no mientras el formulario sigue abierto.
    expect(onSuccess).not.toHaveBeenCalled();
  });
});

describe('SendToShalomModal — FEAT-43 casilla por pedido', () => {
  const OTHER = { ...MOCK_ORDER, id: 'order-otro', orderNumber: 'ORD-002' };
  const props = { orders: [MOCK_ORDER, OTHER], guide: { id: 'guide-1', guideNumber: 'GE-1', orderIds: ['order-abc', 'order-otro'] } } as never;

  beforeEach(() => {
    mockAxiosPost.mockReset();
    mockAuthGet.mockImplementation(delegateAuthGet);
    mockAuthPost.mockImplementation(delegateAuthPost);
  });

  it('sin la versión 2.3 no hay casillas ni aviso, y «Ya lo registré» solo sale en los fallidos', async () => {
    await renderModal(props);
    expect(screen.queryByRole('checkbox', { name: /Registrar ahora/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId('shalom-guide-notice')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ya lo registré en Shalom' })).not.toBeInTheDocument();
  });

  it('un pedido desmarcado queda pendiente y no se manda', async () => {
    mockAxiosPost.mockResolvedValue({ data: { success: true, summary: { total: 1, successful: 1, failed: 0 }, data: [], errors: [] } });
    const { user } = await setupValidForm({ ...(props as object), orders: [MOCK_ORDER], guiasV23: { withGuide: 12, pending: 4 } } as never);
    const box = screen.getByRole('checkbox', { name: 'Registrar ahora el pedido ORD-001' });
    expect(box).toBeChecked();
    await user.click(box);
    expect(screen.getByText('No se registra ahora. Sigue pendiente en la guía.')).toBeInTheDocument();
    expect(screen.getByText('Marca al menos un pedido para continuar.')).toBeInTheDocument();
    const send = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
    expect(send).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Registrar ahora el pedido ORD-001' }));
    expect(send).toBeEnabled();
    await user.click(send);
    await waitFor(() =>
      expect(mockAxiosPost.mock.calls.filter(([url]) => String(url).includes('send-to-shalom'))).toHaveLength(1),
    );
  });

  it('solo valida y envía los marcados', async () => {
    mockAxiosPost.mockResolvedValue({ data: { success: true, summary: { total: 1, successful: 1, failed: 0 }, data: [], errors: [] } });
    // El segundo pedido no tiene agencia elegida: marcado frenaría el envío; desmarcado, no.
    (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY] } });
    const user = userEvent.setup();
    await renderModal({ ...(props as object), guiasV23: { withGuide: 0, pending: 2 } } as never);
    await user.click(screen.getByRole('checkbox', { name: 'Registrar ahora el pedido ORD-002' }));
    await fillValidForm(user);
    await user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));
    await waitFor(() => {
      const call = mockAxiosPost.mock.calls.find(([url]) => String(url).includes('send-to-shalom'));
      expect((call?.[1] as { onlyOrderIds?: string[] }).onlyOrderIds).toEqual(['order-abc']);
    });
  });

  it('el aviso dice la guía, cuántos se registran y cuántos no aparecen; «Ya lo registré» sale en todos', async () => {
    await renderModal({ ...(props as object), guiasV23: { withGuide: 12, pending: 4 } } as never);
    const notice = screen.getByTestId('shalom-guide-notice');
    expect(notice).toHaveTextContent('GE-1: 2 pedidos por registrar.');
    expect(notice).toHaveTextContent('12 ya tienen guía vigente y no aparecen aquí. Otros 2 siguen pendientes en la guía.');
    expect(screen.getAllByRole('button', { name: 'Ya lo registré en Shalom' })).toHaveLength(2);
  });
});

describe('SendToShalomModal — FEAT-43 ¿Quién paga el flete?', () => {
  const ORDER = { ...MOCK_ORDER, totals: { shippingTotal: 0, pendingAmount: 90, grandTotal: 90, fletePaga: 'negocio' } };
  const pagadorCalls = () => mockAxiosPost.mock.calls.filter(([url]) => String(url).includes('envio-pagador'));
  const registros = () => mockAxiosPost.mock.calls.filter(([url]) => String(url).includes('send-to-shalom'));
  const responder = (pagador: object) =>
    mockAxiosPost.mockImplementation(async (url) => ({
      data: String(url).includes('envio-pagador')
        ? pagador
        : { success: true, summary: { total: 1, successful: 1, failed: 0 }, data: [], errors: [] },
    }));
  const abrir = (order: object = ORDER, extra: object = {}) =>
    // Con «Cliente» el botón de enviar queda bloqueado aunque el formulario esté completo.
    setupValidForm({ orders: [order], conPagador: true, guiasV23: { withGuide: 0, pending: 1 }, ...extra } as never, order !== CON_CLIENTE);
  const enviar = () => screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
  const elegir = (name: string) =>
    within(screen.getByText('Marcar todos').closest('div')!).getAllByRole('button', { name })[0];

  beforeEach(() => {
    mockAxiosPost.mockReset();
    mockAuthGet.mockImplementation(delegateAuthGet);
    mockAuthPost.mockImplementation(delegateAuthPost);
  });

  it('sin la versión 2.3 no aparece', async () => {
    await renderModal({ orders: [ORDER] } as never);
    expect(screen.queryByText('Marcar todos')).not.toBeInTheDocument();
  });

  it('sin cambios registra sin tocar la venta', async () => {
    responder({ cambiados: [], omitidos: [] });
    const { user } = await abrir();
    await user.click(enviar());
    await waitFor(() => expect(registros()).toHaveLength(1));
    expect(pagadorCalls()).toHaveLength(0);
  });

  const CON_CLIENTE = { ...ORDER, totals: { ...ORDER.totals, fletePaga: 'cliente' } };
  const NEGOCIO = { id: 'order-abc', fletePaga: 'negocio', envioCobrado: 0, saldo: 90 };

  it('un cambio se guarda antes de registrar, con el motivo si se escribe', async () => {
    responder({ cambiados: [NEGOCIO], omitidos: [] });
    const { user } = await abrir(CON_CLIENTE);
    await user.click(elegir('Negocio'));
    expect(enviar()).toBeEnabled();
    await user.type(screen.getByLabelText('Motivo del cambio (opcional)'), 'Lo acordamos');
    await user.click(enviar());
    await waitFor(() => expect(registros()).toHaveLength(1));
    const [, body] = pagadorCalls()[0];
    expect(body).toMatchObject({ orders: [{ id: 'order-abc', fletePaga: 'negocio' }], motivo: 'Lo acordamos', courier: 'Shalom' });
    expect(body).not.toHaveProperty('guiaNueva');
    const urls = mockAxiosPost.mock.calls.map(([url]) => String(url));
    expect(urls.findIndex((u) => u.includes('envio-pagador'))).toBeLessThan(urls.findIndex((u) => u.includes('send-to-shalom')));
  });

  it('si la venta no se pudo cambiar, no registra en Shalom y dice por qué', async () => {
    responder({ cambiados: [], omitidos: [{ id: 'order-abc', motivo: 'El pedido está DESPACHADO.' }] });
    const { user } = await abrir(CON_CLIENTE);
    await user.click(elegir('Negocio'));
    await user.click(enviar());
    expect(await screen.findByText('ORD-001: El pedido está DESPACHADO.')).toBeInTheDocument();
    expect(registros()).toHaveLength(0);
  });

  it('se puede elegir «Cliente»: se guarda y registra', async () => {
    responder({ cambiados: [{ ...NEGOCIO, fletePaga: 'cliente' }], omitidos: [] });
    const { user } = await abrir();
    await user.click(elegir('Cliente'));
    expect(screen.getByText(/Shalom no recibe este dato: cámbialo en la página de Shalom como pago en destino/)).toBeInTheDocument();
    await user.click(enviar());
    await waitFor(() => expect(registros()).toHaveLength(1));
    expect(pagadorCalls()[0][1]).toMatchObject({ orders: [{ id: 'order-abc', fletePaga: 'cliente' }] });
  });

  it('un pedido que llega con «Cliente» se registra tal cual, con el aviso', async () => {
    responder({ cambiados: [], omitidos: [] });
    const { user } = await abrir(CON_CLIENTE);
    expect(screen.getByText(/Shalom no recibe este dato: cámbialo en la página de Shalom como pago en destino/)).toBeInTheDocument();
    await user.click(enviar());
    await waitFor(() => expect(registros()).toHaveLength(1));
    expect(pagadorCalls()).toHaveLength(0);
  });

  it('en «Ya lo registré en Shalom» sí se puede elegir «Cliente», con lo que ya se cobró', async () => {
    responder({ cambiados: [{ id: 'order-abc', fletePaga: 'cliente', envioCobrado: 0, saldo: 80 }], omitidos: [] });
    const { user } = await abrir({ ...ORDER, totals: { ...ORDER.totals, shippingTotal: 10 } });
    await user.click(screen.getByRole('button', { name: 'Ya lo registré en Shalom' }));
    await user.selectOptions(screen.getByLabelText('¿Quién paga el flete?'), 'cliente');
    expect(screen.getByRole('button', { name: 'Devolver' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Restar del saldo' }));
    await user.type(screen.getByLabelText('Número de guía'), '12345678');
    await user.type(screen.getByLabelText('Código'), 'AB12');
    const oficina = screen.getByLabelText('Oficina de destino');
    await user.clear(oficina);
    await user.type(oficina, 'Trujillo');
    await user.click(screen.getByRole('button', { name: 'Guardar guía' }));
    await waitFor(() => expect(pagadorCalls()).toHaveLength(1));
    expect(pagadorCalls()[0][1]).toMatchObject({ orders: [{ fletePaga: 'cliente', yaCobrado: 'restar' }], motivo: 'Registrado a mano en Shalom' });
    expect(registros()).toHaveLength(0);
    // Sin la casilla no se confirma: queda «Falta confirmar en Shalom».
    await waitFor(() => expect(mockAxiosPost.mock.calls.some(([url]) => String(url).includes('/registros/order-abc/manual'))).toBe(true));
    expect(confirmaciones()).toHaveLength(0);
  });

  const confirmaciones = () => mockAxiosPost.mock.calls.filter(([url]) => String(url).includes('flete-cliente/confirmar'));

  it('caso Dealer: en «Ya lo registré» con «Cliente» avisa y confirma en ese momento si se marca la casilla', async () => {
    responder({ cambiados: [{ id: 'order-abc', fletePaga: 'cliente', envioCobrado: 0, saldo: 90 }], omitidos: [] });
    const { user } = await abrir();
    await user.click(screen.getByRole('button', { name: 'Ya lo registré en Shalom' }));
    expect(screen.queryByTestId(/flete-shalom$/)).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('¿Quién paga el flete?'), 'cliente');
    const aviso = screen.getByTestId(/flete-shalom$/);
    expect(aviso).toHaveTextContent('Shalom no recibe este dato');
    await user.click(within(aviso).getByRole('checkbox', { name: 'Ya lo dejé como pago en destino en la página de Shalom' }));
    await user.type(screen.getByLabelText('Número de guía'), '12345678');
    await user.type(screen.getByLabelText('Código'), 'AB12');
    const oficina = screen.getByLabelText('Oficina de destino');
    await user.clear(oficina);
    await user.type(oficina, 'Trujillo');
    await user.click(screen.getByRole('button', { name: 'Guardar guía' }));
    await waitFor(() => expect(confirmaciones()).toHaveLength(1));
    const [url, body] = confirmaciones()[0];
    expect(String(url)).toContain('/company/company-1/guides/guide-1/flete-cliente/confirmar');
    expect(body).toEqual({ orderIds: ['order-abc'] });
    // La guía se guarda antes y sin el dato de la casilla.
    const urls = mockAxiosPost.mock.calls.map(([u]) => String(u));
    const guardar = mockAxiosPost.mock.calls.find(([u]) => String(u).includes('/registros/order-abc/manual'))!;
    expect(guardar[1]).not.toHaveProperty('fleteConfirmado');
    expect(urls.findIndex((u) => u.includes('/manual'))).toBeLessThan(urls.findIndex((u) => u.includes('flete-cliente/confirmar')));
  });

  it('un pedido con la guía vencida se cambia como guía nueva', async () => {
    responder({ cambiados: [NEGOCIO], omitidos: [] });
    const { user } = await abrir(CON_CLIENTE, { guiasV23: { withGuide: 0, pending: 1, vencidos: new Set(['order-abc']) } });
    await user.click(elegir('Negocio'));
    await user.click(enviar());
    await waitFor(() => expect(pagadorCalls()).toHaveLength(1));
    expect(pagadorCalls()[0][1]).toMatchObject({ guiaNueva: true });
  });
});

describe('SendToShalomModal — FEAT-40 F5 modal de etiquetas', () => {
  const FAILED_ORDER = {
    ...MOCK_ORDER,
    id: 'order-failed',
    orderNumber: 'ORD-002',
    customer: { ...MOCK_ORDER.customer, dni: '22345678' },
  };
  // Un pedido sale bien y el otro falla: «Imprimir etiquetas de despacho» solo lleva el que salió.
  const PARTIAL_RESPONSE = {
    data: {
      success: true,
      summary: { total: 2, successful: 1, failed: 1 },
      data: [
        { orderId: MOCK_ORDER.id, success: true },
        { orderId: FAILED_ORDER.id, success: false },
      ],
      trackingData: { [MOCK_ORDER.id]: { orderNumber: '101818469', orderCode: 'WJPH' } },
      errors: [{
        index: 1,
        error: 'Destino inválido',
        shipmentInfo: { recipientName: FAILED_ORDER.customer.fullName, recipientDoc: '22345678' },
      }],
    },
  };
  const printButton = () => screen.getByRole('button', { name: /imprimir etiquetas de despacho/i });

  /** Envía los pedidos con la respuesta dada y espera la pantalla de éxito (la parcial incluida). */
  async function sendAndFinish(
    orders: unknown[] = [MOCK_ORDER, FAILED_ORDER],
    response: unknown = PARTIAL_RESPONSE,
    extraProps: Record<string, unknown> = {},
  ) {
    (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY] } });
    mockAxiosPost.mockResolvedValue(response);
    const user = userEvent.setup();
    const props = { ...BASE_PROPS, orders: orders as typeof BASE_PROPS.orders, ...extraProps };
    const view = render(<SendToShalomModal {...props} />);
    await waitFor(() => {
      const selects = screen.getAllByRole('combobox') as HTMLSelectElement[];
      expect(selects.filter((select) => Array.from(select.options).some((option) => option.value === 'LIMA')))
        .toHaveLength(orders.length + 1);
    });
    for (const select of screen.getAllByRole('combobox') as HTMLSelectElement[]) {
      if (Array.from(select.options).some((option) => option.value === 'LIMA')) await user.selectOptions(select, 'LIMA');
    }
    await user.type(screen.getAllByPlaceholderText('Ej: 1357')[0], '1357');
    const send = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
    await waitFor(() => expect(send).toBeEnabled());
    await user.click(send);
    await screen.findByRole('button', { name: /imprimir etiquetas de despacho/i });
    (axios.get as jest.Mock).mockClear();
    return { user, view, props };
  }
  const signIn = (auth: Record<string, unknown>) =>
    mockUseAuth.mockReturnValue({ auth: { ...MOCK_AUTH.auth, ...auth } } as unknown as ReturnType<typeof useAuth>);

  describe('«Imprimir etiquetas de despacho»', () => {
    it('abre Despacho con los pedidos exitosos, sin ganchos ni recibos', async () => {
      const { user } = await sendAndFinish();
      await user.click(printButton());
      expect(mockOpenLabels).toHaveBeenCalledTimes(1);
      expect(lastLabelsRequest()).toMatchObject({
        initialTab: 'despacho',
        orders: [{ id: MOCK_ORDER.id, orderNumber: MOCK_ORDER.orderNumber }],
      });
      for (const name of ['beforePrint', 'afterPrint', 'afterPrintConfirm', 'isCurrent']) {
        expect(lastLabelsRequest()).not.toHaveProperty(name);
      }
      expect(axios.get).not.toHaveBeenCalled();
      expect(mockToast.success).not.toHaveBeenCalled();
      expect(mockToast.error).not.toHaveBeenCalled();
    });

    it('pasa el courier de la guía como pista de cada pedido; sin guía la pista queda vacía (P6)', async () => {
      // La guía trae courierId: el formulario pide su ficha (sin ficha, queda como siempre).
      (jest.requireMock('@/features/shipping/shippingService') as { getCourierCard: jest.Mock }).getCourierCard.mockResolvedValue(null);
      const guide = { id: 'guide-1', guideNumber: 'G-1', courierId: 'courier-shalom', courierName: 'Shalom' };
      const withGuide = await sendAndFinish([MOCK_ORDER, FAILED_ORDER], PARTIAL_RESPONSE, { guide });
      await withGuide.user.click(printButton());
      expect(lastLabelsRequest()).toMatchObject({
        orders: [{ id: MOCK_ORDER.id, courierId: 'courier-shalom', courier: 'Shalom' }],
      });
      withGuide.view.unmount();
      mockOpenLabels.mockClear();

      const withoutGuide = await sendAndFinish();
      await withoutGuide.user.click(printButton());
      expect(lastLabelsRequest()).toMatchObject({ orders: [{ id: MOCK_ORDER.id, courierId: null, courier: null }] });
    });

    it('con todos los pedidos exitosos los lleva todos, en el orden de la pantalla', async () => {
      const { user } = await sendAndFinish([MOCK_ORDER, FAILED_ORDER], {
        data: {
          success: true,
          summary: { total: 2, successful: 2, failed: 0 },
          data: [{ orderId: FAILED_ORDER.id, success: true }, { orderId: MOCK_ORDER.id, success: true }],
          trackingData: {},
          errors: [],
        },
      });
      await user.click(printButton());
      expect(lastLabelsRequest().orders.map((order) => order.id)).toEqual([MOCK_ORDER.id, FAILED_ORDER.id]);
    });

    it('la guarda de sesión sigue: otro usuario → avisa y no abre el modal', async () => {
      const { user, view, props } = await sendAndFinish();
      signIn({ user: { id: 'user-2' } });
      view.rerender(<SendToShalomModal {...props} />);
      await user.click(printButton());
      expect(mockToast.error).toHaveBeenCalledWith('La sesión o empresa cambió. Vuelve a abrir los pedidos para imprimir.');
      expect(mockOpenLabels).not.toHaveBeenCalled();
    });

    it('la guarda de sesión sigue: un pedido con unidades y sin token → avisa y no abre el modal', async () => {
      const tracked = { ...MOCK_ORDER, unitAssignmentStatus: 'CONFIRMED', stockVersion: 2 };
      const { user, view, props } = await sendAndFinish([tracked], {
        data: { success: true, summary: { total: 1, successful: 1, failed: 0 }, data: [], errors: [] },
      });
      signIn({ accessToken: null });
      view.rerender(<SendToShalomModal {...props} />);
      await user.click(printButton());
      expect(mockToast.error).toHaveBeenCalledWith(expect.stringMatching(/sesión o empresa cambió/));
      expect(mockOpenLabels).not.toHaveBeenCalled();
    });
  });

  describe('el modal de etiquetas está siempre montado y no sobrevive al anfitrión (P2(c))', () => {
    beforeEach(() => {
      mockLabelsDialog = <div data-testid="labels-dialog" />;
    });

    it('sigue en el documento sin pedidos, en la configuración y en la pantalla de éxito (el mismo nodo)', async () => {
      const empty = render(<SendToShalomModal {...BASE_PROPS} orders={[]} />);
      expect(screen.getByText('No hay pedidos seleccionados')).toBeInTheDocument();
      expect(screen.getByTestId('labels-dialog')).toBeInTheDocument();
      empty.unmount();

      (axios.get as jest.Mock).mockResolvedValue({ data: { success: true, data: [MOCK_AGENCY] } });
      mockAxiosPost.mockResolvedValue(PARTIAL_RESPONSE);
      await renderModal({ orders: [MOCK_ORDER, FAILED_ORDER] });
      const mounted = screen.getByTestId('labels-dialog');
      expect(screen.getByRole('button', { name: /confirmar y enviar a shalom/i })).toBeInTheDocument();

      const user = userEvent.setup();
      await waitFor(() => {
        const selects = screen.getAllByRole('combobox') as HTMLSelectElement[];
        expect(selects.filter((select) => Array.from(select.options).some((option) => option.value === 'LIMA'))).toHaveLength(3);
      });
      for (const select of screen.getAllByRole('combobox') as HTMLSelectElement[]) {
        if (Array.from(select.options).some((option) => option.value === 'LIMA')) await user.selectOptions(select, 'LIMA');
      }
      await user.type(screen.getAllByPlaceholderText('Ej: 1357')[0], '1357');
      const send = screen.getByRole('button', { name: /confirmar y enviar a shalom/i });
      await waitFor(() => expect(send).toBeEnabled());
      await user.click(send);
      await screen.findByRole('button', { name: /imprimir etiquetas de despacho/i });

      expect(screen.getByTestId('labels-dialog')).toBe(mounted);
    });

    it('cerrar el anfitrión (open pasa a false) → close, y no antes', async () => {
      const { view, props } = await sendAndFinish();
      expect(mockCloseLabels).not.toHaveBeenCalled();
      view.rerender(<SendToShalomModal {...props} open={false} />);
      expect(mockCloseLabels).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['la guía', () => ({ guideId: 'guide-2' }), undefined],
      ['la empresa del anfitrión', () => ({ companyId: 'company-2' }), undefined],
      ['la empresa de la sesión', () => ({}), { company: { ...MOCK_AUTH.auth.company, id: 'company-2' } }],
      ['el usuario de la sesión', () => ({}), { user: { id: 'user-2' } }],
    ])('cambiar %s → close', async (_name, propsChange, authChange) => {
      const { view, props } = await sendAndFinish();
      if (authChange) signIn(authChange);
      view.rerender(<SendToShalomModal {...props} {...propsChange()} />);
      expect(mockCloseLabels).toHaveBeenCalledTimes(1);
    });

    it('una recarga de la guía o de los pedidos, o renovar el token, no lo cierra (Despacho no tiene ganchos)', async () => {
      const { view, props, user } = await sendAndFinish();
      await user.click(printButton());
      expect(mockOpenLabels).toHaveBeenCalledTimes(1);
      const reloaded = props.orders.map((order) => ({ ...order, stockVersion: 3 }));
      signIn({ accessToken: 'new-token' });
      view.rerender(<SendToShalomModal {...props} orders={reloaded} guide={{ id: 'guide-1', guideNumber: 'G-1', status: 'APROBADA' } as never} />);
      view.rerender(<SendToShalomModal {...props} orders={reloaded.map((order) => ({ ...order }))} />);
      expect(mockCloseLabels).not.toHaveBeenCalled();
      expect(screen.getByTestId('labels-dialog')).toBeInTheDocument();
    });
  });
});

describe('SendToShalomModal: «Volver a registrar en Shalom»', () => {
  const ok = { data: { success: true, summary: { total: 1, successful: 1, failed: 0 }, data: [{ orderId: MOCK_ORDER.id, success: true }], errors: [] } };
  const sends = () => mockAxiosPost.mock.calls.filter(([url]) => String(url).includes('send-to-shalom'));

  async function submit(props: Record<string, unknown>) {
    mockAxiosPost.mockClear();
    mockAxiosPost.mockResolvedValue(ok);
    const { user } = await setupValidForm(props as never);
    await user.click(screen.getByRole('button', { name: /confirmar y enviar a shalom/i }));
    await waitFor(() => expect(sends()).toHaveLength(1));
    return sends()[0][1] as Record<string, unknown>;
  }

  it('pide guía nueva para ese pedido y no cambia el costo de la guía de Powip', async () => {
    const payload = await submit({ reRegister: true });
    expect(payload).toMatchObject({ onlyOrderIds: [MOCK_ORDER.id], reRegisterOrderIds: [MOCK_ORDER.id] });
    expect(payload.quotedAmount).toBeUndefined();
    expect(mockAxiosPost.mock.calls.some(([url]) => String(url).includes('/quote'))).toBe(false);
  });

  it('el envío normal no pide guía nueva', async () => {
    const payload = await submit({});
    expect(payload.reRegisterOrderIds).toBeUndefined();
  });
});
