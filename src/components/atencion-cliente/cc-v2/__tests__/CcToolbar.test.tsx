/**
 * Tests: CcToolbar — buscador y botón "Exportar Excel"
 *
 * 1. Exportar muestra la cantidad seleccionada y se deshabilita sin selección.
 * 2. Exportar no se renderiza si la pestaña no lo habilita (sin onExportar).
 * 3. El buscador propaga lo escrito y el botón X lo limpia.
 * 4. Sin onSearchChange no hay buscador (pestañas Lima/Carrito).
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CcToolbar } from '../CcToolbar';

const base = {
  agenteId: '',
  canalOrigen: '',
  agentes: [],
  onAgenteChange: jest.fn(),
  onCanalChange: jest.fn(),
  onWhatsAppMasivo: jest.fn(),
  onCopiar: jest.fn(),
  canales: [],
};

describe('CcToolbar — exportar', () => {
  it('deshabilita el botón sin selección', () => {
    render(<CcToolbar {...base} selectedCount={0} onExportar={jest.fn()} />);
    expect(screen.getByRole('button', { name: /exportar excel/i })).toBeDisabled();
  });

  it('indica cuántos pedidos se exportarán y dispara onExportar', async () => {
    const onExportar = jest.fn();
    render(<CcToolbar {...base} selectedCount={3} onExportar={onExportar} />);
    const btn = screen.getByRole('button', { name: 'Exportar Excel (3)' });
    expect(btn).toBeEnabled();
    await userEvent.click(btn);
    expect(onExportar).toHaveBeenCalledTimes(1);
  });

  it('se deshabilita mientras exporta', () => {
    render(<CcToolbar {...base} selectedCount={3} onExportar={jest.fn()} exporting />);
    expect(screen.getByRole('button', { name: /exportando/i })).toBeDisabled();
  });

  it('no aparece si la pestaña no permite exportar', () => {
    render(<CcToolbar {...base} selectedCount={3} />);
    expect(screen.queryByRole('button', { name: /exportar excel/i })).not.toBeInTheDocument();
  });
});

describe('CcToolbar — buscador', () => {
  it('propaga lo escrito', async () => {
    const onSearchChange = jest.fn();
    render(<CcToolbar {...base} selectedCount={0} search="" onSearchChange={onSearchChange} />);
    await userEvent.type(screen.getByRole('searchbox', { name: /buscar pedidos/i }), 'a');
    expect(onSearchChange).toHaveBeenCalledWith('a');
  });

  it('el botón X limpia la búsqueda y solo aparece con texto', async () => {
    const onSearchChange = jest.fn();
    const { rerender } = render(
      <CcToolbar {...base} selectedCount={0} search="" onSearchChange={onSearchChange} />,
    );
    expect(screen.queryByRole('button', { name: /limpiar búsqueda/i })).not.toBeInTheDocument();

    rerender(<CcToolbar {...base} selectedCount={0} search="juan" onSearchChange={onSearchChange} />);
    await userEvent.click(screen.getByRole('button', { name: /limpiar búsqueda/i }));
    expect(onSearchChange).toHaveBeenCalledWith('');
  });

  it('no se muestra sin onSearchChange', () => {
    render(<CcToolbar {...base} selectedCount={0} />);
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });
});

describe('CcToolbar — asignación de asesoras', () => {
  const asesoras = [
    { id: 'ana', nombre: 'Ana', tope: 10, pendientes: 2 },
    { id: 'beto', nombre: 'Beto', tope: 10, pendientes: 0 },
  ];

  it('la asesora con reparto encendido ve el aviso en lugar del filtro de agentes', () => {
    render(<CcToolbar {...base} selectedCount={0} soloPropios />);
    expect(screen.getByTestId('cc-solo-propios')).toHaveTextContent('Ves solo los pedidos asignados a ti');
    expect(screen.queryByRole('option', { name: 'Todos los agentes' })).not.toBeInTheDocument();
  });

  it('sin rol de gestor no aparece la asignación masiva', () => {
    render(<CcToolbar {...base} selectedCount={2} />);
    expect(screen.queryByTestId('cc-asignar-destino')).not.toBeInTheDocument();
  });

  it('el gestor asigna la selección a una asesora o la devuelve a la bolsa', async () => {
    const onAsignar = jest.fn();
    render(<CcToolbar {...base} selectedCount={2} asignacion={{ asesoras, onAsignar }} />);
    const boton = screen.getByRole('button', { name: 'Asignar (2)' });
    expect(boton).toBeDisabled();
    expect(screen.getByRole('option', { name: 'Ana (2/10 por confirmar)' })).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByTestId('cc-asignar-destino'), 'beto');
    await userEvent.click(boton);
    expect(onAsignar).toHaveBeenLastCalledWith('beto');

    await userEvent.selectOptions(screen.getByTestId('cc-asignar-destino'), 'Sin asesora (bolsa común)');
    await userEvent.click(screen.getByRole('button', { name: 'Asignar (2)' }));
    expect(onAsignar).toHaveBeenLastCalledWith(null);
  });

  it('sin selección no deja asignar', () => {
    render(<CcToolbar {...base} selectedCount={0} asignacion={{ asesoras, onAsignar: jest.fn() }} />);
    expect(screen.getByTestId('cc-asignar-destino')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Asignar' })).toBeDisabled();
  });
});
