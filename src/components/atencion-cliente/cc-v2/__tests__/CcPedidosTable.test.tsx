/* eslint-disable @typescript-eslint/no-require-imports */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CcPedidosTable } from '../CcPedidosTable';
import { OrderDetailModalProvider } from '@/components/orders/OrderDetailModal';
import { OrderHeader } from '@/interfaces/IOrder';

/* ---------------------------------------------------------------
   Mocks de infraestructura — la columna "EVA" renderiza
   SendToEvaButton → SendToEvaModal, que llama a useAuth()
   incondicionalmente (aunque el modal esté cerrado) y usa
   evaService para cargar credenciales si llega a abrirse.
   Estos tests no ejercitan el flujo EVA, solo necesitan que
   el árbol renderice sin explotar.
--------------------------------------------------------------- */
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('@/services/evaService', () => ({
  getEvaCredentials: jest.fn(),
  createEvaOrder: jest.fn(),
}));

/* El botón real abre SendToEvaModal (useAuth + evaService + combobox de distrito).
   Estos tests sólo verifican el GATE de visibilidad (courier EVA + sin evaStatus),
   así que se reemplaza por un placeholder que expone su label y el orderId. */
jest.mock('@/components/eva/SendToEvaButton', () => ({
  __esModule: true,
  default: ({
    label,
    orderId,
    orderNumber,
    awaitingApprovalAmount,
  }: {
    label?: string;
    orderId: string;
    orderNumber?: string;
    awaitingApprovalAmount?: number;
  }) => {
    const React = require('react');
    return React.createElement(
      'button',
      {
        type: 'button',
        'data-order-id': orderId,
        'data-order-number': orderNumber,
        'data-awaiting': awaitingApprovalAmount,
      },
      label ?? 'Enviar a EVA',
    );
  },
}));

import { useAuth } from '@/contexts/AuthContext';
import { getEvaCredentials } from '@/services/evaService';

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
  selectedStoreId: null,
  setSelectedStore: jest.fn(),
  inventories: [],
  refreshInventories: jest.fn(),
  hasPermission: jest.fn().mockReturnValue(true),
};

/* ---------------------------------------------------------------
   Mock mínimo de OrderHeader
   Solo los campos obligatorios + los relevantes para los tests.
--------------------------------------------------------------- */
function makeOrder(overrides: Partial<OrderHeader> = {}): OrderHeader {
  return {
    id: 'order-1',
    orderNumber: 'ORD-001',
    receiptType: 'BOLETA',
    orderType: 'VENTA',
    storeId: 'store-1',
    customer: {
      id: 'client-1',
      companyId: 'company-1',
      fullName: 'Juan Pérez',
      phoneNumber: '999111222',
      clientType: 'TRADICIONAL',
      province: 'Lima',
      city: 'Lima',
      district: 'Miraflores',
      address: 'Av. Test 123',
      isActive: true,
    },
    salesChannel: 'WHATSAPP',
    closingChannel: 'WHATSAPP',
    deliveryType: 'DOMICILIO',
    courierId: null,
    courier: null,
    subtotal: '100.00',
    taxTotal: '0.00',
    shippingTotal: '0.00',
    discountTotal: '0.00',
    grandTotal: '100.00',
    status: 'PENDIENTE',
    salesRegion: 'LIMA',
    cancellationReason: null,
    notes: null,
    items: [],
    payments: [],
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    subEstadoCc: 'por_confirmar',
    ...overrides,
  };
}

/* ---------------------------------------------------------------
   Props base mínimas
--------------------------------------------------------------- */
const baseProps = {
  tipoGestion: 'cod' as const,
  selectedIds: new Set<string>(),
  onToggle: jest.fn(),
  onToggleAll: jest.fn(),
  onWhatsApp: jest.fn(),
  onGestionarPago: jest.fn(),
};

function renderTable(
  data: OrderHeader[],
  extra: Partial<typeof baseProps & {
    onRecuperar?: (o: OrderHeader) => void;
    stores?: { id: string; name: string }[];
  }> = {},
) {
  return render(
    <CcPedidosTable
      data={data}
      {...baseProps}
      {...extra}
    />,
    { wrapper: OrderDetailModalProvider },
  );
}

describe('CcPedidosTable — botón "Recuperar venta"', () => {
  beforeEach(() => {
    jest.mocked(useAuth).mockReturnValue(MOCK_AUTH as unknown as ReturnType<typeof useAuth>);
    // getEvaCredentials nunca resuelve por defecto — el modal EVA no se abre en estos tests.
    jest.mocked(getEvaCredentials).mockReturnValue(new Promise(() => {}));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('(sanity) renderiza el orderNumber del pedido', () => {
    renderTable([makeOrder()]);
    expect(screen.getByText('ORD-001')).toBeInTheDocument();
  });

  it('muestra el botón cuando subEstadoCc=anulado_cc y onRecuperar está provisto', () => {
    const order = makeOrder({ subEstadoCc: 'anulado_cc' });
    const onRecuperar = jest.fn();

    renderTable([order], { onRecuperar });

    expect(screen.getByTitle('Recuperar venta')).toBeInTheDocument();
  });

  it('al hacer click en "Recuperar venta" llama onRecuperar con el order correcto', async () => {
    const order = makeOrder({ subEstadoCc: 'anulado_cc' });
    const onRecuperar = jest.fn();

    renderTable([order], { onRecuperar });

    await userEvent.click(screen.getByTitle('Recuperar venta'));

    expect(onRecuperar).toHaveBeenCalledTimes(1);
    expect(onRecuperar).toHaveBeenCalledWith(order);
  });

  it('NO renderiza el botón cuando subEstadoCc=por_confirmar (no anulado)', () => {
    const order = makeOrder({ subEstadoCc: 'por_confirmar' });
    const onRecuperar = jest.fn();

    renderTable([order], { onRecuperar });

    expect(screen.queryByTitle('Recuperar venta')).toBeNull();
  });

  it('trata como anulado un pedido status=ANULADO que conservó sub-estado de cola (anulado desde Ventas/Shopify)', () => {
    const order = makeOrder({ status: 'ANULADO', subEstadoCc: 'por_confirmar' } as Partial<OrderHeader>);
    renderTable([order], { onRecuperar: jest.fn() });

    expect(screen.getByText('Anulado CC')).toBeInTheDocument();
    expect(screen.queryByText('Por confirmar')).toBeNull();
    expect(screen.getByTitle('Recuperar venta')).toBeInTheDocument();
  });

  it('NO renderiza el botón cuando subEstadoCc=anulado_cc pero onRecuperar no está provisto', () => {
    const order = makeOrder({ subEstadoCc: 'anulado_cc' });

    // onRecuperar ausente (no se pasa la prop)
    renderTable([order]);

    expect(screen.queryByTitle('Recuperar venta')).toBeNull();
  });
});

describe('CcPedidosTable — gate del botón "Enviar a EVA" por fila', () => {
  beforeEach(() => {
    jest.mocked(useAuth).mockReturnValue(MOCK_AUTH as unknown as ReturnType<typeof useAuth>);
    jest.mocked(getEvaCredentials).mockReturnValue(new Promise(() => {}));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('muestra el botón cuando el courier del pedido es EVA (grafía compuesta) y no fue enviado', () => {
    renderTable([makeOrder({ courier: 'Eva Courier', evaStatus: null })]);
    expect(screen.getByRole('button', { name: /enviar/i })).toBeInTheDocument();
  });

  it('muestra el botón cuando el courier es "EVA" exacto y no fue enviado', () => {
    renderTable([makeOrder({ courier: 'EVA', evaStatus: null })]);
    expect(screen.getByRole('button', { name: /enviar/i })).toBeInTheDocument();
  });

  it('NO muestra el botón cuando el pedido no tiene courier asignado', () => {
    renderTable([makeOrder({ courier: null })]);
    expect(screen.queryByRole('button', { name: /enviar/i })).toBeNull();
  });

  it('NO muestra el botón cuando el courier no es EVA', () => {
    renderTable([makeOrder({ courier: 'Shalom' })]);
    expect(screen.queryByRole('button', { name: /enviar/i })).toBeNull();
  });

  it('NO muestra el botón cuando el pedido ya fue enviado (tiene evaStatus)', () => {
    renderTable([makeOrder({ courier: 'EVA', evaStatus: 'REGISTRADO' })]);
    expect(screen.queryByRole('button', { name: /enviar/i })).toBeNull();
  });

  it('le pasa al botón el adelanto sin aprobar (un Yape PENDING no resta del cobro) y el N° de pedido', () => {
    renderTable([
      makeOrder({
        courier: 'EVA',
        evaStatus: null,
        grandTotal: '179.00',
        payments: [{ id: 'p1', amount: '20.00', status: 'PENDING', paymentMethod: 'YAPE' }] as unknown as OrderHeader['payments'],
      }),
    ]);
    const button = screen.getByRole('button', { name: /enviar/i });
    expect(button).toHaveAttribute('data-awaiting', '20');
    expect(button).toHaveAttribute('data-order-number', 'ORD-001');
  });

  it('con el adelanto ya aprobado no hay nada por aprobar', () => {
    renderTable([
      makeOrder({
        courier: 'EVA',
        evaStatus: null,
        grandTotal: '179.00',
        payments: [{ id: 'p1', amount: '20.00', status: 'PAID', paymentMethod: 'YAPE' }] as unknown as OrderHeader['payments'],
      }),
    ]);
    expect(screen.getByRole('button', { name: /enviar/i })).toHaveAttribute('data-awaiting', '0');
  });

  it('mantiene el badge de estado EVA aunque el botón no se muestre', () => {
    renderTable([makeOrder({ courier: 'EVA', evaStatus: 'ENTREGADO' })]);
    expect(screen.getByText('Entregado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /enviar/i })).toBeNull();
  });
});

/* ---------------------------------------------------------------
   Columna «Tienda»: con varias tiendas debe mostrar la tienda de POWIP
   del pedido (no solo el vendor de Shopify, que es igual en ambas).
--------------------------------------------------------------- */
describe('CcPedidosTable — columna «Tienda» con varias tiendas', () => {
  const LEGACY = { id: 'store-legacy', name: 'AMAGREEN' };
  const COMERCIAL = { id: 'store-comercial', name: 'AMAGREEN MINORISTA' };
  const shopifyDeAma = (id: string, orderNumber: string, storeId: string) =>
    makeOrder({
      id,
      orderNumber,
      storeId,
      externalSource: 'shopify',
      // Las dos shops de AMA venden con el mismo vendor: la etiqueta vieja no las distingue.
      externalData: { line_items: [{ vendor: 'Amagreen' }] },
    });

  beforeEach(() => {
    jest.mocked(useAuth).mockReturnValue(MOCK_AUTH as unknown as ReturnType<typeof useAuth>);
    jest.mocked(getEvaCredentials).mockReturnValue(new Promise(() => {}));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('cada fila muestra el nombre de la tienda de Powip a la que pertenece', () => {
    renderTable(
      [shopifyDeAma('o1', 'ORD-001', COMERCIAL.id), shopifyDeAma('o2', 'ORD-002', LEGACY.id)],
      { stores: [LEGACY, COMERCIAL] },
    );
    const badges = screen.getAllByTestId('cc-tienda-powip').map((el) => el.textContent);
    expect(badges).toEqual(['AMAGREEN MINORISTA', 'AMAGREEN']);
  });

  it('conserva la marca del producto (vendor) como dato secundario', () => {
    renderTable([shopifyDeAma('o1', 'ORD-001', COMERCIAL.id)], { stores: [LEGACY, COMERCIAL] });
    expect(screen.getByTestId('cc-tienda-powip')).toHaveTextContent('AMAGREEN MINORISTA');
    expect(screen.getByTestId('cc-tienda-vendor')).toHaveTextContent('AMAGREEN');
  });

  it('no repite la etiqueta secundaria cuando coincide con el nombre de la tienda', () => {
    renderTable(
      [shopifyDeAma('o1', 'ORD-001', LEGACY.id)], // vendor «AMAGREEN» == tienda «AMAGREEN»
      { stores: [LEGACY, COMERCIAL] },
    );
    expect(screen.getByTestId('cc-tienda-powip')).toHaveTextContent('AMAGREEN');
    expect(screen.queryByTestId('cc-tienda-vendor')).toBeNull();
  });

  it('con una sola tienda la columna queda como antes: solo el vendor, sin badge de tienda', () => {
    renderTable([shopifyDeAma('o1', 'ORD-001', LEGACY.id)], { stores: [LEGACY] });
    expect(screen.queryByTestId('cc-tienda-powip')).toBeNull();
    expect(screen.getByText('AMAGREEN')).toBeInTheDocument();
  });

  it('sin la prop stores se comporta como antes', () => {
    renderTable([shopifyDeAma('o1', 'ORD-001', LEGACY.id)]);
    expect(screen.queryByTestId('cc-tienda-powip')).toBeNull();
    expect(screen.getByText('AMAGREEN')).toBeInTheDocument();
  });

  it('un pedido sin vendor ni canal igual muestra su tienda de Powip', () => {
    renderTable([makeOrder({ storeId: COMERCIAL.id })], { stores: [LEGACY, COMERCIAL] });
    expect(screen.getByTestId('cc-tienda-powip')).toHaveTextContent('AMAGREEN MINORISTA');
  });
});

describe('CcPedidosTable — columna N° Externo (FEAT-31)', () => {
  beforeEach(() => {
    jest.mocked(useAuth).mockReturnValue(MOCK_AUTH as unknown as ReturnType<typeof useAuth>);
    jest.mocked(getEvaCredentials).mockReturnValue(new Promise(() => {}));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('con un pedido que trae N° externo muestra la columna junto a N° Orden y el número', () => {
    renderTable([
      makeOrder({ externalOrderNumber: 'AGPE923190' }),
      makeOrder({ id: 'order-2', orderNumber: 'ORD-002' }),
    ]);

    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers.slice(1, 3)).toEqual(['N° Orden', 'N° Externo']);
    expect(screen.getByText('AGPE923190')).toBeInTheDocument();
  });

  it('sin ningún N° externo no dibuja la columna', () => {
    renderTable([makeOrder()]);

    expect(screen.getByRole('columnheader', { name: 'N° Orden' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'N° Externo' })).not.toBeInTheDocument();
  });
});

describe('CcPedidosTable — aviso "Cliente ya tiene pedido"', () => {
  beforeEach(() => {
    jest.mocked(useAuth).mockReturnValue(MOCK_AUTH as unknown as ReturnType<typeof useAuth>);
    jest.mocked(getEvaCredentials).mockReturnValue(new Promise(() => {}));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('muestra el aviso con el número y el estado del pedido previo', () => {
    renderTable([
      makeOrder({
        ccPedidoPrevio: {
          id: 'order-prev',
          orderNumber: 'ORD-164050',
          status: 'DESPACHADO',
          createdAt: '2026-12-01T10:00:00.000Z',
        },
      }),
    ]);

    const aviso = screen.getByTestId('cc-pedido-previo');
    expect(aviso).toHaveTextContent('Cliente ya tiene pedido');
    expect(screen.getByRole('button', { name: 'Ver detalle del pedido ORD-164050' })).toBeInTheDocument();
    expect(aviso).toHaveTextContent('Despachado');
  });

  it('muestra "En camino" cuando el pedido previo está EN_ENVIO', () => {
    renderTable([
      makeOrder({
        ccPedidoPrevio: {
          id: 'order-prev',
          orderNumber: 'ORD-167608',
          status: 'EN_ENVIO',
          createdAt: '2026-12-10T10:00:00.000Z',
        },
      }),
    ]);

    expect(screen.getByTestId('cc-pedido-previo')).toHaveTextContent('En camino');
  });

  it('muestra "Entregado" cuando el pedido previo está ENTREGADO', () => {
    renderTable([
      makeOrder({
        ccPedidoPrevio: {
          id: 'order-prev',
          orderNumber: 'ORD-165709',
          status: 'ENTREGADO',
          createdAt: '2026-11-20T10:00:00.000Z',
        },
      }),
    ]);

    expect(screen.getByTestId('cc-pedido-previo')).toHaveTextContent('Entregado');
  });

  it('sin pedido previo no dibuja el aviso', () => {
    renderTable([makeOrder()]);

    expect(screen.queryByTestId('cc-pedido-previo')).toBeNull();
  });

  it('con ccPedidoPrevio=null no dibuja el aviso', () => {
    renderTable([makeOrder({ ccPedidoPrevio: null })]);

    expect(screen.queryByTestId('cc-pedido-previo')).toBeNull();
  });

  it('el aviso no bloquea la fila: el pedido se sigue pudiendo seleccionar', async () => {
    const onToggle = jest.fn();
    renderTable(
      [
        makeOrder({
          ccPedidoPrevio: {
            id: 'order-prev',
            orderNumber: 'ORD-164050',
            status: 'ENTREGADO',
            createdAt: '2026-12-01T10:00:00.000Z',
          },
        }),
      ],
      { onToggle },
    );

    const checkboxes = screen.getAllByRole('checkbox');
    await userEvent.click(checkboxes[checkboxes.length - 1]);

    expect(onToggle).toHaveBeenCalledWith('order-1');
  });
});

describe('CcPedidosTable — aviso "Confirmado por Flujos"', () => {
  const NOTICE = 'Confirmado por Flujos con cambios: total S/ 120,00 (Shopify S/ 110,00).';

  beforeEach(() => {
    jest.mocked(useAuth).mockReturnValue(MOCK_AUTH as unknown as ReturnType<typeof useAuth>);
    jest.mocked(getEvaCredentials).mockReturnValue(new Promise(() => {}));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('muestra el aviso de la fila cuando Flujos confirmó con cambios (REVIEW)', () => {
    renderTable([
      makeOrder({
        flujosConfirmation: { outcome: 'REVIEW', notice: NOTICE, linkedAt: '2026-12-20T15:00:00.000Z' },
      }),
    ]);

    expect(screen.getByTestId('cc-flujos-aviso')).toHaveTextContent(NOTICE);
  });

  it.each(['CONFIRMED', 'ALREADY_HANDLED'] as const)('con %s no dibuja el aviso', (outcome) => {
    renderTable([
      makeOrder({
        flujosConfirmation: { outcome, notice: null, linkedAt: '2026-12-20T15:00:00.000Z' },
      }),
    ]);

    expect(screen.queryByTestId('cc-flujos-aviso')).toBeNull();
  });

  it('sin vínculo (null o ausente) no dibuja el aviso', () => {
    renderTable([makeOrder({ flujosConfirmation: null }), makeOrder({ id: 'order-2' })]);

    expect(screen.queryByTestId('cc-flujos-aviso')).toBeNull();
  });
});

describe('CcPedidosTable — columna Asesora', () => {
  beforeEach(() => {
    jest.mocked(useAuth).mockReturnValue(MOCK_AUTH as unknown as ReturnType<typeof useAuth>);
    jest.mocked(getEvaCredentials).mockReturnValue(new Promise(() => {}));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  const nombres = new Map([
    ['ana', 'Ana'],
    ['beto', 'Beto'],
  ]);

  it('sin mapa de nombres no muestra la columna', () => {
    renderTable([makeOrder()]);
    expect(screen.queryByRole('columnheader', { name: 'Asesora' })).not.toBeInTheDocument();
  });

  it('asesora (sin selector) ve el nombre o «Sin asesora»', () => {
    render(
      <CcPedidosTable
        data={[makeOrder({ id: 'o1', ccAgenteId: 'ana' }), makeOrder({ id: 'o2', orderNumber: 'ORD-002', ccAgenteId: null })]}
        {...baseProps}
        asesoraNombres={nombres}
      />,
      { wrapper: OrderDetailModalProvider },
    );
    expect(screen.getByRole('columnheader', { name: 'Asesora' })).toBeInTheDocument();
    expect(screen.getByText('Ana')).toBeInTheDocument();
    expect(screen.getByText('Sin asesora')).toBeInTheDocument();
    expect(screen.queryByTestId('cc-asesora-select')).not.toBeInTheDocument();
  });

  it('gestor cambia la asesora y puede devolver el pedido a la bolsa', async () => {
    const user = userEvent.setup();
    const onAsignarAsesora = jest.fn();
    const order = makeOrder({ id: 'o1', ccAgenteId: 'ana' });
    render(
      <CcPedidosTable
        data={[order]}
        {...baseProps}
        asesoraNombres={nombres}
        asesorasActivas={[{ id: 'ana', nombre: 'Ana' }, { id: 'beto', nombre: 'Beto' }]}
        onAsignarAsesora={onAsignarAsesora}
      />,
      { wrapper: OrderDetailModalProvider },
    );
    const select = screen.getByTestId('cc-asesora-select');
    await user.selectOptions(select, 'beto');
    expect(onAsignarAsesora).toHaveBeenLastCalledWith(order, 'beto');
    await user.selectOptions(select, 'Sin asesora');
    expect(onAsignarAsesora).toHaveBeenLastCalledWith(order, null);
  });

  it('asesora pausada aparece marcada y no se puede elegir', () => {
    render(
      <CcPedidosTable
        data={[makeOrder({ id: 'o1', ccAgenteId: 'ana' })]}
        {...baseProps}
        asesoraNombres={nombres}
        asesorasActivas={[{ id: 'beto', nombre: 'Beto' }]}
        onAsignarAsesora={jest.fn()}
      />,
      { wrapper: OrderDetailModalProvider },
    );
    const pausada = screen.getByRole('option', { name: 'Ana (pausada)' }) as HTMLOptionElement;
    expect(pausada.disabled).toBe(true);
  });
});
