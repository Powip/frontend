import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ShalomManualRegisterForm from '../ShalomManualRegisterForm';

describe('ShalomManualRegisterForm', () => {
  it('abre el formulario con el botón «Ya lo registré en Shalom»', () => {
    render(<ShalomManualRegisterForm idPrefix="t1" onSubmit={jest.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ya lo registré en Shalom' }));
    expect(screen.getByTestId('t1-manual-register')).toBeInTheDocument();
  });

  it('no guarda hasta que la guía y el código son válidos', () => {
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    render(<ShalomManualRegisterForm idPrefix="t2" onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ya lo registré en Shalom' }));
    const save = screen.getByRole('button', { name: 'Guardar guía' });
    expect(save).toBeDisabled();
    fireEvent.change(document.getElementById('t2-guide') as HTMLElement, { target: { value: '95069625' } });
    expect(save).toBeDisabled();
    fireEvent.change(document.getElementById('t2-code') as HTMLElement, { target: { value: 'HM3T' } });
    expect(save).toBeEnabled();
  });

  it('envía la guía y el código escritos a mano', async () => {
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    render(<ShalomManualRegisterForm idPrefix="t3" onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ya lo registré en Shalom' }));
    fireEvent.change(document.getElementById('t3-guide') as HTMLElement, { target: { value: '95069625' } });
    fireEvent.change(document.getElementById('t3-code') as HTMLElement, { target: { value: 'HM3T' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar guía' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('95069625', 'HM3T'));
  });

  // Caso Dealer: Shalom no recibe quién paga. Con «Cliente al recibir» avisa y pide confirmar la página de Shalom.
  const llenar = (id: string) => {
    fireEvent.change(document.getElementById(`${id}-guide`) as HTMLElement, { target: { value: '95069625' } });
    fireEvent.change(document.getElementById(`${id}-code`) as HTMLElement, { target: { value: 'HM3T' } });
  };

  it('con «Negocio» no avisa ni manda la confirmación', async () => {
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    render(<ShalomManualRegisterForm idPrefix="t4" defaultOpen extended={{ oficina: 'Trujillo', fletePaga: 'negocio', onFletePaga: jest.fn() }} onSubmit={onSubmit} />);
    expect(screen.queryByTestId('t4-flete-shalom')).not.toBeInTheDocument();
    llenar('t4');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar guía' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('95069625', 'HM3T', { oficina: 'Trujillo' }));
  });

  it('con «Cliente al recibir» avisa; sin la casilla no confirma, con la casilla sí', async () => {
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    render(<ShalomManualRegisterForm idPrefix="t5" defaultOpen extended={{ oficina: 'Trujillo', fletePaga: 'cliente', onFletePaga: jest.fn() }} onSubmit={onSubmit} />);
    expect(screen.getByTestId('t5-flete-shalom')).toHaveTextContent('Shalom no recibe este dato');
    llenar('t5');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar guía' }));
    await waitFor(() => expect(onSubmit).toHaveBeenLastCalledWith('95069625', 'HM3T', { oficina: 'Trujillo' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ya lo dejé como pago en destino en la página de Shalom' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar guía' }));
    await waitFor(() => expect(onSubmit).toHaveBeenLastCalledWith('95069625', 'HM3T', { oficina: 'Trujillo', fleteConfirmado: true }));
  });
});
