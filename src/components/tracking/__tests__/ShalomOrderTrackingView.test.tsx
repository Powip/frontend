/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Tests: ShalomOrderTrackingView
 *
 * Comportamiento verificado:
 * 1. Filtro normalizado: órdenes con courier/shippingOffice que `isShalomCourier()` reconoce
 *    (SHALOM, shalom con espacio, Shalom via shippingOffice) aparecen en tabla;
 *    courier Olva no aparece; Shalom con shalomStatus null SÍ aparece (con badge
 *    "Sin registrar" — courier ya implica que la guía se creó, ver NuevaGuiaDialog).
 * 2. Banner con fallidos: con N órdenes FALLIDO se muestra el banner con contador;
 *    click en "Ver fallidos" filtra la tabla dejando solo las fallidas.
 * 3. Banner ausente: sin órdenes FALLIDO el banner no se renderiza.
 * 4. shalomError visible: una orden FALLIDO con shalomError muestra ese texto en su fila.
 * 5. Rastreo en vivo acotado a la página: con >15 pedidos Shalom elegibles,
 *    `trackShalomMassive` se invoca con como máximo ITEMS_PER_PAGE (15) órdenes
 *    (solo la página visible), nunca con todas.
 *
 * Nota infra: se mockea `@/components/ui/pagination` como `() => null` (mismo
 * patrón que `EvaOrderTrackingView.test.tsx`). El `Pagination` real importa
 * ChevronLeft/ChevronRight de `lucide-react`; como la factory del mock de
 * `lucide-react` de este archivo no los exporta, resolvían a `undefined` y el
 * render entero tiraba "Element type is invalid ... Check the render method of
 * `Pagination`", lo que hacía fallar las 19 specs. El slicing por `ITEMS_PER_PAGE`
 * ocurre en el componente igual (no depende de que Pagination renderice).
 */

import React from 'react';
import { render as renderRTL, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// ── Mocks de infraestructura ──────────────────────────────────────────────────

jest.mock('axios', () => ({
  default: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    defaults: { withCredentials: false },
  },
  get: jest.fn(),
  post: jest.fn(),
  patch: jest.fn(),
  defaults: { withCredentials: false },
}));

jest.mock('sonner', () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
    warning: jest.fn(),
    info: jest.fn(),
  },
}));

// FEAT-43 C1: con la versión 2.3 el Excel es solo del administrador.
jest.mock('@/components/guides-v23/useCanExportGuides', () => ({ useCanExportGuides: jest.fn(() => true) }));

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('@/services/shalomService', () => ({
  trackShalomShipment: jest.fn().mockResolvedValue({}),
  // Usado por `useShalomLiveStatuses` (rastreo en vivo en lote). Por defecto
  // devuelve un array vacío: los tests que no lo verifican no necesitan datos.
  trackShalomMassive: jest.fn().mockResolvedValue([]),
}));

// Mock de variables de entorno
process.env.NEXT_PUBLIC_API_VENTAS = 'http://ventas';
process.env.NEXT_PUBLIC_API_COURIER = 'http://courier';

// Mock de lucide-react para evitar compilación de SVGs en jsdom
jest.mock('lucide-react', () => ({
  Search: () => null,
  Truck: () => null,
  FileText: () => null,
  DollarSign: () => null,
  MessageCircle: () => null,
  Lock: () => null,
  Eye: () => null,
  EyeOff: () => null,
  RefreshCw: () => null,
  Check: () => null,
  X: () => null,
  Edit2: () => null,
  ClipboardList: () => null,
  Link2: () => null,
  FileSpreadsheet: () => null,
  AlertTriangle: ({ className }: { className?: string }) => (
    <span data-testid="alert-triangle" className={className} />
  ),
  ChevronDown: () => null,
  CheckIcon: () => null,
}));

// Mock de componentes pesados que abren portales o hacen fetch propio
jest.mock('@/components/modals/CustomerServiceModal', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@/components/modals/GuideDetailsModal', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@/components/modals/ShippingNotesModal', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@/components/modals/PaymentVerificationModal', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@/components/modals/ShalomPremiumTrackingModal', () => ({
  __esModule: true,
  default: () => null,
}));

// Mock del PeriodSelector — componente con lógica de calendario
jest.mock('@/components/dashboard/PeriodSelector', () => ({
  PeriodSelector: ({ onPeriodChange }: { onPeriodChange: (from: string | null, to: string | null) => void }) => (
    <button onClick={() => onPeriodChange(null, null)}>Período</button>
  ),
}));

// El `Pagination` real importa ChevronLeft/ChevronRight de lucide-react, que no
// están en la factory del mock de arriba -> resolvían a undefined y tiraban
// "Element type is invalid ... Check the render method of `Pagination`",
// haciendo fallar todas las specs. Mismo patrón que EvaOrderTrackingView.test.
jest.mock('@/components/ui/pagination', () => ({
  Pagination: () => null,
}));

// ── Imports bajo prueba (después de los mocks) ────────────────────────────────

import axios from 'axios';
import { useAuth } from '@/contexts/AuthContext';
import { trackShalomMassive } from '@/services/shalomService';
import ShalomOrderTrackingView from '../ShalomOrderTrackingView';

// ── Casts ─────────────────────────────────────────────────────────────────────

// La factory del mock no declara __esModule: true, por lo que con esModuleInterop
// ts-jest entrega el objeto completo de la factory cuando el componente hace
// `import axios from 'axios'`. axios.get en el test = lo que el componente llama.
const mockAxiosGet = axios.get as jest.Mock;
const mockUseAuth = jest.mocked(useAuth);
const mockTrackShalomMassive = trackShalomMassive as jest.Mock;

// ── Fixtures ──────────────────────────────────────────────────────────────────

const MOCK_AUTH = {
  auth: {
    accessToken: 'fake-token',
    user: { id: 'user-1', email: 'test@test.com', role: 'ADMIN', permissions: [] },
    company: { id: 'company-1', name: 'Test Company' },
    subscription: null,
    exp: 9999999999,
  },
  loading: false,
  login: jest.fn(),
  logout: jest.fn(),
  updateCompany: jest.fn(),
  selectedStoreId: 'store-1',
  setSelectedStore: jest.fn(),
  inventories: [],
  refreshInventories: jest.fn(),
  hasPermission: jest.fn().mockReturnValue(true),
};

/** Fábrica de OrderHeader mínimo para tests */
function makeOrder(overrides: {
  id?: string;
  orderNumber?: string;
  courier?: string | null;
  shippingOffice?: string | null;
  // Usar undefined para el default (PENDIENTE); pasar null explícitamente para testear null
  shalomStatus?: string | null;
  shalomError?: string | null;
  guideNumber?: string | null;
  externalTrackingNumber?: string | null;
  shippingCode?: string | null;
} = {}) {
  // Para shalomStatus usamos 'in' para distinguir entre ausente (default PENDIENTE) y null explícito
  const shalomStatus = 'shalomStatus' in overrides ? overrides.shalomStatus : 'PENDIENTE';
  return {
    id: overrides.id ?? 'order-1',
    orderNumber: overrides.orderNumber ?? 'ORD-001',
    courier: 'courier' in overrides ? overrides.courier : 'Shalom',
    shippingOffice: overrides.shippingOffice ?? null,
    shalomStatus,
    shalomError: overrides.shalomError ?? null,
    guideNumber: overrides.guideNumber ?? null,
    receiptType: 'BOLETA',
    orderType: 'VENTA',
    storeId: 'store-1',
    customer: {
      id: 'cust-1',
      companyId: 'company-1',
      documentType: 'DNI',
      documentNumber: '12345678',
      fullName: 'Cliente Test',
      phoneNumber: '987654321',
      clientType: 'TRADICIONAL',
      province: 'Lima',
      city: 'Lima',
      district: 'Miraflores',
      address: 'Av. Test 123',
      reference: null,
      latitude: null,
      longitude: null,
      isActive: true,
      createdAt: '2024-01-01',
      updatedAt: '2024-01-01',
    },
    salesChannel: 'WHATSAPP',
    closingChannel: 'WHATSAPP',
    deliveryType: 'DOMICILIO',
    courierId: null,
    subtotal: '100.00',
    taxTotal: '0.00',
    shippingTotal: '10.00',
    discountTotal: '0.00',
    grandTotal: '110.00',
    status: 'EN_ENVIO',
    salesRegion: 'LIMA',
    cancellationReason: null,
    notes: null,
    items: [],
    payments: [],
    externalTrackingNumber: overrides.externalTrackingNumber ?? null,
    shippingCode: overrides.shippingCode ?? null,
    shippingKey: null,
    trackingUrl: null,
    shalomOriginAgency: null,
    shalomDestinationAgency: null,
    shalomRecipientDoc: null,
    shalomRecipientPhone: null,
    shalomContent: null,
    shalomSerie: null,
    created_at: '2024-01-15T00:00:00.000Z',
    updated_at: '2024-01-15T00:00:00.000Z',
  };
}

/** Configura axios.get para devolver la lista de órdenes provista */
function mockOrdersResponse(orders: ReturnType<typeof makeOrder>[]) {
  mockAxiosGet.mockImplementation((url: string) => {
    if (typeof url === 'string' && url.includes('order-header')) {
      return Promise.resolve({ data: orders });
    }
    // La consulta empresarial de guías está disponible y vacía por defecto.
    return Promise.resolve({ data: [] });
  });
}

// ── Setup ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  jest.clearAllMocks();
  mockUseAuth.mockReturnValue(MOCK_AUTH as unknown as ReturnType<typeof useAuth>);
  // Por defecto: lista vacía de órdenes
  mockOrdersResponse([]);
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('ShalomOrderTrackingView', () => {
  // ── 1. Filtro normalizado ───────────────────────────────────────────────────

  describe('filtro normalizado de courier Shalom', () => {
    it('muestra una orden con courier "SHALOM" (mayúsculas)', async () => {
      mockOrdersResponse([
        makeOrder({ id: 'o1', orderNumber: 'ORD-SHALOM-UP', courier: 'SHALOM', shalomStatus: 'PENDIENTE' }),
      ]);
      render(<ShalomOrderTrackingView />);
      expect(await screen.findByText('ORD-SHALOM-UP')).toBeInTheDocument();
    });

    it('muestra una orden con courier "shalom " (minúsculas con espacio)', async () => {
      mockOrdersResponse([
        makeOrder({ id: 'o2', orderNumber: 'ORD-SHALOM-LOWER', courier: 'shalom ', shalomStatus: 'PENDIENTE' }),
      ]);
      render(<ShalomOrderTrackingView />);
      expect(await screen.findByText('ORD-SHALOM-LOWER')).toBeInTheDocument();
    });

    it('muestra una orden con shippingOffice "Shalom" aunque courier sea null', async () => {
      mockOrdersResponse([
        makeOrder({ id: 'o3', orderNumber: 'ORD-OFFICE', courier: null, shippingOffice: 'Shalom', shalomStatus: 'EXITOSO' }),
      ]);
      render(<ShalomOrderTrackingView />);
      expect(await screen.findByText('ORD-OFFICE')).toBeInTheDocument();
    });

    it('NO muestra una orden con courier "Olva"', async () => {
      mockOrdersResponse([
        makeOrder({ id: 'o4', orderNumber: 'ORD-OLVA', courier: 'Olva', shalomStatus: 'PENDIENTE' }),
      ]);
      render(<ShalomOrderTrackingView />);
      // La orden de Olva es filtrada: el fetch termina mostrando el empty state
      expect(await screen.findByText('No hay órdenes Shalom')).toBeInTheDocument();
      expect(screen.queryByText('ORD-OLVA')).not.toBeInTheDocument();
    });

    it('SÍ muestra una orden Shalom con shalomStatus null (badge "Sin registrar")', async () => {
      mockOrdersResponse([
        makeOrder({ id: 'o5', orderNumber: 'ORD-NULL-STATUS', courier: 'Shalom', shalomStatus: null }),
      ]);
      render(<ShalomOrderTrackingView />);
      // courier="Shalom" ya implica que la guía se creó (ver NuevaGuiaDialog) —
      // el pedido debe verse aunque shalomStatus todavía no se haya sincronizado.
      expect(await screen.findByText('ORD-NULL-STATUS')).toBeInTheDocument();
      expect(screen.getByText('Sin registrar')).toBeInTheDocument();
    });

    it('muestra el estado vacío cuando no hay órdenes Shalom', async () => {
      mockOrdersResponse([]);
      render(<ShalomOrderTrackingView />);
      expect(await screen.findByText('No hay órdenes Shalom')).toBeInTheDocument();
    });
  });

  // ── 2. Banner con fallidos ──────────────────────────────────────────────────

  describe('banner de despachos fallidos', () => {
    it('muestra el banner con el contador correcto cuando hay 2 órdenes FALLIDO', async () => {
      mockOrdersResponse([
        makeOrder({ id: 'f1', orderNumber: 'ORD-FAIL-1', shalomStatus: 'FALLIDO' }),
        makeOrder({ id: 'f2', orderNumber: 'ORD-FAIL-2', shalomStatus: 'FALLIDO' }),
        makeOrder({ id: 'ok1', orderNumber: 'ORD-OK-1', shalomStatus: 'PENDIENTE' }),
      ]);
      render(<ShalomOrderTrackingView />);
      // El banner muestra "2 despachos fallidos"
      expect(await screen.findByText(/2 despachos fallidos/i)).toBeInTheDocument();
    });

    it('muestra el botón "Ver fallidos" dentro del banner', async () => {
      mockOrdersResponse([
        makeOrder({ id: 'f1', orderNumber: 'ORD-FAIL-1', shalomStatus: 'FALLIDO' }),
      ]);
      render(<ShalomOrderTrackingView />);
      expect(await screen.findByRole('button', { name: /ver fallidos/i })).toBeInTheDocument();
    });

    it('click en "Ver fallidos" filtra la tabla dejando solo las órdenes FALLIDO', async () => {
      mockOrdersResponse([
        makeOrder({ id: 'f1', orderNumber: 'ORD-FAIL-1', shalomStatus: 'FALLIDO' }),
        makeOrder({ id: 'f2', orderNumber: 'ORD-FAIL-2', shalomStatus: 'FALLIDO' }),
        makeOrder({ id: 'ok1', orderNumber: 'ORD-OK-1', shalomStatus: 'PENDIENTE' }),
      ]);
      render(<ShalomOrderTrackingView />);

      // Esperar a que carguen todas las órdenes
      expect(await screen.findByText('ORD-OK-1')).toBeInTheDocument();
      expect(screen.getByText('ORD-FAIL-1')).toBeInTheDocument();
      expect(screen.getByText('ORD-FAIL-2')).toBeInTheDocument();

      // Click en "Ver fallidos"
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: /ver fallidos/i }));

      // Solo deben verse las órdenes FALLIDO
      await waitFor(() => {
        expect(screen.getByText('ORD-FAIL-1')).toBeInTheDocument();
        expect(screen.getByText('ORD-FAIL-2')).toBeInTheDocument();
        expect(screen.queryByText('ORD-OK-1')).not.toBeInTheDocument();
      });
    });

    it('al aplicar el filtro FALLIDO el banner desaparece', async () => {
      mockOrdersResponse([
        makeOrder({ id: 'f1', orderNumber: 'ORD-FAIL-1', shalomStatus: 'FALLIDO' }),
      ]);
      render(<ShalomOrderTrackingView />);

      // Esperar banner y hacer click
      const verFallidosBtn = await screen.findByRole('button', { name: /ver fallidos/i });
      const user = userEvent.setup();
      await user.click(verFallidosBtn);

      // El banner debe desaparecer (porque guideStatusFilter === 'FALLIDO')
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: /ver fallidos/i })).not.toBeInTheDocument();
      });
    });

    it('usa el plural correcto "despachos" para 2 fallidos', async () => {
      mockOrdersResponse([
        makeOrder({ id: 'f1', orderNumber: 'ORD-F1', shalomStatus: 'FALLIDO' }),
        makeOrder({ id: 'f2', orderNumber: 'ORD-F2', shalomStatus: 'FALLIDO' }),
      ]);
      render(<ShalomOrderTrackingView />);
      expect(await screen.findByText(/2 despachos fallidos/i)).toBeInTheDocument();
    });

    it('usa el singular "despacho" para 1 fallido', async () => {
      mockOrdersResponse([
        makeOrder({ id: 'f1', orderNumber: 'ORD-F1', shalomStatus: 'FALLIDO' }),
      ]);
      render(<ShalomOrderTrackingView />);
      // "1 despacho fallido" (sin "s")
      expect(await screen.findByText(/1 despacho fallido/i)).toBeInTheDocument();
    });
  });

  // ── 3. Banner ausente ───────────────────────────────────────────────────────

  describe('banner ausente cuando no hay fallidos', () => {
    it('NO muestra el banner cuando todas las órdenes son PENDIENTE', async () => {
      mockOrdersResponse([
        makeOrder({ id: 'o1', orderNumber: 'ORD-OK', shalomStatus: 'PENDIENTE' }),
      ]);
      render(<ShalomOrderTrackingView />);
      // Esperar a que cargue la orden (loading terminado)
      expect(await screen.findByText('ORD-OK')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /ver fallidos/i })).not.toBeInTheDocument();
    });

    it('NO muestra el banner cuando la lista está vacía', async () => {
      mockOrdersResponse([]);
      render(<ShalomOrderTrackingView />);
      expect(await screen.findByText('No hay órdenes Shalom')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /ver fallidos/i })).not.toBeInTheDocument();
    });

    it('NO muestra el banner cuando solo hay órdenes ENTREGADO', async () => {
      mockOrdersResponse([
        makeOrder({ id: 'o1', orderNumber: 'ORD-ENT', shalomStatus: 'ENTREGADO' }),
      ]);
      render(<ShalomOrderTrackingView />);
      expect(await screen.findByText('ORD-ENT')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /ver fallidos/i })).not.toBeInTheDocument();
    });
  });

  // ── 4. shalomError visible en fila FALLIDO ──────────────────────────────────

  describe('shalomError visible en filas FALLIDO', () => {
    it('muestra el shalomError en la fila de una orden FALLIDO', async () => {
      mockOrdersResponse([
        makeOrder({
          id: 'fe1',
          orderNumber: 'ORD-ERR',
          shalomStatus: 'FALLIDO',
          shalomError: 'Agencia inválida',
        }),
      ]);
      render(<ShalomOrderTrackingView />);
      // El texto del error debe aparecer en la fila
      expect(await screen.findByText('Agencia inválida')).toBeInTheDocument();
    });

    it('el shalomError tiene el atributo title con el texto completo (tooltip)', async () => {
      const errorMessage = 'Agencia inválida';
      mockOrdersResponse([
        makeOrder({
          id: 'fe2',
          orderNumber: 'ORD-ERR-TITLE',
          shalomStatus: 'FALLIDO',
          shalomError: errorMessage,
        }),
      ]);
      render(<ShalomOrderTrackingView />);
      // Esperar que aparezca el texto del error
      const errorSpan = await screen.findByText(errorMessage);
      expect(errorSpan).toHaveAttribute('title', errorMessage);
    });

    it('NO muestra el shalomError cuando la orden es PENDIENTE', async () => {
      mockOrdersResponse([
        makeOrder({
          id: 'pe1',
          orderNumber: 'ORD-PEND',
          shalomStatus: 'PENDIENTE',
          shalomError: null,
        }),
      ]);
      render(<ShalomOrderTrackingView />);
      expect(await screen.findByText('ORD-PEND')).toBeInTheDocument();
      // No debe haber ningún span con error
      expect(screen.queryByText('Agencia inválida')).not.toBeInTheDocument();
    });

    it('NO muestra el elemento de shalomError cuando el campo es null en una orden FALLIDO', async () => {
      mockOrdersResponse([
        makeOrder({
          id: 'fe3',
          orderNumber: 'ORD-NO-ERR',
          shalomStatus: 'FALLIDO',
          shalomError: null,
        }),
      ]);
      render(<ShalomOrderTrackingView />);
      expect(await screen.findByText('ORD-NO-ERR')).toBeInTheDocument();
      // El badge FALLIDO aparece pero no hay texto de error adicional
      expect(screen.queryByTitle(/agencia/i)).not.toBeInTheDocument();
    });
  });

  // ── 5. Rastreo en vivo Shalom acotado a la página visible ───────────────────

  describe('rastreo en vivo Shalom (solo la página visible)', () => {
    /**
     * Órdenes Shalom elegibles para rastreo en vivo: traen `externalTrackingNumber`
     * (guía) + `shippingCode` (código), que es lo que `useShalomLiveStatuses`
     * exige para incluirlas en el lote.
     */
    function makeEligibleShalomOrders(count: number) {
      return Array.from({ length: count }, (_, i) =>
        makeOrder({
          id: `live-${i}`,
          orderNumber: `ORD-LIVE-${String(i).padStart(2, '0')}`,
          courier: 'Shalom',
          shalomStatus: 'PENDIENTE',
          externalTrackingNumber: `1000${String(i).padStart(4, '0')}`,
          shippingCode: `C${i}`,
        }),
      );
    }

    it('con más de 15 pedidos Shalom, trackShalomMassive recibe como máximo ITEMS_PER_PAGE (15), no todos', async () => {
      mockOrdersResponse(makeEligibleShalomOrders(20));

      render(<ShalomOrderTrackingView />);

      // Primera página cargada (pedidos 0..14)
      expect(await screen.findByText('ORD-LIVE-00')).toBeInTheDocument();

      await waitFor(() => expect(mockTrackShalomMassive).toHaveBeenCalled());
      // Dejar terminar el rastreo en vivo para no dejar updates de estado colgando
      await waitFor(() =>
        expect(screen.queryAllByText(/Cargando/i)).toHaveLength(0),
      );

      const calls = mockTrackShalomMassive.mock.calls;
      // Ningún lote supera la página visible…
      for (const call of calls) {
        const batch = call[1];
        expect(Array.isArray(batch)).toBe(true);
        expect(batch.length).toBeLessThanOrEqual(15);
      }
      // …y el lote más grande es exactamente la página llena (15), nunca las 20
      const maxBatch = Math.max(...calls.map((call) => call[1].length));
      expect(maxBatch).toBe(15);

      // El lote lleva el token del auth y pares { orderNumber, orderCode }
      expect(calls[0][0]).toBe('fake-token');
      expect(calls[0][1][0]).toEqual({
        orderNumber: expect.any(String),
        orderCode: expect.any(String),
      });
    });

    it('con 15 o menos pedidos Shalom, trackShalomMassive recibe todos los de la página en una sola llamada', async () => {
      mockOrdersResponse(makeEligibleShalomOrders(8));

      render(<ShalomOrderTrackingView />);
      expect(await screen.findByText('ORD-LIVE-00')).toBeInTheDocument();

      await waitFor(() => expect(mockTrackShalomMassive).toHaveBeenCalled());
      await waitFor(() =>
        expect(screen.queryAllByText(/Cargando/i)).toHaveLength(0),
      );

      const batchSizes = mockTrackShalomMassive.mock.calls.map(
        (call) => call[1].length,
      );
      expect(Math.max(...batchSizes)).toBe(8);
    });
  });
});

// Exercise the shared business query with an isolated cache per render.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
jest.mock("@/lib/axiosAuth", () => { const mod = require("axios"); return { __esModule: true, default: mod.__esModule ? mod.default : mod }; });
jest.mock("@/contexts/BusinessScopeContext", () => ({
  useBusinessScope: () => {
    const { auth, selectedStoreId } = require("@/contexts/AuthContext").useAuth();
    const storeIds = auth?.company?.stores?.length ? auth.company.stores.map((store: { id: string }) => store.id) : selectedStoreId ? [selectedStoreId] : [];
    return { storeIds, scope: "business", canFetch: !!auth?.accessToken && storeIds.length > 0 };
  },
}));
function render(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return renderRTL(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

describe('Excel (FEAT-43 C1)', () => {
  const { useCanExportGuides } = jest.requireMock('@/components/guides-v23/useCanExportGuides') as { useCanExportGuides: jest.Mock };
  afterEach(() => useCanExportGuides.mockReturnValue(true));

  it('quien no puede exportar no ve «Exportar Excel»', async () => {
    const view = render(<ShalomOrderTrackingView />);
    expect(await screen.findByRole('button', { name: /Exportar Excel/ })).toBeInTheDocument();
    view.unmount();
    useCanExportGuides.mockReturnValue(false);
    render(<ShalomOrderTrackingView />);
    expect(await screen.findByRole('button', { name: /^Actualizar/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Exportar Excel/ })).not.toBeInTheDocument();
  });
});

describe('registro vencido (FEAT-43 C2)', () => {
  it.each([true, false])('con la versión 2.3 (%s) el número vencido no se muestra como tracking', async (v23) => {
    mockUseAuth.mockReturnValue({
      ...MOCK_AUTH,
      auth: { ...MOCK_AUTH.auth, company: { ...MOCK_AUTH.auth.company, stores: [{ id: 'store-1', name: 'Tienda' }] } },
    } as unknown as ReturnType<typeof useAuth>);
    mockAxiosGet.mockImplementation((url: string) =>
      Promise.resolve({
        data: url.endsWith('/contexto/v23')
          ? { habilitado: v23 }
          : url.includes('order-header')
            ? [makeOrder({ id: 'o1', externalTrackingNumber: '96110000', shippingCode: 'HC9W' })]
            : url.endsWith('/registros')
              ? { registros: [{ id: 'r', orderId: 'o1', estado: 'vigente', numeroGuia: '96110000', vencidoEn: '2026-12-28T10:00:00Z' }] }
              : [{ id: 'g-1', guideNumber: 'GE-1', storeId: 'store-1', orderIds: ['o1'], created_at: '2026-12-27T10:00:00Z' }],
      }),
    );
    render(<ShalomOrderTrackingView />);
    expect(await screen.findByText('ORD-001')).toBeInTheDocument();
    if (v23) {
      expect(await screen.findByText('Registro vencido')).toBeInTheDocument();
      expect(screen.queryByText('96110000')).not.toBeInTheDocument();
      expect(screen.queryByText('HC9W')).not.toBeInTheDocument();
    } else {
      expect(screen.getByText('96110000')).toBeInTheDocument();
      expect(mockAxiosGet).not.toHaveBeenCalledWith(expect.stringContaining('/registros'), expect.anything());
    }
  });

  it('el filtro «Registro vencido» lo encuentra y «Registrado» ya no lo trae', async () => {
    mockUseAuth.mockReturnValue({
      ...MOCK_AUTH,
      auth: { ...MOCK_AUTH.auth, company: { ...MOCK_AUTH.auth.company, stores: [{ id: 'store-1', name: 'Tienda' }] } },
    } as unknown as ReturnType<typeof useAuth>);
    mockAxiosGet.mockImplementation((url: string) =>
      Promise.resolve({
        data: url.endsWith('/contexto/v23')
          ? { habilitado: true }
          : url.includes('order-header')
            ? [
                makeOrder({ id: 'o1', orderNumber: 'ORD-VENCIDA', shalomStatus: 'PENDIENTE', externalTrackingNumber: '96110000', shippingCode: 'HC9W' }),
                makeOrder({ id: 'o2', orderNumber: 'ORD-VIGENTE', shalomStatus: 'PENDIENTE', externalTrackingNumber: '96110001', shippingCode: 'HC9X' }),
              ]
            : url.endsWith('/registros/vencidos')
              ? { vencidos: [{ orderId: 'o1', numeroGuia: '96110000' }] }
              : [],
      }),
    );
    const user = userEvent.setup();
    render(<ShalomOrderTrackingView />);
    expect(await screen.findByText('Registro vencido')).toBeInTheDocument();
    expect(screen.queryByText('96110000')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Todos los estados|Estado|Todos/ }));
    await user.click(await screen.findByRole('checkbox', { name: /Registro vencido/ }));
    await waitFor(() => expect(screen.queryByText('ORD-VIGENTE')).not.toBeInTheDocument());
    expect(screen.getByText('ORD-VENCIDA')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /Registro vencido/ }));
    await user.click(screen.getByRole('checkbox', { name: /Registrado/ }));
    await waitFor(() => expect(screen.queryByText('ORD-VENCIDA')).not.toBeInTheDocument());
    expect(screen.getByText('ORD-VIGENTE')).toBeInTheDocument();
  });
});
