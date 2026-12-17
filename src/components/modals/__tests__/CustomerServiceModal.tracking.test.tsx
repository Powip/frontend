/* eslint-disable @typescript-eslint/no-require-imports */
import type { ReactNode } from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import type { OrderLabelPrintRequest } from '@/components/order-labels/types';

// FEAT-40 F5: el modal nuevo de etiquetas. Con `mockLabelsEnabled = false` (cada beforeEach) los tests de hoy cubren
// la ruta vieja sin cambios.
let mockLabelsEnabled = false;
let mockLabelsDialog: ReactNode = null;
/** La pestaña que muestra el modal de etiquetas (`currentTab()` del hook); null = sin modal. */
let mockLabelsTab: 'picking' | 'despacho' | null = null;
const mockOpenLabels = jest.fn();
const mockCloseLabels = jest.fn();
// «WhatsApp y canales» va con el CRM (react-query); aquí no hay QueryClientProvider.
jest.mock('@/hooks/useCrmPlan', () => ({
  ...jest.requireActual('@/hooks/useCrmPlan'),
  useCrmAccess: () => ({ data: { allowed: false } }),
}));
jest.mock('@/components/order-labels/useOrderLabelPrint', () => ({
  useOrderLabelPrint: () => ({ enabled: mockLabelsEnabled, open: mockOpenLabels, close: mockCloseLabels, dialog: mockLabelsDialog, currentTab: () => mockLabelsTab }),
}));
const lastLabelsRequest = () => mockOpenLabels.mock.calls.at(-1)![0] as OrderLabelPrintRequest;

jest.mock('axios', () => {
  const isAxiosError = (e: unknown) =>
    Boolean(e && (e as { isAxiosError?: boolean }).isAxiosError);
  return {
    default: { get: jest.fn(), patch: jest.fn(), post: jest.fn(), isAxiosError },
    get: jest.fn(),
    patch: jest.fn(),
    post: jest.fn(),
    isAxiosError,
  };
});

jest.mock('@/lib/axiosAuth', () => ({ __esModule: true, default: jest.requireMock('axios') }));

jest.mock('sonner', () => ({
  toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn(), info: jest.fn() },
}));

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn() }),
  usePathname: jest.fn(() => '/ventas'),
}));

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('@/components/ui/dialog', () => {
  const Dialog = ({ open, children }: { open?: boolean; children?: React.ReactNode }) =>
    open ? <div data-testid="dialog">{children}</div> : null;
  const DialogContent = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  const DialogHeader = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  const DialogTitle = ({ children }: { children?: React.ReactNode }) => <h2>{children}</h2>;
  return { Dialog, DialogContent, DialogHeader, DialogTitle };
});

jest.mock('@/utils/downloadNotaVentaPdf', () => ({ downloadNotaVentaPdf: jest.fn() }));
jest.mock('@/utils/printOrderLabel', () => ({ printOrderLabel: jest.fn() }));
jest.mock('@/utils/printCustomerShippingLabel', () => ({ printCustomerShippingLabel: jest.fn() }));
jest.mock('@/hooks/useQrCode', () => ({ useQRCode: () => '' }));
jest.mock('@/hooks/useCcPurchaseConfirmationAccess', () => ({ useCcPurchaseConfirmationAccess: () => ({ canConfirm: false }) }));
jest.mock('@/services/shalomService', () => ({ trackShalomGuide: jest.fn() }));

jest.mock('@/components/modals/CancellationModal', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/modals/AddProductsModal', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/modals/PaymentVerificationModal', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/modals/GuideDetailsModal', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/modals/ScheduledDeliverySection', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/modals/ShalomDocumentModal', () => ({ ShalomDocumentCard: () => null }));
jest.mock('@/app/centro-envios/components/ReassignDeliveryModal', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/atencion-cliente/cc-v2/DatosIncompletosBlock', () => ({ DatosIncompletosBlock: () => null }));
jest.mock('@/components/atencion-cliente/cc-v2/CcGestionPanel', () => ({ CcGestionPanel: () => null }));
jest.mock('@/components/atencion-cliente/cc-v2/CcScriptPanel', () => ({ CcScriptPanel: () => null }));

jest.mock('@/components/registrar-venta/SaleUnitLifecycleModal', () => ({ __esModule: true, default: ({ action, orderId }: { action: string; orderId: string }) => <div data-testid="lifecycle-flow">{action}:{orderId}</div> }));
jest.mock('@/components/registrar-venta/SaleUnitLifecycleActions', () => ({ SaleUnitLifecycleButtons: () => null }));
jest.mock('@/components/ui/select', () => ({
  Select: ({ children, onValueChange, value, disabled }: any) => <select aria-label="Order status" value={value} disabled={disabled} onChange={(event) => onValueChange(event.target.value)}>{children}</select>,
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: any) => <>{children}</>,
  SelectItem: ({ children, value }: any) => <option value={value}>{children}</option>,
}));

import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import CustomerServiceModal from '@/components/modals/CustomerServiceModal';

const axios = require('axios');

const base = { id: 'order-1', status: 'PREPARADO', payments: [], courier: 'Local', unitAssignmentStatus: 'NONE' };
const tracked = { ...base, hasTrackedUnits: true, unitCatalogValidated: true, unitAssignmentStatus: 'CONFIRMED', stockVersion: 1, confirmedStockVersion: 1 };
function setup(header: Record<string, unknown>, response: Record<string, unknown>, pendingBalance = 0) {
  const receipt = { orderId: 'order-1', orderNumber: 'ORD-0001', status: header.status, createdAt: '2026-09-01T10:00:00.000Z',
    customer: { fullName: 'Cliente Prueba', phoneNumber: '999999999', address: 'Av. Brasil 500' }, items: header.hasTrackedUnits ? [{ productName: 'Teléfono', quantity: 1, unitPrice: 100, subtotal: 100, discountAmount: 0, units: [{ id: 'unit-1', code: '001234567890123', status: 'RESERVED' }] }] : [], payments: [],
    totals: { productsTotal: 100, taxTotal: 0, shippingTotal: 0, discountTotal: 0, grandTotal: 100, totalPaid: 100 - pendingBalance, pendingAmount: pendingBalance } };
  const impl = (url: string) => {
    if (url.endsWith('/receipt')) return Promise.resolve({ data: receipt });
    if (url.endsWith('/evidence') || url.includes('/log-ventas/')) return Promise.resolve({ data: [] });
    if (url.includes('/order-header/')) return Promise.resolve({ data: header });
    return Promise.reject(new Error('not found'));
  };
  axios.get.mockImplementation(impl);
  axios.default.get.mockImplementation(impl);
  axios.patch.mockResolvedValue({ data: response });
  axios.default.patch.mockResolvedValue({ data: response });
  return render(<CustomerServiceModal open orderId="order-1" onClose={jest.fn()} hideCallManagement shippingGuide={null} />);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLabelsEnabled = false;
  mockLabelsDialog = null;
  mockLabelsTab = null;
});
afterEach(() => jest.restoreAllMocks());

describe('CustomerServiceModal: tracked status transitions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    require('@/utils/printOrderLabel').printOrderLabel.mockReset().mockResolvedValue(undefined);
    require('@/utils/downloadNotaVentaPdf').downloadNotaVentaPdf.mockReset().mockResolvedValue(undefined);
    require('@/utils/printCustomerShippingLabel').printCustomerShippingLabel.mockReset().mockResolvedValue(undefined);
    jest.mocked(useAuth).mockReturnValue({ auth: { accessToken: 'token', company: { id: 'company-a', stores: [] }, user: { id: 'user-a' } }, hasPermission: () => false } as any);
    process.env.NEXT_PUBLIC_API_VENTAS = 'https://ventas.test';
  });
  async function changeStatus(status: string) {
    const select = await screen.findByRole('combobox', { name: 'Order status' });
    await act(async () => { fireEvent.change(select, { target: { value: status } }); });
  }
  it('shows a legacy paid order as operationally pending with an independent paid badge', async () => {
    setup({ ...base, status: 'PAGADO' }, {});
    expect(await screen.findByRole('combobox', { name: 'Order status' })).toHaveValue('PENDIENTE');
    expect(screen.getByText('Pagado')).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'PAGADO' })).not.toBeInTheDocument();
  });
  it.each(['DESPACHADO', 'ENTREGADO'])('allows %s after approval with one cent unapproved, without altering payment', async (status) => {
    setup({ ...base, status: 'EN_ENVIO' }, { ...base, status }, 0.01);
    await changeStatus(status);
    await waitFor(() => expect(axios.patch).toHaveBeenCalledWith('https://ventas.test/order-header/order-1', { status }));
    expect(toast.error).not.toHaveBeenCalled();
    expect(axios.patch).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ payments: expect.anything() }));
  });
  it('shows acknowledged quantity hold while blocking preparation without unit assignment', async () => {
    setup({ ...tracked, status: 'PENDIENTE', unitAssignmentStatus: 'PENDING_SELECTION', unitStockState: 'reserved' }, {});
    expect(await screen.findByText('Stock reservado · falta asignar IMEI/serie')).toBeInTheDocument();
    await changeStatus('PREPARADO');
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('falta asignar IMEI/serie')));
    expect(axios.patch).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });
  it('opens physical return before cancelling an in-transit tracked order and sends no status patch', async () => {
    setup({ ...tracked, status: 'EN_ENVIO' }, {});
    await changeStatus('ANULADO');
    expect(await screen.findByTestId('lifecycle-flow')).toHaveTextContent('return:order-1');
    expect(axios.patch).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });
  it('routes confirmed serial dispatch through the authenticated status endpoint', async () => {
    setup(tracked, { ...tracked, status: 'EN_ENVIO' });
    await changeStatus('EN_ENVIO');
    await waitFor(() => expect(axios.patch).toHaveBeenCalledWith('https://ventas.test/order-header/manual/order-1/status', { status: 'EN_ENVIO' }));
    expect(toast.success).toHaveBeenCalledWith('Estado actualizado a EN_ENVIO');
    expect(axios.get).toHaveBeenCalledWith('https://ventas.test/order-header/manual/order-1/receipt');
    expect(axios.get).not.toHaveBeenCalledWith('https://ventas.test/order-header/order-1/receipt');
    expect(screen.getByText('IMEI / series: 001234567890123')).toBeInTheDocument();
  });
  it('preserves the legacy NONE status endpoint', async () => {
    setup(base, { ...base, status: 'EN_ENVIO' });
    await changeStatus('EN_ENVIO');
    await waitFor(() => expect(axios.patch).toHaveBeenCalledWith('https://ventas.test/order-header/order-1', { status: 'EN_ENVIO' }));
    expect(toast.success).toHaveBeenCalledWith('Estado actualizado a EN_ENVIO');
    expect(axios.get).toHaveBeenCalledWith('https://ventas.test/order-header/order-1/receipt');
  });
  it('loads Angela legacy CC detail and permits preparation with its existing stock', async () => {
    const angela = { ...base, status: 'PENDIENTE', commercialStage: null, subEstadoCc: 'entrega_lima', canalOrigen: null, stockVersion: 1, salesOperationalEligible: false };
    setup(angela, { ...angela, status: 'PREPARADO' });
    expect(await screen.findByRole('heading', { name: 'Productos' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Pagos' })).toBeEnabled();
    expect(axios.get).toHaveBeenCalledWith('https://ventas.test/order-header/order-1/receipt');
    await changeStatus('PREPARADO');
    await waitFor(() => expect(axios.patch).toHaveBeenCalledWith('https://ventas.test/order-header/order-1', { status: 'PREPARADO' }));
    expect(toast.error).not.toHaveBeenCalled();
  });
  it('loads Elisa legacy Shopify CC detail and keeps printing readable without a preparation action', async () => {
    setup({ ...base, status: 'PENDIENTE', commercialStage: null, externalSource: 'shopify', shopifyCommercialGate: true,
      commercialCommittedAt: null, stockVersion: 0, subEstadoCc: 'por_confirmar', canalOrigen: 'shopify_cod', salesOperationalEligible: false }, {});
    expect(await screen.findByRole('heading', { name: 'Productos' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Pagos' })).toBeEnabled();
    expect(axios.get).toHaveBeenCalledWith('https://ventas.test/order-header/order-1/receipt');
    expect(screen.queryByRole('option', { name: 'PREPARADO' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'ANULADO' })).toBeInTheDocument();
    expect(screen.getByTitle('Imprimir')).toBeEnabled();
    expect(screen.getByTitle('Descargar PDF')).toBeEnabled();
    await act(async () => { fireEvent.click(screen.getByTitle('Imprimir')); });
    expect(require('@/utils/printOrderLabel').printOrderLabel).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByTitle('Descargar PDF')); });
    expect(require('@/utils/downloadNotaVentaPdf').downloadNotaVentaPdf).toHaveBeenCalledTimes(1);
    expect(axios.patch).not.toHaveBeenCalled();
  });
  it('blocks dispatch with a pending reserve without sending a patch', async () => {
    setup({ ...tracked, unitAssignmentStatus: 'PENDING' }, {});
    await changeStatus('EN_ENVIO');
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('pendiente')));
    expect(axios.patch).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });
  it('does not announce delivery until the backend acknowledges the unit stock', async () => {
    setup({ ...tracked, status: 'EN_ENVIO' }, { ...tracked, status: 'EN_ENVIO', unitAssignmentStatus: 'PENDING', stockVersion: 2 });
    await changeStatus('ENTREGADO');
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('pendiente de confirmación')));
    expect(toast.success).not.toHaveBeenCalled();
    expect(axios.patch).toHaveBeenCalledWith('https://ventas.test/order-header/manual/order-1/status', { status: 'ENTREGADO' });
  });
  it('hides private receipt codes immediately when the active company changes', async () => {
    const view = setup(tracked, { ...tracked, status: 'EN_ENVIO' });
    expect(await screen.findByText('IMEI / series: 001234567890123')).toBeInTheDocument();
    axios.get.mockImplementation(() => new Promise(() => {}));
    jest.mocked(useAuth).mockReturnValue({ auth: { accessToken: 'new-token', company: { id: 'company-b', stores: [] }, user: { id: 'user-a' } }, hasPermission: () => false } as any);
    view.rerender(<CustomerServiceModal open orderId="order-1" onClose={jest.fn()} hideCallManagement shippingGuide={null} />);
    expect(screen.queryByText('IMEI / series: 001234567890123')).not.toBeInTheDocument();
  });

  it('invalidates PDF and label work when its company changes during generation', async () => {
    const pdf=require('@/utils/downloadNotaVentaPdf').downloadNotaVentaPdf;
    const label=require('@/utils/printOrderLabel').printOrderLabel;
    let finishPdf!:()=>void,finishLabel!:()=>void;
    pdf.mockImplementation(()=>new Promise<void>(resolve=>{finishPdf=resolve}));
    label.mockImplementation(()=>new Promise<void>(resolve=>{finishLabel=resolve}));
    const view=setup(tracked,tracked);
    await screen.findByText('IMEI / series: 001234567890123');
    fireEvent.click(screen.getByTitle('Descargar PDF'));
    fireEvent.click(screen.getByTitle('Imprimir'));
    await waitFor(()=>{expect(pdf).toHaveBeenCalled();expect(label).toHaveBeenCalled();});
    const options=[pdf.mock.calls[0][3],label.mock.calls[0][3]];
    expect(options.every(option=>option.isCurrent())).toBe(true);
    axios.get.mockImplementation(()=>new Promise(()=>{}));
    jest.mocked(useAuth).mockReturnValue({auth:{accessToken:'new-token',company:{id:'company-b',stores:[]},user:{id:'user-a'}},hasPermission:()=>false} as any);
    view.rerender(<CustomerServiceModal open orderId="order-1" onClose={jest.fn()} hideCallManagement shippingGuide={null}/>);
    expect(options.every(option=>option.signal.aborted&&!option.isCurrent())).toBe(true);
    await act(async()=>{finishPdf();finishLabel();});
  });

  it.each(['company', 'order', 'close'])('discards print preparation confirmation after %s changes', async (change) => {
    const pending = { ...base, status: 'PENDIENTE' };
    const view = setup(pending, pending);
    await screen.findByTitle('Imprimir');
    await act(async () => { fireEvent.click(screen.getByTitle('Imprimir')); });
    expect(await screen.findByText('¿Se imprimió correctamente el recibo?')).toBeInTheDocument();
    if (change === 'company') jest.mocked(useAuth).mockReturnValue({ auth: { accessToken: 'new-token', company: { id: 'company-b', stores: [] }, user: { id: 'user-a' } }, hasPermission: () => false } as any);
    axios.get.mockImplementation(() => new Promise(() => {}));
    view.rerender(<CustomerServiceModal open={change !== 'close'} orderId={change === 'order' ? 'order-2' : 'order-1'} onClose={jest.fn()} hideCallManagement shippingGuide={null} />);
    expect(screen.queryByText('¿Se imprimió correctamente el recibo?')).not.toBeInTheDocument();
    expect(axios.patch).not.toHaveBeenCalled();
  });

  it('prints the courier label with the same receipt and aborts it when the modal closes', async () => {
    const printShipping = require('@/utils/printCustomerShippingLabel').printCustomerShippingLabel;
    let finish!: () => void;
    printShipping.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
    const view = setup({ ...tracked, storeId: 'store-k' }, tracked);
    await screen.findByText('IMEI / series: 001234567890123');
    const shippingGuide = { id: 'guide-1', guideNumber: 'GS-1', courierName: 'Local', status: 'CREADA', chargeType: 'CONTRA_ENTREGA', amountToCollect: 100, created_at: '2026-10-17T15:00:00.000Z' } as any;
    view.rerender(<CustomerServiceModal open orderId="order-1" onClose={jest.fn()} hideCallManagement shippingGuide={shippingGuide} initialTab="seguimiento" />);
    fireEvent.click(await screen.findByTitle('Imprimir Comprobante de Envío'));
    // FEAT-40 F0: el rótulo recibe la tienda del pedido para la marca del remitente.
    expect(printShipping).toHaveBeenCalledWith(expect.objectContaining({ orderId: 'order-1', storeId: 'store-k' }), shippingGuide, expect.objectContaining({ id: 'company-a' }), expect.any(Object));
    const operation = printShipping.mock.calls[0][3];
    view.rerender(<CustomerServiceModal open={false} orderId="order-1" onClose={jest.fn()} hideCallManagement shippingGuide={shippingGuide} />);
    expect(operation.signal.aborted).toBe(true);
    await act(async () => finish());
  });

});

describe('FEAT-40 F5 · modal nuevo', () => {
  const QUESTION = '¿Se imprimió correctamente el recibo?';
  const pending = { ...base, status: 'PENDIENTE' };
  const props = { open: true, orderId: 'order-1', onClose: jest.fn(), hideCallManagement: true, shippingGuide: null };
  const authOf = (companyId: string) =>
    ({ auth: { accessToken: 'token', company: { id: companyId, stores: [] }, user: { id: 'user-a' } }, hasPermission: () => false }) as any;
  const printOrderLabel = () => require('@/utils/printOrderLabel').printOrderLabel;
  const printShipping = () => require('@/utils/printCustomerShippingLabel').printCustomerShippingLabel;

  const trackShalomGuide = () => require('@/services/shalomService').trackShalomGuide;
  const guide = { id: 'guide-1', guideNumber: 'GS-1', courierName: 'Olva Courier', status: 'CREADA', chargeType: 'CONTRA_ENTREGA',
    amountToCollect: 100, created_at: '2026-10-17T15:00:00.000Z' } as any;
  const RELOADED = 'El pedido se actualizó. Vuelve a abrir la vista previa para imprimir.';

  beforeEach(() => {
    mockCloseLabels.mockReset();
    trackShalomGuide().mockReset();
    printOrderLabel().mockReset().mockResolvedValue(undefined);
    printShipping().mockReset().mockResolvedValue(undefined);
    jest.mocked(useAuth).mockReturnValue(authOf('company-a'));
    process.env.NEXT_PUBLIC_API_VENTAS = 'https://ventas.test';
    mockLabelsEnabled = true;
  });

  async function openOrder(header: Record<string, unknown> = pending, afterSetup?: () => void) {
    const view = setup(header, { ...header, status: 'PREPARADO' });
    afterSetup?.();
    await screen.findByTitle('Imprimir');
    return view;
  }
  const clickPrint = () => fireEvent.click(screen.getByTitle('Imprimir'));
  /** Abre el modal de etiquetas en la pestaña pedida; devuelve las props con las que quedó el modal del pedido. */
  async function openLabelsOn(tab: 'picking' | 'despacho', header: Record<string, unknown> = pending, afterSetup?: () => void) {
    const view = await openOrder(header, afterSetup);
    if (tab === 'picking') {
      clickPrint();
      return { view, hostProps: props };
    }
    const hostProps = { ...props, shippingGuide: guide, initialTab: 'seguimiento' as const };
    view.rerender(<CustomerServiceModal {...hostProps} />);
    fireEvent.click(await screen.findByTitle('Imprimir Comprobante de Envío'));
    return { view, hostProps };
  }
  /**
   * Pedido con guía de Shalom: al abrirse, el modal sincroniza el seguimiento en silencio (`trackShalomGuide`, que acá
   * queda esperando) y al terminar recarga el pedido. `routeGuide` va después de `setup` (que reemplaza los GET).
   */
  function holdShalomSync() {
    const shalom = { ...pending, guideNumber: 'SH-1', courier: 'Shalom' };
    let finish!: () => void;
    trackShalomGuide().mockImplementation(() => new Promise((resolve) => { finish = () => resolve({}); }));
    const routeGuide = () => {
      const impl = axios.get.getMockImplementation();
      axios.get.mockImplementation((url: string) =>
        url.includes('/shipping-guides/order/') ? Promise.resolve({ data: { id: 'guide-1' } }) : impl(url));
    };
    return { shalom, routeGuide, finishSync: async () => {
      const receiptReads = () => axios.get.mock.calls.filter(([url]: [string]) => url.endsWith('/receipt')).length;
      const before = receiptReads();
      await act(async () => finish());
      await waitFor(() => expect(receiptReads()).toBe(before + 1));
    } };
  }

  it('«Imprimir» abre Picking sin preguntar ni PATCH; afterPrint cierra el modal de etiquetas y abre la pregunta de hoy', async () => {
    mockLabelsDialog = <div data-testid="labels-dialog" />;
    await openOrder();
    clickPrint();
    expect(screen.getByTestId('labels-dialog')).toBeInTheDocument();
    expect(mockOpenLabels).toHaveBeenCalledTimes(1);
    const req = lastLabelsRequest();
    expect(req).toMatchObject({ initialTab: 'picking', orders: [{ id: 'order-1', orderNumber: 'ORD-0001' }] });
    expect([req.beforePrint, req.afterPrintConfirm]).toEqual([undefined, undefined]);
    expect(req.isCurrent!()).toBe(true);
    // Abrir no pregunta, no cambia nada y no usa la ruta vieja.
    expect(printOrderLabel()).not.toHaveBeenCalled();
    expect(screen.queryByText(QUESTION)).not.toBeInTheDocument();
    expect(axios.patch).not.toHaveBeenCalled();
    // Como el hook real: `close` quita el modal de etiquetas y llama al `onClose` del pedido (libera la operación).
    mockCloseLabels.mockClear().mockImplementation(() => {
      mockLabelsDialog = null;
      req.onClose?.();
    });
    await act(async () => { await req.afterPrint!(['order-1']); });
    expect(mockCloseLabels).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(QUESTION)).toBeInTheDocument();
    expect(screen.queryByTestId('labels-dialog')).not.toBeInTheDocument();
    expect(axios.patch).not.toHaveBeenCalled();
  });

  it.each([
    ['ruta vieja', false],
    ['modal nuevo', true],
  ])('confirmar la pregunta hace el mismo PATCH a PREPARADO (%s)', async (_name, enabled) => {
    mockLabelsEnabled = enabled;
    // Como el hook real: `close` llama al `onClose` del pedido abierto.
    mockCloseLabels.mockImplementation(() => mockOpenLabels.mock.calls.at(-1)?.[0].onClose?.());
    await openOrder();
    await act(async () => { clickPrint(); });
    if (enabled) await act(async () => { await lastLabelsRequest().afterPrint!(['order-1']); });
    expect(await screen.findByText(QUESTION)).toBeInTheDocument();
    const receiptReads = () => axios.get.mock.calls.filter(([url]: [string]) => url.endsWith('/receipt')).length;
    const before = receiptReads();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sí, confirmar' })); });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Pedido actualizado a PREPARADO'));
    expect(axios.patch).toHaveBeenCalledTimes(1);
    expect(axios.patch).toHaveBeenCalledWith('https://ventas.test/order-header/order-1', { status: 'PREPARADO' });
    expect(printOrderLabel()).toHaveBeenCalledTimes(enabled ? 0 : 1);
    // La recarga después de confirmar no avisa «El pedido se actualizó…»: el modal de etiquetas ya estaba cerrado.
    await waitFor(() => expect(receiptReads()).toBe(before + 1));
    expect(toast.info).not.toHaveBeenCalled();
  });

  it.each([
    ['pedido ya DESPACHADO', { ...base, status: 'DESPACHADO' }],
    ['Shopify sin confirmar (sin acción de preparación)', { ...base, status: 'PENDIENTE', commercialStage: null, externalSource: 'shopify',
      shopifyCommercialGate: true, commercialCommittedAt: null, stockVersion: 0, subEstadoCc: 'por_confirmar', canalOrigen: 'shopify_cod', salesOperationalEligible: false }],
  ])('%s: afterPrint cierra el modal de etiquetas y no pregunta', async (_name, header) => {
    await openOrder(header);
    clickPrint();
    const req = lastLabelsRequest();
    mockCloseLabels.mockClear();
    await act(async () => { await req.afterPrint!(['order-1']); });
    expect(mockCloseLabels).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(QUESTION)).not.toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(axios.patch).not.toHaveBeenCalled();
  });

  it('afterPrint tardío (el pedido ya se recargó) no pregunta', async () => {
    const view = await openOrder();
    clickPrint();
    const req = lastLabelsRequest();
    view.rerender(<CustomerServiceModal {...props} initialTab="seguimiento" />);
    await waitFor(() => expect(req.isCurrent!()).toBe(false));
    // Recargado con el mismo estado: sin la guarda de `isCurrent`, la pregunta se abriría.
    expect(await screen.findByRole('heading', { name: /ORD-0001/ })).toBeInTheDocument();
    await act(async () => { await req.afterPrint!(['order-1']); });
    expect(screen.queryByText(QUESTION)).not.toBeInTheDocument();
    expect(axios.patch).not.toHaveBeenCalled();
  });

  it('la guarda de reserva diferida sigue frenando antes de abrir el modal', async () => {
    await openOrder({ ...base, status: 'PENDIENTE', commercialStage: 'SALE', commercialStockState: 'DEFERRED' });
    clickPrint();
    expect(toast.error).toHaveBeenCalledWith('Al marcar Preparado, se registrará la reserva de stock automáticamente.');
    expect(mockOpenLabels).not.toHaveBeenCalled();
    expect(printOrderLabel()).not.toHaveBeenCalled();
    expect(axios.patch).not.toHaveBeenCalled();
  });

  it.each(['picking', 'despacho'] as const)('cambio de empresa con el modal de etiquetas abierto (%s): close llamado una vez', async (tab) => {
    const { view, hostProps } = await openLabelsOn(tab);
    const req = lastLabelsRequest();
    expect(req.initialTab).toBe(tab);
    if (tab === 'picking') expect(req.isCurrent!()).toBe(true);
    mockCloseLabels.mockClear();
    axios.get.mockImplementation(() => new Promise(() => {}));
    jest.mocked(useAuth).mockReturnValue(authOf('company-b'));
    view.rerender(<CustomerServiceModal {...hostProps} />);
    expect(mockCloseLabels).toHaveBeenCalledTimes(1);
    if (tab === 'picking') expect(req.isCurrent!()).toBe(false);
    expect(toast.info).not.toHaveBeenCalled();
  });

  it.each([
    ['cerrar el modal del pedido', 'picking', { open: false }],
    ['cerrar el modal del pedido', 'despacho', { open: false }],
    ['cambiar de pedido', 'picking', { orderId: 'order-2' }],
    ['cambiar de pedido', 'despacho', { orderId: 'order-2' }],
  ] as const)('%s con %s abierto → close llamado una vez; un re-render sin cambios no lo cierra', async (_name, tab, change) => {
    const { view, hostProps } = await openLabelsOn(tab);
    const req = lastLabelsRequest();
    mockCloseLabels.mockClear();
    view.rerender(<CustomerServiceModal {...hostProps} />);
    expect(mockCloseLabels).not.toHaveBeenCalled();
    axios.get.mockImplementation(() => new Promise(() => {}));
    view.rerender(<CustomerServiceModal {...hostProps} {...change} />);
    expect(mockCloseLabels).toHaveBeenCalledTimes(1);
    if (tab === 'picking') expect(req.isCurrent!()).toBe(false);
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('recarga del pedido (sincronización silenciosa de Shalom) con Picking abierto: lo vuelve a abrir en Picking con un pedido nuevo, sin aviso', async () => {
    const { shalom, routeGuide, finishSync } = holdShalomSync();
    await openLabelsOn('picking', shalom, routeGuide);
    mockLabelsTab = 'picking';
    expect(trackShalomGuide()).toHaveBeenCalledTimes(1);
    const req = lastLabelsRequest();
    mockCloseLabels.mockClear().mockImplementation(() => req.onClose?.());
    await finishSync();
    await waitFor(() => expect(mockOpenLabels).toHaveBeenCalledTimes(2));
    const fresh = lastLabelsRequest();
    // Armado como lo arma «Imprimir», con la operación de la recarga nueva.
    expect(fresh).not.toBe(req);
    expect(fresh).toMatchObject({ initialTab: 'picking', orders: [{ id: 'order-1', orderNumber: 'ORD-0001' }] });
    expect([fresh.beforePrint, fresh.afterPrintConfirm]).toEqual([undefined, undefined]);
    expect(req.isCurrent!()).toBe(false);
    expect(fresh.isCurrent!()).toBe(true);
    expect(mockCloseLabels).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
    expect(axios.patch).not.toHaveBeenCalled();
    // Sus ganchos son los de hoy: afterPrint cierra el modal de etiquetas y abre la pregunta.
    mockCloseLabels.mockImplementation(() => fresh.onClose?.());
    await act(async () => { await fresh.afterPrint!(['order-1']); });
    expect(mockCloseLabels).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(QUESTION)).toBeInTheDocument();
    expect(axios.patch).not.toHaveBeenCalled();
  });

  it('recarga del pedido con el modal de «Imprimir» ya en la pestaña Despacho: lo vuelve a abrir en Despacho con un isCurrent nuevo, sin aviso', async () => {
    const { shalom, routeGuide, finishSync } = holdShalomSync();
    await openLabelsOn('picking', shalom, routeGuide);
    mockLabelsTab = 'despacho';
    const req = lastLabelsRequest();
    mockCloseLabels.mockClear();
    await finishSync();
    await waitFor(() => expect(mockOpenLabels).toHaveBeenCalledTimes(2));
    const fresh = lastLabelsRequest();
    // El mismo armado que «Imprimir» (con sus ganchos de picking), en la pestaña en la que estaba el usuario.
    expect(fresh).toMatchObject({ initialTab: 'despacho', orders: [{ id: 'order-1', orderNumber: 'ORD-0001' }] });
    expect(fresh.afterPrint).toEqual(expect.any(Function));
    expect(req.isCurrent!()).toBe(false);
    expect(fresh.isCurrent!()).toBe(true);
    expect(mockCloseLabels).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
    expect(axios.patch).not.toHaveBeenCalled();
  });

  it('recarga del pedido con Picking abierto y la bandera ya apagada: no se puede armar uno nuevo → se cierra con el aviso de hoy', async () => {
    const { shalom, routeGuide, finishSync } = holdShalomSync();
    await openLabelsOn('picking', shalom, routeGuide);
    mockLabelsTab = 'picking';
    const req = lastLabelsRequest();
    mockCloseLabels.mockClear().mockImplementation(() => req.onClose?.());
    mockLabelsEnabled = false;
    await finishSync();
    await waitFor(() => expect(mockCloseLabels).toHaveBeenCalledTimes(1));
    expect(toast.info).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith(RELOADED);
    expect(mockOpenLabels).toHaveBeenCalledTimes(1);
  });

  it('si el modal de etiquetas se cierra con «Los pedidos cambiaron…» mientras el pedido recarga, al terminar no se reabre ni avisa (sin bucle)', async () => {
    const { shalom, routeGuide } = holdShalomSync();
    let finish!: () => void;
    trackShalomGuide().mockImplementation(() => new Promise((resolve) => { finish = () => resolve({}); }));
    await openLabelsOn('picking', shalom, routeGuide);
    mockLabelsTab = 'picking';
    const req = lastLabelsRequest();
    mockCloseLabels.mockClear();
    // La recarga queda esperando el pedido hasta `release`.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const impl = axios.get.getMockImplementation();
    axios.get.mockImplementation((url: string) => (url.includes('/order-header/') ? gate.then(() => impl(url)) : impl(url)));
    await act(async () => finish());
    await waitFor(() => expect(req.isCurrent!()).toBe(false));
    // Un clic en «Imprimir» en esa ventana: el modal avisa y se cierra por su camino normal (el hook llama a onClose).
    act(() => req.onClose!());
    await act(async () => release());
    await screen.findByTitle('Imprimir');
    expect(mockOpenLabels).toHaveBeenCalledTimes(1);
    expect(mockCloseLabels).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('recarga del pedido con Picking abierto que falla (el pedido no cargó) → se cierra con el aviso de hoy', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const { shalom, routeGuide } = holdShalomSync();
    let finish!: () => void;
    trackShalomGuide().mockImplementation(() => new Promise((resolve) => { finish = () => resolve({}); }));
    await openLabelsOn('picking', shalom, routeGuide);
    mockLabelsTab = 'picking';
    const req = lastLabelsRequest();
    mockCloseLabels.mockClear().mockImplementation(() => req.onClose?.());
    const impl = axios.get.getMockImplementation();
    axios.get.mockImplementation((url: string) =>
      url.includes('/order-header/') && !url.endsWith('/receipt') ? Promise.reject(new Error('Network Error')) : impl(url));
    await act(async () => finish());
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Error al cargar el pedido'));
    await waitFor(() => expect(mockCloseLabels).toHaveBeenCalledTimes(1));
    expect(toast.info).toHaveBeenCalledWith(RELOADED);
    expect(mockOpenLabels).toHaveBeenCalledTimes(1);
  });

  it('recarga del pedido (sincronización silenciosa de Shalom) con el rótulo abierto: no lo cierra', async () => {
    const { shalom, routeGuide, finishSync } = holdShalomSync();
    await openLabelsOn('despacho', shalom, routeGuide);
    expect(trackShalomGuide()).toHaveBeenCalledTimes(1);
    expect(lastLabelsRequest().initialTab).toBe('despacho');
    mockCloseLabels.mockClear();
    await finishSync();
    expect(mockCloseLabels).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('recarga del pedido con el rótulo abierto y el usuario en Picking: tampoco lo cierra ni lo reabre (no tiene ganchos)', async () => {
    const { shalom, routeGuide, finishSync } = holdShalomSync();
    await openLabelsOn('despacho', shalom, routeGuide);
    mockLabelsTab = 'picking';
    mockCloseLabels.mockClear();
    await finishSync();
    await screen.findByTitle('Imprimir Comprobante de Envío');
    expect(mockOpenLabels).toHaveBeenCalledTimes(1);
    expect(mockCloseLabels).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('onClose libera la operación (release): cerrar después el modal del pedido ya no la cancela', async () => {
    // `release` saca la operación del alcance del modal: el cierre cancela solo las que siguen en él.
    const created: AbortController[] = [];
    const RealAbortController = globalThis.AbortController;
    globalThis.AbortController = class extends RealAbortController {
      constructor() {
        super();
        created.push(this);
      }
    };
    try {
      const view = await openOrder();
      const before = created.length;
      clickPrint();
      const released = lastLabelsRequest();
      clickPrint();
      const kept = lastLabelsRequest();
      expect(created).toHaveLength(before + 2);
      const [releasedOperation, keptOperation] = created.slice(before);
      act(() => released.onClose!());
      view.rerender(<CustomerServiceModal {...props} open={false} />);
      expect(keptOperation.signal.aborted).toBe(true);
      expect(releasedOperation.signal.aborted).toBe(false);
      // Igual ninguna imprime: el modal del pedido ya no es el de la apertura.
      expect(released.isCurrent!()).toBe(false);
      expect(kept.isCurrent!()).toBe(false);
    } finally {
      globalThis.AbortController = RealAbortController;
    }
  });

  it('«Imprimir Comprobante de Envío» abre Despacho sin ganchos, con el courier de la guía como pista', async () => {
    await openLabelsOn('despacho');
    expect(mockOpenLabels).toHaveBeenCalledTimes(1);
    const req = lastLabelsRequest();
    expect(req).toMatchObject({ initialTab: 'despacho', orders: [{ id: 'order-1', orderNumber: 'ORD-0001', courier: 'Olva Courier' }] });
    expect([req.isCurrent, req.beforePrint, req.afterPrint, req.afterPrintConfirm]).toEqual([undefined, undefined, undefined, undefined]);
    expect(printShipping()).not.toHaveBeenCalled();
    expect(axios.patch).not.toHaveBeenCalled();
  });

  it('el modal de etiquetas sigue montado (mismo nodo) mientras el pedido recarga, falla o se cierra', async () => {
    mockLabelsDialog = <div data-testid="labels-dialog" />;
    const view = await openOrder();
    const node = screen.getByTestId('labels-dialog');
    const rejects: ((reason: unknown) => void)[] = [];
    axios.get.mockImplementation(() => new Promise((_, reject) => { rejects.push(reject); }));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    view.rerender(<CustomerServiceModal {...props} initialTab="seguimiento" />);
    expect(screen.getByText('Cargando...')).toBeInTheDocument();
    expect(screen.getByTestId('labels-dialog')).toBe(node);
    await act(async () => { rejects.forEach((reject) => reject(new Error('Network Error'))); });
    expect(toast.error).toHaveBeenCalledWith('Error al cargar el pedido');
    expect(screen.queryByText('Cargando...')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Imprimir')).not.toBeInTheDocument();
    expect(screen.getByTestId('labels-dialog')).toBe(node);
    view.rerender(<CustomerServiceModal {...props} initialTab="seguimiento" open={false} />);
    expect(screen.getByTestId('labels-dialog')).toBe(node);
  });
});
