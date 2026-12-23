/**
 * Tests: flujosService (FEAT-41) — «Traer igual».
 *
 * Comportamiento verificado:
 * 1. retryFlujosFailedOrder sin opciones manda el cuerpo vacío `{}`, igual que antes.
 * 2. Con `{ allowPossibleDuplicate: true }` manda ese cuerpo.
 * 3. Con `{ allowPossibleDuplicate: false }` o `{}` vuelve a mandar `{}` (solo se manda si se pidió).
 * 4. Devuelve res.data (también el resultado `held`).
 *
 * axios está mockeado para evitar llamadas reales a la red.
 */

jest.mock('axios', () => ({
  default: { get: jest.fn(), post: jest.fn() },
  get: jest.fn(),
  post: jest.fn(),
}));

import axios from 'axios';
import { retryFlujosFailedOrder } from '@/services/flujosService';

const mockAxiosPost = jest.mocked(axios.post);

const FAKE_TOKEN = 'fake-token';
const ORDER_ID = 'c4b0a3f2-1d2e-4f5a-9b6c-7d8e9f0a1b2c';
const RETRY_URL = `http://localhost:3004/integrations/flujos/failed-orders/${ORDER_ID}/retry`;
const AUTH = { headers: { Authorization: `Bearer ${FAKE_TOKEN}` } };

beforeEach(() => {
  jest.clearAllMocks();
  mockAxiosPost.mockResolvedValue({ data: { outcome: 'created' } });
});

describe('retryFlujosFailedOrder', () => {
  it('sin opciones manda el cuerpo vacío {}', async () => {
    await retryFlujosFailedOrder(FAKE_TOKEN, ORDER_ID);

    expect(mockAxiosPost).toHaveBeenCalledTimes(1);
    expect(mockAxiosPost).toHaveBeenCalledWith(RETRY_URL, {}, AUTH);
  });

  it('con allowPossibleDuplicate: true manda { allowPossibleDuplicate: true }', async () => {
    await retryFlujosFailedOrder(FAKE_TOKEN, ORDER_ID, { allowPossibleDuplicate: true });

    expect(mockAxiosPost).toHaveBeenCalledWith(RETRY_URL, { allowPossibleDuplicate: true }, AUTH);
  });

  it.each([[{ allowPossibleDuplicate: false }], [{}]])(
    'con %j manda {} (la clave solo va si se pidió)',
    async (options) => {
      await retryFlujosFailedOrder(FAKE_TOKEN, ORDER_ID, options);

      expect(mockAxiosPost).toHaveBeenCalledWith(RETRY_URL, {}, AUTH);
    },
  );

  it('devuelve el resultado del servidor, también el «held»', async () => {
    const held = {
      outcome: 'held',
      message: 'Parece el mismo pedido que ORD-123 (Shopify): mismo celular y producto en las últimas 24 h.',
      possibleDuplicateOf: 'ORD-123',
    };
    mockAxiosPost.mockResolvedValue({ data: held });

    await expect(retryFlujosFailedOrder(FAKE_TOKEN, ORDER_ID)).resolves.toEqual(held);
  });
});
