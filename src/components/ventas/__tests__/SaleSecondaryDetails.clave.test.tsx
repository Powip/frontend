import { render, screen } from '@testing-library/react';
import { Table, TableBody } from '@/components/ui/table';
import { SaleSecondaryDetails } from '../SaleSecondaryDetails';

let mockOwner = false;
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    auth: { user: { id: 'u-1' }, company: { userId: mockOwner ? 'u-1' : 'u-dueno' } },
  }),
}));
jest.mock('@/lib/axiosAuth', () => ({ __esModule: true, default: { post: jest.fn() } }));

const sale = (extra: object = {}) => ({
  id: 'o-1',
  orderNumber: 'ORD-1',
  district: 'Lima',
  zone: 'Z1',
  pendingPayment: 0,
  ...extra,
});

function renderDetails(s: object) {
  return render(
    <Table>
      <TableBody>
        <SaleSecondaryDetails
          sale={s as never}
          colSpan={5}
          showTracking
          trackingEdits={{}}
          savingOrderId={null}
          updateTrackingField={jest.fn()}
          handleSaveTracking={jest.fn()}
        />
      </TableBody>
    </Table>,
  );
}

describe('SaleSecondaryDetails — clave de envío solo para el dueño', () => {
  it('no dueño con clave oculta por la API: candado y sin campo de clave', () => {
    mockOwner = false;
    renderDetails(sale({ shippingKey: undefined, hasShippingKey: true }));
    expect(screen.getByRole('button', { name: /Clave secreta del pedido ORD-1/ })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/clave/i)).not.toBeInTheDocument();
  });

  it('dueño: ve el campo de clave y no el candado', () => {
    mockOwner = true;
    renderDetails(sale({ shippingKey: 'K-1', hasShippingKey: true }));
    expect(screen.queryByRole('button', { name: /Clave secreta del pedido/ })).not.toBeInTheDocument();
  });
});
