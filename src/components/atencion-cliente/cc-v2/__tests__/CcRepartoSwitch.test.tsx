import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CcRepartoSwitch } from '../CcRepartoSwitch';
import { setRepartoCc, type ContextoAsignacionCc } from '@/services/agentesService';
import { toast } from 'sonner';

jest.mock('@/services/agentesService', () => ({ setRepartoCc: jest.fn() }));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const mockSetReparto = jest.mocked(setRepartoCc);

const ctx = (over: Partial<ContextoAsignacionCc> = {}): ContextoAsignacionCc => ({
  esGestor: true,
  esAsesor: false,
  repartoActivo: false,
  soloPropios: false,
  asesoras: [{ id: 'ana', nombre: 'Ana', pendientes: 0 }],
  asesorasSinActivar: 3,
  ...over,
});

function renderSwitch(asignacion: ContextoAsignacionCc | undefined, onCambio = jest.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <CcRepartoSwitch asignacion={asignacion} onCambio={onCambio} />
    </QueryClientProvider>,
  );
  return { onCambio };
}

describe('CcRepartoSwitch', () => {
  afterEach(() => jest.clearAllMocks());

  it('no aparece para quien no es administrador', () => {
    renderSwitch(ctx({ esGestor: false, esAsesor: true }));
    expect(screen.queryByTestId('cc-reparto')).not.toBeInTheDocument();
    renderSwitch(undefined);
    expect(screen.queryByTestId('cc-reparto')).not.toBeInTheDocument();
  });

  it('encender pide confirmación y avisa cuántas asesoras sin activar dejarán de ver la cola', async () => {
    mockSetReparto.mockResolvedValue({ repartoActivo: true, asesorasActivas: 1, liberados: 0 });
    const { onCambio } = renderSwitch(ctx());
    expect(screen.getByText('Apagado')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('switch', { name: 'Encender reparto automático' }));
    expect(mockSetReparto).not.toHaveBeenCalled();
    expect(screen.getByTestId('cc-reparto-aviso')).toHaveTextContent('3 asesora(s) sin activar dejarán de ver la cola');

    await userEvent.click(screen.getByRole('button', { name: 'Encender reparto' }));
    await waitFor(() => expect(mockSetReparto).toHaveBeenCalledWith(true));
    expect(onCambio).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('Reparto encendido: los pedidos nuevos se reparten entre 1 asesora(s) activa(s)');
  });

  it('cancelar la confirmación no cambia nada', async () => {
    renderSwitch(ctx());
    await userEvent.click(screen.getByRole('switch', { name: 'Encender reparto automático' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(mockSetReparto).not.toHaveBeenCalled();
  });

  it('apagar pide confirmación, avisa que los pedidos vuelven a la bolsa común y dice cuántos volvieron', async () => {
    mockSetReparto.mockResolvedValue({ repartoActivo: false, asesorasActivas: 1, liberados: 12 });
    const { onCambio } = renderSwitch(ctx({ repartoActivo: true }));
    expect(screen.getByText('Encendido · 1 asesora(s) activa(s)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('switch', { name: 'Apagar reparto automático' }));
    expect(mockSetReparto).not.toHaveBeenCalled();
    expect(screen.getByTestId('cc-reparto-aviso-apagar')).toHaveTextContent(
      'Los pedidos en gestión que tienen asesora volverán a la bolsa común (sin asesora).',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Apagar reparto' }));
    await waitFor(() => expect(mockSetReparto).toHaveBeenCalledWith(false));
    expect(onCambio).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith(
      'Reparto apagado: 12 pedido(s) volvieron a la bolsa común y todas ven la cola completa',
    );
  });

  it('apagar sin pedidos en gestión con asesora usa el mensaje corto', async () => {
    mockSetReparto.mockResolvedValue({ repartoActivo: false, asesorasActivas: 1, liberados: 0 });
    renderSwitch(ctx({ repartoActivo: true }));
    await userEvent.click(screen.getByRole('switch', { name: 'Apagar reparto automático' }));
    await userEvent.click(screen.getByRole('button', { name: 'Apagar reparto' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Reparto apagado: todas vuelven a ver la cola completa'));
  });

  it('cancelar el apagado no cambia nada', async () => {
    renderSwitch(ctx({ repartoActivo: true }));
    await userEvent.click(screen.getByRole('switch', { name: 'Apagar reparto automático' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(mockSetReparto).not.toHaveBeenCalled();
  });

  it('si el servidor rechaza, muestra su mensaje', async () => {
    mockSetReparto.mockRejectedValue({ response: { data: { message: 'Solo un administrador puede asignar o cambiar asesoras.' } } });
    renderSwitch(ctx({ repartoActivo: true }));
    await userEvent.click(screen.getByRole('switch', { name: 'Apagar reparto automático' }));
    await userEvent.click(screen.getByRole('button', { name: 'Apagar reparto' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Solo un administrador puede asignar o cambiar asesoras.'));
  });
});
