/**
 * Tests: CcFlujosAviso (components/atencion-cliente/cc-v2/CcFlujosAviso.tsx) — FEAT-41, tarea 6.
 *
 * Comportamiento verificado:
 * - `outcome: 'REVIEW'` con `notice`: muestra el texto del aviso tal cual lo manda el backend.
 * - `CONFIRMED`, `ALREADY_HANDLED`, `null`, `undefined` o un aviso vacío: no dibuja nada.
 *
 * Sin mocks: el componente no depende de services, contextos ni HTTP.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import { CcFlujosAviso } from '../CcFlujosAviso';
import type { FlujosConfirmation } from '@/interfaces/IOrder';

const NOTICE = 'Confirmado por Flujos con cambios: total S/ 120,00 (Shopify S/ 110,00).';

const confirmation = (overrides: Partial<FlujosConfirmation> = {}): FlujosConfirmation => ({
  outcome: 'REVIEW',
  notice: NOTICE,
  linkedAt: '2026-12-20T15:00:00.000Z',
  ...overrides,
});

describe('CcFlujosAviso', () => {
  it('con outcome REVIEW muestra el aviso tal cual', () => {
    render(<CcFlujosAviso confirmation={confirmation()} />);

    const aviso = screen.getByTestId('cc-flujos-aviso');
    expect(aviso).toHaveTextContent(NOTICE);
  });

  it('muestra el texto del backend sin cambiarlo (sin los cambios)', () => {
    render(
      <CcFlujosAviso
        confirmation={confirmation({ notice: 'Confirmado por Flujos. Revisa y confirma el pedido.' })}
      />,
    );

    expect(screen.getByTestId('cc-flujos-aviso')).toHaveTextContent(
      'Confirmado por Flujos. Revisa y confirma el pedido.',
    );
  });

  it.each(['CONFIRMED', 'ALREADY_HANDLED'] as const)('con outcome %s no muestra nada', (outcome) => {
    render(<CcFlujosAviso confirmation={confirmation({ outcome })} />);

    expect(screen.queryByTestId('cc-flujos-aviso')).toBeNull();
    expect(screen.queryByText(/Confirmado por Flujos/)).toBeNull();
  });

  it('con confirmation null no muestra nada', () => {
    const { container } = render(<CcFlujosAviso confirmation={null} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('sin confirmation no muestra nada', () => {
    const { container } = render(<CcFlujosAviso />);

    expect(container).toBeEmptyDOMElement();
  });

  it.each([null, '', '   '])('con REVIEW y aviso %p no muestra nada', (notice) => {
    const { container } = render(<CcFlujosAviso confirmation={confirmation({ notice })} />);

    expect(container).toBeEmptyDOMElement();
  });
});
