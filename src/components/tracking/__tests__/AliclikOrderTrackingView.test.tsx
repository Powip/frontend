/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Tests: AliclikOrderTrackingView
 *
 * Comportamiento verificado:
 * 1. Al montar, hace fetch al endpoint order-header/store/:storeId y muestra
 *    SOLO los pedidos con aliclikDispatchStatus no nulo; pedidos sin ese campo
 *    quedan excluidos de la tabla.
 * 2. El resumen de contadores muestra el label y la cantidad correcta por estado
 *    (ej. "Por preparar" → 1, "Cancelados" → 1).
 * 3. La tab "Cancelados" muestra únicamente los pedidos con CANCELED;
 *    "Con problemas" muestra únicamente los RETURNED.
 * 4. El botón "Actualizar" dispara un segundo fetch al hacer click.
 * 5. El buscador filtra por número de pedido y por nombre de cliente.
 * 6. Estado vacío: si ningún pedido tiene aliclikDispatchStatus, se muestra el
 *    mensaje "No hay pedidos enviados a Aliclik".
 * 7. Si selectedStoreId es null, no se realiza ningún fetch.
 * 8. Error de fetch: muestra toast.error.
 *
 * Work-arounds jsdom aplicados:
 * - axios         → mock completo (axios.get como jest.fn())
 * - useAuth       → mock que devuelve selectedStoreId y auth.company.id
 * - CancelAliclikButton → mock simple (placeholder) para aislar el componente
 * - AliclikStatusBadge  → real (componente puro de display); se mockea date-fns
 *   para evitar problemas con localización en jsdom.
 * - Componentes UI Shadcn (Table, Button, Input, Label, Badge) → mocks mínimos
 *   para evitar errores de ResizeObserver / Radix en jsdom.
 * - lucide-react  → iconos como spans vacíos.
 * - sonner        → mock de toast.
 */

import React from 'react';
import { render as renderRTL, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// ── Mocks de infraestructura ─────────────────────────────────────────────────

jest.mock('sonner', () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
    warning: jest.fn(),
  },
}));

// FEAT-43 C1: con la versión 2.3 el Excel es solo del administrador.
jest.mock('@/components/guides-v23/useCanExportGuides', () => ({ useCanExportGuides: jest.fn(() => true) }));

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('axios', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    defaults: { withCredentials: false },
  },
}));

jest.mock('@/components/modals/CustomerServiceModal', () => ({
  __esModule: true,
  default: () => null,
}));

/**
 * Mock de CancelAliclikButton: renderiza un placeholder que muestra el orderId
 * para poder verificar que se renderiza por fila, sin activar su lógica interna.
 */
jest.mock('@/components/aliclik/CancelAliclikButton', () => {
  const React = require('react');
  return function MockCancelAliclikButton({
    orderId,
    aliclikDispatchStatus,
  }: {
    orderId: string;
    aliclikDispatchStatus?: string | null;
  }) {
    if (!aliclikDispatchStatus) return null;
    return (
      <button data-testid={`cancel-btn-${orderId}`} aria-label="Cancelar en Aliclik">
        Cancelar
      </button>
    );
  };
});

// Mock de date-fns para evitar problemas con localización
jest.mock('date-fns', () => ({
  format: (_date: Date, _fmt: string) => '01/01/25 10:00',
}));
jest.mock('date-fns/locale', () => ({ es: {} }));

// Mocks mínimos de componentes UI
jest.mock('@/components/ui/button', () => {
  const React = require('react');
  const Button = ({
    children,
    onClick,
    disabled,
    className,
    variant,
    size,
  }: {
    children?: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    className?: string;
    variant?: string;
    size?: string;
  }) => (
    <button
      onClick={onClick}
      disabled={disabled}
      className={className}
      data-variant={variant}
      data-size={size}
    >
      {children}
    </button>
  );
  const buttonVariants = () => '';
  return { Button, buttonVariants };
});

jest.mock('@/components/ui/table', () => {
  const React = require('react');
  const Table = ({ children }: { children?: React.ReactNode }) => <table>{children}</table>;
  const TableHeader = ({ children }: { children?: React.ReactNode }) => <thead>{children}</thead>;
  const TableBody = ({ children }: { children?: React.ReactNode }) => <tbody>{children}</tbody>;
  const TableRow = ({ children, className }: { children?: React.ReactNode; className?: string }) => (
    <tr className={className}>{children}</tr>
  );
  const TableHead = ({ children, className }: { children?: React.ReactNode; className?: string }) => (
    <th className={className}>{children}</th>
  );
  const TableCell = ({
    children,
    colSpan,
    className,
  }: {
    children?: React.ReactNode;
    colSpan?: number;
    className?: string;
  }) => (
    <td colSpan={colSpan} className={className}>
      {children}
    </td>
  );
  return { Table, TableHeader, TableBody, TableRow, TableHead, TableCell };
});

jest.mock('@/components/ui/input', () => {
  const React = require('react');
  const Input = (props: React.InputHTMLAttributes<HTMLInputElement>) => <input {...props} />;
  return { Input };
});

jest.mock('@/components/ui/label', () => {
  const React = require('react');
  const Label = ({
    children,
    className,
    htmlFor,
  }: {
    children?: React.ReactNode;
    className?: string;
    htmlFor?: string;
  }) => (
    <label className={className} htmlFor={htmlFor}>
      {children}
    </label>
  );
  return { Label };
});

jest.mock('@/components/ui/badge', () => {
  const React = require('react');
  const Badge = ({
    children,
    variant,
    className,
  }: {
    children?: React.ReactNode;
    variant?: string;
    className?: string;
  }) => (
    <span data-variant={variant} className={className}>
      {children}
    </span>
  );
  return { Badge };
});

jest.mock('lucide-react', () => ({
  Search: () => <span data-testid="icon-search" />,
  RefreshCw: ({ className }: { className?: string }) => (
    <span data-testid="icon-refresh" className={className} />
  ),
  AlertTriangle: () => <span data-testid="icon-alert" />,
  FileText: ({ className }: { className?: string }) => (
    <span data-testid="icon-file-text" className={className} />
  ),
  FileSpreadsheet: ({ className }: { className?: string }) => (
    <span data-testid="icon-excel" className={className} />
  ),
  ChevronDown: () => <span data-testid="icon-chevron-down" />,
  CheckIcon: () => <span data-testid="icon-check" />,
}));

jest.mock('@/components/ui/pagination', () => ({
  Pagination: () => null,
}));

jest.mock('@/components/ui/select', () => {
  const React = require('react');
  const Passthrough = ({ children }: { children?: unknown }) =>
    React.createElement('div', null, children);
  return {
    Select: Passthrough,
    SelectTrigger: Passthrough,
    SelectValue: () => null,
    SelectContent: () => null,
    SelectItem: () => null,
  };
});

jest.mock('xlsx', () => ({
  utils: {
    json_to_sheet: jest.fn(() => ({})),
    book_new: jest.fn(() => ({})),
    book_append_sheet: jest.fn(),
  },
  write: jest.fn(() => new ArrayBuffer(0)),
}));

jest.mock('file-saver', () => ({ saveAs: jest.fn() }));

jest.mock('@/lib/utils', () => ({
  cn: (...args: unknown[]) => args.filter(Boolean).join(' '),
}));

// ── Imports bajo prueba (después de los mocks) ───────────────────────────────

import axios from 'axios';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import AliclikOrderTrackingView from '../AliclikOrderTrackingView';

// ── Casts ────────────────────────────────────────────────────────────────────

const mockUseAuth = jest.mocked(useAuth);
const mockAxiosGet = axios.get as jest.Mock;
const mockToast = toast as jest.Mocked<typeof toast>;

// ── Fixtures ─────────────────────────────────────────────────────────────────

const MOCK_AUTH = {
  auth: {
    user: { id: 'user-1', email: 'test@powip.com', role: 'ADMIN', permissions: [] },
    company: { id: 'company-1', name: 'Powip Test', stores: [] },
    accessToken: 'fake-token',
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

/** Pedido con aliclikDispatchStatus → debe aparecer en la vista */
const ORDER_TO_PREPARE = {
  id: 'order-1',
  orderNumber: 'ORD-001',
  storeId: 'store-1',
  aliclikDispatchStatus: 'TO_PREPARE',
  aliclikSyncedAt: '2025-06-01T10:00:00Z',
  created_at: '2025-06-01T09:00:00Z',
  updated_at: '2025-06-01T09:00:00Z',
  customer: { fullName: 'María García', id: 'c1', companyId: 'company-1' },
  receiptType: 'BOLETA',
  orderType: 'VENTA',
  salesChannel: 'WHATSAPP',
  closingChannel: 'WHATSAPP',
  deliveryType: 'DOMICILIO',
  courierId: null,
  courier: null,
  subtotal: '100',
  taxTotal: '0',
  shippingTotal: '10',
  discountTotal: '0',
  grandTotal: '110',
  status: 'PREPARADO',
  salesRegion: 'LIMA',
  cancellationReason: null,
  notes: null,
  items: [],
  payments: [],
};

/** Pedido con CANCELED */
const ORDER_CANCELED = {
  ...ORDER_TO_PREPARE,
  id: 'order-2',
  orderNumber: 'ORD-002',
  aliclikDispatchStatus: 'CANCELED',
  created_at: '2025-06-02T09:00:00Z',
  customer: { fullName: 'Juan Pérez', id: 'c2', companyId: 'company-1' },
};

/** Pedido con RETURNED */
const ORDER_RETURNED = {
  ...ORDER_TO_PREPARE,
  id: 'order-3',
  orderNumber: 'ORD-003',
  aliclikDispatchStatus: 'RETURNED',
  created_at: '2025-06-03T09:00:00Z',
  customer: { fullName: 'Ana Torres', id: 'c3', companyId: 'company-1' },
};

/** Pedido SIN aliclikDispatchStatus → NO debe aparecer */
const ORDER_NO_ALICLIK = {
  ...ORDER_TO_PREPARE,
  id: 'order-4',
  orderNumber: 'ORD-004',
  aliclikDispatchStatus: null,
  created_at: '2025-06-04T09:00:00Z',
  customer: { fullName: 'Pedro Ruiz', id: 'c4', companyId: 'company-1' },
};

// ── Setup ────────────────────────────────────────────────────────────────────

beforeEach(() => {
  jest.clearAllMocks();
  process.env.NEXT_PUBLIC_API_VENTAS = 'http://api-ventas';
  mockUseAuth.mockReturnValue(MOCK_AUTH as unknown as ReturnType<typeof useAuth>);
  mockAxiosGet.mockResolvedValue({ data: [ORDER_TO_PREPARE, ORDER_CANCELED, ORDER_NO_ALICLIK] });
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function renderView() {
  return render(<AliclikOrderTrackingView />);
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('AliclikOrderTrackingView', () => {

  // ── 1. Fetch al endpoint correcto y filtrado por aliclikDispatchStatus ─────

  describe('fetch inicial y filtrado de pedidos', () => {
    it('llama a axios.get con la URL correcta al montar', async () => {
      renderView();
      await waitFor(() => {
        expect(mockAxiosGet).toHaveBeenCalledWith(
          'http://api-ventas/order-header/store/store-1',
          expect.objectContaining({ headers: { Authorization: 'Bearer fake-token' }, signal: expect.any(AbortSignal) }),
        );
      });
    });

    it('muestra el pedido que tiene aliclikDispatchStatus', async () => {
      renderView();
      expect(await screen.findByText('ORD-001')).toBeInTheDocument();
    });

    it('muestra el número de pedido CANCELED que también tiene aliclikDispatchStatus', async () => {
      renderView();
      expect(await screen.findByText('ORD-002')).toBeInTheDocument();
    });

    it('NO muestra el pedido sin aliclikDispatchStatus (aliclikDispatchStatus: null)', async () => {
      renderView();
      // Esperar a que la carga termine (el pedido con estado aparece)
      await screen.findByText('ORD-001');
      expect(screen.queryByText('ORD-004')).not.toBeInTheDocument();
    });

    it('muestra el nombre del cliente del pedido con aliclikDispatchStatus', async () => {
      renderView();
      expect(await screen.findByText('María García')).toBeInTheDocument();
    });
  });

  // ── 2. Resumen de contadores por estado ────────────────────────────────────

  describe('resumen de contadores por estado', () => {
    it('muestra el label "Por preparar" en el resumen cuando hay un pedido TO_PREPARE', async () => {
      renderView();
      expect(await screen.findByRole('button', { name: /por preparar/i })).toBeInTheDocument();
    });

    it('muestra el label "Cancelados" en el resumen cuando hay un pedido CANCELED', async () => {
      renderView();
      expect(await screen.findByText('Cancelados')).toBeInTheDocument();
    });

    it('muestra el conteo 1 para el estado TO_PREPARE', async () => {
      // Datos: 1 TO_PREPARE, 1 CANCELED → la burbuja de conteo de TO_PREPARE es "1"
      renderView();
      // El componente renderiza el conteo en un span separado; verificamos que
      // el botón de "Por preparar" contiene el número "1"
      const toPrepareBtn = await screen.findByRole('button', { name: /por preparar/i });
      expect(toPrepareBtn).toHaveTextContent('1');
    });

    it('muestra el conteo 1 para el estado CANCELED', async () => {
      renderView();
      const canceledBtn = await screen.findByRole('button', { name: /cancelados\s*1/i });
      expect(canceledBtn).toHaveTextContent('1');
    });

    it('no muestra el resumen cuando no hay pedidos con aliclikDispatchStatus', async () => {
      mockAxiosGet.mockResolvedValue({ data: [ORDER_NO_ALICLIK] });
      renderView();
      await screen.findByText('No hay pedidos enviados a Aliclik');
      // El resumen de contadores (botón clicable) no aparece. Nota: "Por preparar"
      // existe igual como <option> del filtro de estado, por eso se chequea el botón del resumen.
      expect(screen.queryByRole('button', { name: /por preparar/i })).not.toBeInTheDocument();
    });

    it('muestra "Devueltos" en el resumen cuando hay un RETURNED', async () => {
      mockAxiosGet.mockResolvedValue({ data: [ORDER_TO_PREPARE, ORDER_RETURNED] });
      renderView();
      expect(await screen.findByText('Devueltos')).toBeInTheDocument();
    });
  });

  // ── 3. Tabs de filtro: Todos / Con problemas / Cancelados ─────────────────

  describe('tabs de filtro interno', () => {
    beforeEach(() => {
      mockAxiosGet.mockResolvedValue({
        data: [ORDER_TO_PREPARE, ORDER_CANCELED, ORDER_RETURNED],
      });
    });

    it('la tab "Todos" está activa por defecto y muestra todos los pedidos', async () => {
      renderView();
      // Todos los pedidos aliclik aparecen
      expect(await screen.findByText('ORD-001')).toBeInTheDocument();
      expect(screen.getByText('ORD-002')).toBeInTheDocument();
      expect(screen.getByText('ORD-003')).toBeInTheDocument();
    });

    it('la tab "Cancelados" muestra solo los pedidos CANCELED', async () => {
      const user = userEvent.setup();
      renderView();
      await screen.findByText('ORD-001');

      // El botón de tab tiene nombre exacto "Cancelados" (sin conteo).
      // El botón del resumen de estados tiene nombre "Cancelados 1" (con el span del count).
      // getByRole con name exacto "Cancelados" encuentra solo la tab.
      await user.click(screen.getByRole('button', { name: 'Cancelados' }));

      // Solo aparece el CANCELED
      expect(screen.getByText('ORD-002')).toBeInTheDocument();
      // Los otros quedan ocultos
      expect(screen.queryByText('ORD-001')).not.toBeInTheDocument();
      expect(screen.queryByText('ORD-003')).not.toBeInTheDocument();
    });

    it('la tab "Con problemas" muestra solo los pedidos RETURNED', async () => {
      const user = userEvent.setup();
      renderView();
      await screen.findByText('ORD-001');

      await user.click(screen.getByRole('button', { name: 'Con problemas' }));

      // Solo aparece el RETURNED
      expect(screen.getByText('ORD-003')).toBeInTheDocument();
      // Los otros quedan ocultos
      expect(screen.queryByText('ORD-001')).not.toBeInTheDocument();
      expect(screen.queryByText('ORD-002')).not.toBeInTheDocument();
    });

    it('volver a la tab "Todos" muestra todos los pedidos de nuevo', async () => {
      const user = userEvent.setup();
      renderView();
      await screen.findByText('ORD-001');

      // Ir a Cancelados
      await user.click(screen.getByRole('button', { name: 'Cancelados' }));
      expect(screen.queryByText('ORD-001')).not.toBeInTheDocument();

      // Volver a Todos
      await user.click(screen.getByRole('button', { name: 'Todos' }));
      expect(screen.getByText('ORD-001')).toBeInTheDocument();
      expect(screen.getByText('ORD-002')).toBeInTheDocument();
      expect(screen.getByText('ORD-003')).toBeInTheDocument();
    });

    it('la tab Cancelados con 0 pedidos CANCELED muestra el mensaje de vacío', async () => {
      // Solo hay TO_PREPARE y RETURNED, sin CANCELED
      mockAxiosGet.mockResolvedValue({ data: [ORDER_TO_PREPARE, ORDER_RETURNED] });
      const user = userEvent.setup();
      renderView();
      await screen.findByText('ORD-001');

      await user.click(screen.getByRole('button', { name: 'Cancelados' }));

      expect(screen.getByText('No hay pedidos enviados a Aliclik')).toBeInTheDocument();
    });
  });

  // ── 4. Botón "Actualizar" dispara nuevo fetch ──────────────────────────────

  describe('botón Actualizar', () => {
    it('el botón "Actualizar" está en el DOM', async () => {
      renderView();
      await screen.findByText('ORD-001');
      expect(screen.getByRole('button', { name: /actualizar/i })).toBeInTheDocument();
    });

    it('al hacer click en "Actualizar" se dispara un segundo fetch', async () => {
      const user = userEvent.setup();
      renderView();
      await screen.findByText('ORD-001');

      // Primer fetch ya fue llamado al montar
      expect(mockAxiosGet).toHaveBeenCalledTimes(1);

      await user.click(screen.getByRole('button', { name: /actualizar/i }));

      await waitFor(() => {
        expect(mockAxiosGet).toHaveBeenCalledTimes(2);
      });
    });

    it('el segundo fetch usa la misma URL que el inicial', async () => {
      const user = userEvent.setup();
      renderView();
      await screen.findByText('ORD-001');

      await user.click(screen.getByRole('button', { name: /actualizar/i }));

      await waitFor(() => {
        expect(mockAxiosGet).toHaveBeenNthCalledWith(
          2,
          'http://api-ventas/order-header/store/store-1',
          expect.objectContaining({ headers: { Authorization: 'Bearer fake-token' }, signal: expect.any(AbortSignal) }),
        );
      });
    });
  });

  // ── 5. Buscador — filtrado por N° de pedido y cliente ─────────────────────

  describe('buscador', () => {
    beforeEach(() => {
      mockAxiosGet.mockResolvedValue({
        data: [ORDER_TO_PREPARE, ORDER_CANCELED, ORDER_RETURNED],
      });
    });

    it('el placeholder del buscador indica "N° pedido o cliente..."', async () => {
      renderView();
      await screen.findByText('ORD-001');
      expect(screen.getByPlaceholderText(/n° pedido o cliente/i)).toBeInTheDocument();
    });

    it('buscar por número de pedido exacto muestra solo ese pedido', async () => {
      const user = userEvent.setup();
      renderView();
      await screen.findByText('ORD-001');

      await user.type(screen.getByPlaceholderText(/n° pedido o cliente/i), 'ORD-002');

      expect(screen.getByText('ORD-002')).toBeInTheDocument();
      expect(screen.queryByText('ORD-001')).not.toBeInTheDocument();
      expect(screen.queryByText('ORD-003')).not.toBeInTheDocument();
    });

    it('buscar por nombre de cliente filtra por fullName', async () => {
      const user = userEvent.setup();
      renderView();
      await screen.findByText('ORD-001');

      await user.type(screen.getByPlaceholderText(/n° pedido o cliente/i), 'Ana Torres');

      expect(screen.getByText('ORD-003')).toBeInTheDocument();
      expect(screen.queryByText('ORD-001')).not.toBeInTheDocument();
      expect(screen.queryByText('ORD-002')).not.toBeInTheDocument();
    });

    it('buscar por texto parcial del número de pedido filtra correctamente', async () => {
      const user = userEvent.setup();
      renderView();
      await screen.findByText('ORD-001');

      // "ORD" coincide con todos
      await user.type(screen.getByPlaceholderText(/n° pedido o cliente/i), 'ORD');

      expect(screen.getByText('ORD-001')).toBeInTheDocument();
      expect(screen.getByText('ORD-002')).toBeInTheDocument();
      expect(screen.getByText('ORD-003')).toBeInTheDocument();
    });

    it('buscar por texto sin coincidencia muestra el mensaje de vacío con hint de filtros', async () => {
      const user = userEvent.setup();
      renderView();
      await screen.findByText('ORD-001');

      await user.type(
        screen.getByPlaceholderText(/n° pedido o cliente/i),
        'XXXXXX-INEXISTENTE',
      );

      expect(screen.getByText('No hay pedidos enviados a Aliclik')).toBeInTheDocument();
      expect(screen.getByText(/probá quitando los filtros activos/i)).toBeInTheDocument();
    });

    it('borrar la búsqueda restaura todos los pedidos', async () => {
      const user = userEvent.setup();
      renderView();
      await screen.findByText('ORD-001');

      const input = screen.getByPlaceholderText(/n° pedido o cliente/i);
      await user.type(input, 'ORD-002');
      expect(screen.queryByText('ORD-001')).not.toBeInTheDocument();

      await user.clear(input);
      expect(screen.getByText('ORD-001')).toBeInTheDocument();
    });
  });

  // ── 6. Estado vacío ────────────────────────────────────────────────────────

  describe('estado vacío', () => {
    it('muestra "No hay pedidos enviados a Aliclik" cuando la API no devuelve pedidos', async () => {
      mockAxiosGet.mockResolvedValue({ data: [] });
      renderView();
      expect(await screen.findByText('No hay pedidos enviados a Aliclik')).toBeInTheDocument();
    });

    it('muestra "No hay pedidos enviados a Aliclik" cuando todos los pedidos carecen de aliclikDispatchStatus', async () => {
      mockAxiosGet.mockResolvedValue({ data: [ORDER_NO_ALICLIK] });
      renderView();
      expect(await screen.findByText('No hay pedidos enviados a Aliclik')).toBeInTheDocument();
    });

    it('no muestra el hint de filtros activos cuando no hay búsqueda ni filtros', async () => {
      mockAxiosGet.mockResolvedValue({ data: [] });
      renderView();
      await screen.findByText('No hay pedidos enviados a Aliclik');
      expect(screen.queryByText(/probá quitando los filtros activos/i)).not.toBeInTheDocument();
    });
  });

  // ── 7. No fetch si selectedStoreId es null ─────────────────────────────────

  describe('sin storeId', () => {
    it('no llama a axios.get cuando selectedStoreId es null', () => {
      mockUseAuth.mockReturnValue({
        ...MOCK_AUTH,
        selectedStoreId: null,
      } as unknown as ReturnType<typeof useAuth>);

      renderView();

      expect(mockAxiosGet).not.toHaveBeenCalled();
    });
  });

  // ── 8. Error de fetch ──────────────────────────────────────────────────────

  describe('error de fetch', () => {
    it('llama a toast.error cuando axios.get rechaza', async () => {
      mockAxiosGet.mockRejectedValue(new Error('Network error'));
      renderView();
      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent("No se pudieron cargar los pedidos.");
      });
    });

    it('no crashea el componente cuando el fetch falla', async () => {
      mockAxiosGet.mockRejectedValue(new Error('500'));
      renderView();
      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent("No se pudieron cargar los pedidos.");
      });
      // El componente sigue en pie — la tabla vacía se muestra
      expect(screen.queryByText('No hay pedidos enviados a Aliclik')).not.toBeInTheDocument();
    });
  });

  // ── 9. Banner de devueltos ─────────────────────────────────────────────────

  describe('banner de pedidos devueltos', () => {
    it('muestra el banner de alerta cuando hay pedidos RETURNED en la tab "Todos"', async () => {
      mockAxiosGet.mockResolvedValue({ data: [ORDER_TO_PREPARE, ORDER_RETURNED] });
      renderView();
      expect(
        await screen.findByText(/pedido.* devuelto.* en Aliclik/i),
      ).toBeInTheDocument();
    });

    it('el banner tiene role="alert"', async () => {
      mockAxiosGet.mockResolvedValue({ data: [ORDER_TO_PREPARE, ORDER_RETURNED] });
      renderView();
      await screen.findByText(/devuelto.* en Aliclik/i);
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    it('el banner NO aparece cuando no hay pedidos RETURNED', async () => {
      // Solo TO_PREPARE y CANCELED → sin RETURNED
      mockAxiosGet.mockResolvedValue({ data: [ORDER_TO_PREPARE, ORDER_CANCELED] });
      renderView();
      await screen.findByText('ORD-001');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('click en "Ver devueltos" activa la tab "Con problemas"', async () => {
      mockAxiosGet.mockResolvedValue({ data: [ORDER_TO_PREPARE, ORDER_RETURNED] });
      const user = userEvent.setup();
      renderView();
      await screen.findByRole('alert');

      await user.click(screen.getByRole('button', { name: /ver devueltos/i }));

      // Solo el RETURNED aparece en la tabla
      expect(screen.getByText('ORD-003')).toBeInTheDocument();
      expect(screen.queryByText('ORD-001')).not.toBeInTheDocument();
    });
  });

  // ── 10. Contador de registros ──────────────────────────────────────────────

  describe('contador de registros visibles', () => {
    it('muestra "2 registros" cuando hay 2 pedidos con aliclikDispatchStatus', async () => {
      renderView();
      expect(await screen.findByText(/2 registros/i)).toBeInTheDocument();
    });

    it('muestra "1 registro" cuando solo un pedido pasa el filtro', async () => {
      const user = userEvent.setup();
      renderView();
      await screen.findByText('ORD-001');

      await user.type(screen.getByPlaceholderText(/n° pedido o cliente/i), 'ORD-001');

      expect(screen.getByText(/1 registro$/)).toBeInTheDocument();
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
    const view = render(<AliclikOrderTrackingView />);
    expect(await screen.findByRole('button', { name: /Exportar Excel/ })).toBeInTheDocument();
    view.unmount();
    useCanExportGuides.mockReturnValue(false);
    render(<AliclikOrderTrackingView />);
    expect(await screen.findByRole('button', { name: /^Actualizar/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Exportar Excel/ })).not.toBeInTheDocument();
  });
});
