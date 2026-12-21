/**
 * Tests: FlujosConfigPage (app/configuracion/integraciones/flujos/page.tsx) — FEAT-41, tarea F2.
 *
 * Comportamiento verificado:
 * 1. Sin conexión: muestra la instrucción del token (vence; al renovarlo los pedidos que faltan entran
 *    solos), NINGUNA IP (12-16: Flujos no las pide) y el botón «Guardar y activar».
 * 2. Estado TOKEN_INVALID (12-16): aviso destacado con `lastError` y el campo de token listo para pegar
 *    uno nuevo.
 * 3. Conexión activa: «••••0000» (solo los últimos 4), «Activa», resumen del último ciclo y NUNCA un
 *    texto «sk_live»; el campo de token queda vacío (el valor guardado no vuelve a la pantalla).
 * 4. «Probar conexión»: manda el token escrito (o ninguno, si usa el guardado) y muestra el mensaje
 *    que devuelve el backend (también `origin_not_allowed`).
 * 5. «Guardar y activar»: `saveFlujosConnection(token, { token, storeId, inventoryId })`; sin token
 *    nuevo no manda la clave `token`; limpia el campo; un 400 muestra el mensaje del backend.
 * 6. Pedidos que no entraron: «Reintentar» llama `retryFlujosFailedOrder(token, id)` y vuelve a leer
 *    la lista.
 * 7. Pausar / Activar / Consultar ahora; «Desconectar» pide confirmación en un AlertDialog (nunca
 *    `window.confirm`).
 * 8. Usuario no administrador: ve el estado, pero no el formulario ni los botones.
 * 9. Empresa no habilitada (`enabled: false`): solo el texto de que todavía no está habilitado, sin
 *    formulario, estado ni lista.
 * 10. Pedido retenido por parecerse a otro (`possibleDuplicateOf`): «Traer igual» en vez de «Reintentar»,
 *    con confirmación en la misma fila (estado del componente, nunca `window.confirm`); «Sí, traer»
 *    manda `{ allowPossibleDuplicate: true }`. Resultado `held`: aviso informativo y lista recargada.
 * 11. Retención por Powip (`held: true`, FEAT-41): muestra el texto exacto de la retención y esconde
 *    «Consultar ahora» (Pausar y Desconectar siguen) y «Aún no hay consultas…»; con `held: false` o sin
 *    `held` todo igual que antes.
 * 12. Resumen con el vínculo con Shopify (FEAT-41): `linked` y `waiting` > 0 se suman al final del
 *    resumen («· N vinculados a Shopify», «· N esperando su pedido de Shopify», con singular); en 0 o
 *    ausentes (resúmenes viejos) no se muestran.
 *
 * Mocks aplicados:
 * - @/contexts/AuthContext → useAuth
 * - sonner → toast
 * - @/services/flujosService → todas las llamadas (nunca HTTP real)
 * - @/lib/axiosAuth → tiendas (company) y almacenes por tienda (inventory), igual que YaVendió
 * - AlertDialog (Radix) sin mockear: funciona en jsdom.
 */

import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// ── Mocks ──────────────────────────────────────────────────────────────────────

jest.mock('@/lib/axiosAuth', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('sonner', () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
  },
}));

jest.mock('@/services/flujosService', () => ({
  getFlujosConnection: jest.fn(),
  testFlujosConnection: jest.fn(),
  saveFlujosConnection: jest.fn(),
  pauseFlujos: jest.fn(),
  resumeFlujos: jest.fn(),
  disconnectFlujos: jest.fn(),
  syncFlujosNow: jest.fn(),
  getFlujosFailedOrders: jest.fn(),
  retryFlujosFailedOrder: jest.fn(),
}));

// ── Imports bajo prueba ────────────────────────────────────────────────────────

import axiosAuth from '@/lib/axiosAuth';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import {
  getFlujosConnection,
  testFlujosConnection,
  saveFlujosConnection,
  pauseFlujos,
  resumeFlujos,
  disconnectFlujos,
  syncFlujosNow,
  getFlujosFailedOrders,
  retryFlujosFailedOrder,
} from '@/services/flujosService';
import type { FlujosConnectionView, FlujosFailedOrder } from '@/services/flujosService';
import FlujosConfigPage from '../page';

// ── Casts ──────────────────────────────────────────────────────────────────────

const mockUseAuth = jest.mocked(useAuth);
const mockGetConnection = jest.mocked(getFlujosConnection);
const mockTestConnection = jest.mocked(testFlujosConnection);
const mockSaveConnection = jest.mocked(saveFlujosConnection);
const mockPause = jest.mocked(pauseFlujos);
const mockResume = jest.mocked(resumeFlujos);
const mockDisconnect = jest.mocked(disconnectFlujos);
const mockSyncNow = jest.mocked(syncFlujosNow);
const mockGetFailed = jest.mocked(getFlujosFailedOrders);
const mockRetry = jest.mocked(retryFlujosFailedOrder);
const mockAxiosGet = axiosAuth.get as jest.Mock;

// ── Fixtures ───────────────────────────────────────────────────────────────────

// Único token que usan las pruebas. Nunca uno real.
const TEST_TOKEN = 'sk_live_test_0000';

const MOCK_AUTH = {
  auth: {
    user: { id: 'user-1', email: 'admin@powip.com', role: 'ADMIN', permissions: [] },
    company: { id: 'company-1', name: 'Powip Test', stores: [] },
    accessToken: 'fake-token',
    subscription: null,
    exp: 9999999999,
  },
  loading: false,
};

const MOCK_AUTH_NON_ADMIN = {
  ...MOCK_AUTH,
  auth: { ...MOCK_AUTH.auth, user: { ...MOCK_AUTH.auth.user, role: 'VENDEDOR' } },
};

const MOCK_STORES = [
  { id: 'store-1', name: 'Tienda Principal' },
  { id: 'store-2', name: 'Tienda Secundaria' },
];

const MOCK_INVENTORIES_BY_STORE: Record<string, { id: string; name: string }[]> = {
  'store-1': [{ id: 'inv-1', name: 'Almacén Central' }],
  'store-2': [{ id: 'inv-2', name: 'Almacén Norte' }],
};

const VIEW_EMPTY: FlujosConnectionView = {
  enabled: true,
  connected: false,
  tokenLast4: null,
  storeId: null,
  inventoryId: null,
  isActive: false,
  status: 'NEEDS_SETUP',
  connectedAt: null,
  lastRunAt: null,
  lastRunStatus: null,
  lastRunSummary: null,
  lastError: null,
};

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const VIEW_ACTIVE: FlujosConnectionView = {
  enabled: true,
  connected: true,
  tokenLast4: '0000',
  storeId: 'store-1',
  inventoryId: 'inv-1',
  isActive: true,
  status: 'OK',
  connectedAt: '2026-12-10T15:00:00.000Z',
  lastRunAt: minutesAgo(4),
  lastRunStatus: 'partial',
  lastRunSummary: { found: 6, created: 3, drafts: 1, duplicates: 2, skipped: 0, failed: 0 },
  lastError: null,
};

const TOKEN_EXPIRED_MESSAGE =
  'El token no es válido o ya venció. Crea uno nuevo en Flujos › Integraciones y pégalo aquí.';

const VIEW_TOKEN_INVALID: FlujosConnectionView = {
  ...VIEW_ACTIVE,
  status: 'TOKEN_INVALID',
  lastError: TOKEN_EXPIRED_MESSAGE,
};

const FAILED_ORDER_ID = 'c4b0a3f2-1d2e-4f5a-9b6c-7d8e9f0a1b2c';

const FAILED_ORDER: FlujosFailedOrder = {
  flujosOrderId: FAILED_ORDER_ID,
  customerName: 'Juan Pérez',
  flujosCreatedAt: '2026-12-14T15:00:00.000Z',
  reason: 'Powip rechazó el pedido: falta el teléfono',
  attempts: 2,
  lastSeenAt: '2026-12-15T10:00:00.000Z',
  possibleDuplicateOf: null,
};

const HELD_ORDER_ID = 'd5c1b4a3-2e3f-4a6b-8c7d-8e9f0a1b2c3d';
const HELD_REASON = 'Parece el mismo pedido que ORD-123 (Shopify): mismo celular y producto en las últimas 24 h.';

const HELD_ORDER: FlujosFailedOrder = {
  flujosOrderId: HELD_ORDER_ID,
  customerName: 'María López',
  flujosCreatedAt: '2026-12-15T16:00:00.000Z',
  reason: HELD_REASON,
  attempts: 1,
  lastSeenAt: '2026-12-15T16:10:00.000Z',
  possibleDuplicateOf: 'ORD-123',
};

// ── Setup ──────────────────────────────────────────────────────────────────────

beforeEach(() => {
  jest.clearAllMocks();
  mockUseAuth.mockReturnValue(MOCK_AUTH as unknown as ReturnType<typeof useAuth>);

  mockGetConnection.mockResolvedValue(VIEW_EMPTY);
  mockGetFailed.mockResolvedValue({ items: [] });
  mockTestConnection.mockResolvedValue({ ok: true, code: 'ok', message: 'Conexión correcta.' });
  mockSaveConnection.mockResolvedValue(VIEW_ACTIVE);
  mockPause.mockResolvedValue({ ...VIEW_ACTIVE, isActive: false });
  mockResume.mockResolvedValue(VIEW_ACTIVE);
  mockDisconnect.mockResolvedValue(VIEW_EMPTY);
  mockSyncNow.mockResolvedValue({ started: true });
  mockRetry.mockResolvedValue({ outcome: 'created' });

  mockAxiosGet.mockImplementation((url: string) => {
    const inventoryMatch = /\/inventory\/store\/([^/]+)$/.exec(url);
    if (inventoryMatch) {
      return Promise.resolve({ data: MOCK_INVENTORIES_BY_STORE[inventoryMatch[1]] ?? [] });
    }
    return Promise.resolve({ data: { stores: MOCK_STORES } });
  });
});

// ── Helpers ────────────────────────────────────────────────────────────────────

function renderPage() {
  return render(<FlujosConfigPage />);
}

/** Espera a que las tiendas y almacenes estén en el selector y elige uno. */
async function pickWarehouse(label: string) {
  const user = userEvent.setup();
  const select = await screen.findByLabelText(/tienda y almacén/i);
  await screen.findByRole('option', { name: label });
  await user.selectOptions(select, label);
  return user;
}

// ── Tests ──────────────────────────────────────────────────────────────────────

describe('FlujosConfigPage', () => {
  describe('empresa no habilitada', () => {
    const NOT_ENABLED_TEXT = 'Flujos Inteligentes todavía no está habilitado para tu empresa.';

    it('muestra solo el texto de que no está habilitado, sin formulario ni lista', async () => {
      mockGetConnection.mockResolvedValue({ ...VIEW_EMPTY, enabled: false });
      renderPage();

      expect(await screen.findByText(NOT_ENABLED_TEXT)).toBeInTheDocument();
      expect(screen.queryByLabelText(/^token$/i)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/tienda y almacén/i)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Guardar y activar' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Probar conexión' })).not.toBeInTheDocument();
      expect(screen.queryByText(/Pedidos que no entraron \(\d+\)/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Si un pedido de Flujos se parece/)).not.toBeInTheDocument();
    });

    it('aunque hubiera una conexión guardada, no muestra el estado ni pide la lista de pedidos', async () => {
      mockGetConnection.mockResolvedValue({ ...VIEW_ACTIVE, enabled: false });
      mockGetFailed.mockResolvedValue({ items: [FAILED_ORDER] });
      renderPage();

      expect(await screen.findByText(NOT_ENABLED_TEXT)).toBeInTheDocument();
      expect(screen.queryByText('Activa')).not.toBeInTheDocument();
      expect(screen.queryByText(/••••0000/)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Pausar' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
      expect(mockGetFailed).not.toHaveBeenCalled();
    });

    it('con la empresa habilitada no muestra ese texto', async () => {
      renderPage();

      await screen.findByLabelText(/^token$/i);
      expect(screen.queryByText(NOT_ENABLED_TEXT)).not.toBeInTheDocument();
    });
  });

  describe('sin conexión', () => {
    it('muestra la instrucción del token, ninguna IP y el botón «Guardar y activar»', async () => {
      renderPage();

      expect(await screen.findByText(/Crea tu token en Flujos › Integraciones y pégalo aquí\./)).toBeInTheDocument();
      expect(
        screen.getByText(
          /El token vence en la fecha que elijas: cuando venza, crea uno nuevo y pégalo aquí; los pedidos que falten entran solos\./,
        ),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Guardar y activar' })).toBeInTheDocument();
      expect(document.body.textContent).not.toContain('162.220.232.251');
      expect(document.body.textContent).not.toContain('152.55.176.240');
      expect(document.body.textContent).not.toContain('152.55.177.181');
      // Sin conexión no hay estado ni botones de una conexión existente.
      expect(screen.queryByRole('button', { name: 'Pausar' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Desconectar' })).not.toBeInTheDocument();
    });

    it('avisa que un pedido parecido a uno de otro canal no se crea y queda para que el usuario decida', async () => {
      renderPage();

      expect(
        await screen.findByText(
          'Si un pedido de Flujos se parece a uno que ya entró por otro canal (mismo celular y algún producto en común en las últimas 24 h), no se crea: queda en «Pedidos que no entraron» para que decidas.',
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText(/entrarían dos veces/)).not.toBeInTheDocument();
    });

    it('el token es un campo de contraseña y «Guardar y activar» espera token y almacén', async () => {
      renderPage();

      const tokenInput = await screen.findByLabelText(/^token$/i);
      expect(tokenInput).toHaveAttribute('type', 'password');
      expect(screen.getByRole('button', { name: 'Guardar y activar' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Probar conexión' })).toBeDisabled();

      const user = userEvent.setup();
      await user.type(tokenInput, TEST_TOKEN);
      expect(screen.getByRole('button', { name: 'Guardar y activar' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Probar conexión' })).toBeEnabled();
    });

    it('el token no deja que el navegador ni un gestor de contraseñas lo autocomplete ni lo guarde', async () => {
      renderPage();

      // Mismo dominio que el login de Powip: con autocomplete="off" Chrome y Firefox igual ofrecen la
      // contraseña de Powip (y «Probar conexión» la mandaría a Flujos) o guardan el token como login.
      const tokenInput = await screen.findByLabelText(/^token$/i);
      expect(tokenInput).toHaveAttribute('autocomplete', 'new-password');
      expect(tokenInput).toHaveAttribute('data-1p-ignore');
      expect(tokenInput).toHaveAttribute('data-lpignore', 'true');
      expect(tokenInput).toHaveAttribute('data-form-type', 'other');
    });

    it('arma el selector «Tienda — Almacén» con los almacenes de todas las tiendas', async () => {
      renderPage();

      expect(await screen.findByRole('option', { name: 'Tienda Principal — Almacén Central' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'Tienda Secundaria — Almacén Norte' })).toBeInTheDocument();
    });
  });

  describe('token vencido (TOKEN_INVALID)', () => {
    it('muestra el aviso con lastError y el campo de token para pegar uno nuevo', async () => {
      mockGetConnection.mockResolvedValue(VIEW_TOKEN_INVALID);
      renderPage();

      const alert = await screen.findByRole('alert');
      expect(within(alert).getByText(TOKEN_EXPIRED_MESSAGE)).toBeInTheDocument();
      expect(screen.getByLabelText(/^token$/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Guardar y activar' })).toBeInTheDocument();
      // No dice «Activa»: el token ya no sirve.
      expect(screen.queryByText('Activa')).not.toBeInTheDocument();
    });

    it('«Consultar ahora» queda deshabilitado: el servidor no consulta con un token que no sirve', async () => {
      mockGetConnection.mockResolvedValue(VIEW_TOKEN_INVALID);
      renderPage();

      await screen.findByRole('alert');
      expect(screen.getByRole('button', { name: 'Consultar ahora' })).toBeDisabled();
      // Sin el aviso falso de éxito: no se dispara nada.
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Consultar ahora' }));
      expect(mockSyncNow).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    });
  });

  describe('otros estados de la conexión', () => {
    it('IP_NOT_ALLOWED: avisa que Flujos rechazó la conexión desde Powip', async () => {
      const lastError = 'Flujos rechazó la conexión desde Powip. Escríbenos para revisarlo con Flujos.';
      mockGetConnection.mockResolvedValue({ ...VIEW_ACTIVE, status: 'IP_NOT_ALLOWED', lastError });
      renderPage();

      const alert = await screen.findByRole('alert');
      expect(within(alert).getByText(lastError)).toBeInTheDocument();
      // No puede decir «Activa» junto al aviso rojo de que Flujos rechazó la conexión.
      expect(screen.queryByText('Activa')).not.toBeInTheDocument();
      expect(screen.getByText('Rechazada por Flujos')).toBeInTheDocument();
    });

    it('UNAVAILABLE: sigue «Activa» y avisa que Flujos no respondió, sin alarma', async () => {
      mockGetConnection.mockResolvedValue({
        ...VIEW_ACTIVE,
        status: 'UNAVAILABLE',
        lastRunStatus: 'error',
        lastError: 'Flujos no respondió. Prueba en unos minutos.',
      });
      renderPage();

      expect(await screen.findByText('Activa')).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('Flujos no respondió. Prueba en unos minutos.');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('conexión activa', () => {
    it('muestra los últimos 4 del token, «Activa» y el resumen, sin ningún «sk_live»', async () => {
      mockGetConnection.mockResolvedValue(VIEW_ACTIVE);
      renderPage();

      expect(await screen.findByText(/••••0000/)).toBeInTheDocument();
      expect(screen.getByText('Activa')).toBeInTheDocument();
      expect(screen.getByText(/hace 4 minutos/)).toBeInTheDocument();
      expect(screen.getByText(/3 nuevos/)).toBeInTheDocument();
      expect(screen.getByText(/1 incompleto/)).toBeInTheDocument();
      expect(screen.getByText(/0 no entraron/)).toBeInTheDocument();
      expect(screen.queryByText(/errores/)).not.toBeInTheDocument();
      expect(screen.getByText(/2 ya existían/)).toBeInTheDocument();
      expect(document.body.textContent).not.toContain('sk_live');
      // El token guardado nunca vuelve al campo.
      expect(screen.getByLabelText(/^token$/i)).toHaveValue('');
      expect(screen.getByLabelText(/^token$/i)).toHaveAttribute('placeholder', '••••0000');
    });

    it('el resumen cuenta los pedidos retenidos como «no entró», no como error', async () => {
      mockGetConnection.mockResolvedValue({
        ...VIEW_ACTIVE,
        lastRunSummary: { found: 6, created: 3, drafts: 1, duplicates: 1, skipped: 0, failed: 1 },
      });
      renderPage();

      expect(await screen.findByText(/1 no entró/)).toBeInTheDocument();
      expect(screen.queryByText(/error/i)).not.toBeInTheDocument();
    });

    it('suma al final del resumen los vinculados a Shopify y los que esperan su pedido de Shopify', async () => {
      mockGetConnection.mockResolvedValue({
        ...VIEW_ACTIVE,
        lastRunSummary: { ...VIEW_ACTIVE.lastRunSummary!, linked: 2, waiting: 3 },
      });
      renderPage();

      expect(
        await screen.findByText(
          'Último resultado: 3 nuevos · 1 incompleto · 0 no entraron · 2 vinculados a Shopify · 3 esperando su pedido de Shopify',
        ),
      ).toBeInTheDocument();
    });

    it('con 1 vinculado y 1 esperando usa el singular', async () => {
      mockGetConnection.mockResolvedValue({
        ...VIEW_ACTIVE,
        lastRunSummary: { ...VIEW_ACTIVE.lastRunSummary!, linked: 1, waiting: 1 },
      });
      renderPage();

      expect(
        await screen.findByText(
          'Último resultado: 3 nuevos · 1 incompleto · 0 no entraron · 1 vinculado a Shopify · 1 esperando su pedido de Shopify',
        ),
      ).toBeInTheDocument();
    });

    it('solo muestra los que son > 0', async () => {
      mockGetConnection.mockResolvedValue({
        ...VIEW_ACTIVE,
        lastRunSummary: { ...VIEW_ACTIVE.lastRunSummary!, linked: 0, waiting: 2 },
      });
      renderPage();

      expect(
        await screen.findByText(
          'Último resultado: 3 nuevos · 1 incompleto · 0 no entraron · 2 esperando su pedido de Shopify',
        ),
      ).toBeInTheDocument();
      expect(screen.queryByText(/vinculad/)).not.toBeInTheDocument();
    });

    it.each([
      ['en 0', { linked: 0, waiting: 0 }],
      ['ausentes (resumen viejo)', {}],
    ])('con linked y waiting %s no los muestra', async (_label, extra) => {
      mockGetConnection.mockResolvedValue({
        ...VIEW_ACTIVE,
        lastRunSummary: { ...VIEW_ACTIVE.lastRunSummary!, ...extra },
      });
      renderPage();

      expect(
        await screen.findByText('Último resultado: 3 nuevos · 1 incompleto · 0 no entraron'),
      ).toBeInTheDocument();
      expect(screen.queryByText(/vinculad/)).not.toBeInTheDocument();
      expect(screen.queryByText(/esperando su pedido/)).not.toBeInTheDocument();
    });

    it('preselecciona el almacén guardado', async () => {
      mockGetConnection.mockResolvedValue(VIEW_ACTIVE);
      renderPage();

      await screen.findByRole('option', { name: 'Tienda Principal — Almacén Central' });
      await waitFor(() => expect(screen.getByLabelText(/tienda y almacén/i)).toHaveValue('inv-1'));
    });

    it('un ciclo sin resultados todavía no muestra resumen', async () => {
      mockGetConnection.mockResolvedValue({
        ...VIEW_ACTIVE,
        lastRunAt: null,
        lastRunStatus: null,
        lastRunSummary: null,
      });
      renderPage();

      expect(await screen.findByText('Activa')).toBeInTheDocument();
      expect(screen.getByText(/Aún no hay consultas/i)).toBeInTheDocument();
    });

    it('«Pausada» cuando la conexión está inactiva, con botón «Activar»', async () => {
      mockGetConnection.mockResolvedValue({ ...VIEW_ACTIVE, isActive: false });
      renderPage();

      expect(await screen.findByText('Pausada')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Activar' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Pausar' })).not.toBeInTheDocument();
    });
  });

  describe('«Probar conexión»', () => {
    it('manda el token escrito y muestra el mensaje del backend (origin_not_allowed)', async () => {
      const message = 'Flujos rechazó la conexión desde Powip. Escríbenos para revisarlo con Flujos.';
      mockTestConnection.mockResolvedValue({ ok: false, code: 'origin_not_allowed', message });
      renderPage();

      const user = userEvent.setup();
      await user.type(await screen.findByLabelText(/^token$/i), TEST_TOKEN);
      await user.click(screen.getByRole('button', { name: 'Probar conexión' }));

      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(mockTestConnection).toHaveBeenCalledWith('fake-token', TEST_TOKEN);
    });

    it('con la conexión ya guardada y sin escribir nada, prueba el token guardado', async () => {
      mockGetConnection.mockResolvedValue(VIEW_ACTIVE);
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Probar conexión' }));

      expect(await screen.findByText('Conexión correcta.')).toBeInTheDocument();
      expect(mockTestConnection).toHaveBeenCalledWith('fake-token', undefined);
    });

    it('si la llamada falla, avisa sin mostrar ningún detalle técnico', async () => {
      mockGetConnection.mockResolvedValue(VIEW_ACTIVE);
      mockTestConnection.mockRejectedValue(new Error('Network Error'));
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Probar conexión' }));

      expect(await screen.findByText('No se pudo probar la conexión. Inténtalo de nuevo.')).toBeInTheDocument();
    });

    it('un 400 del backend (token con «Bearer» o espacios) muestra su mensaje, no el genérico', async () => {
      const message = 'Pega solo el token, sin la palabra «Bearer» ni espacios.';
      mockTestConnection.mockRejectedValue({ response: { status: 400, data: { message } } });
      renderPage();

      const user = userEvent.setup();
      await user.type(await screen.findByLabelText(/^token$/i), TEST_TOKEN);
      await user.click(screen.getByRole('button', { name: 'Probar conexión' }));

      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(screen.queryByText('No se pudo probar la conexión. Inténtalo de nuevo.')).not.toBeInTheDocument();
    });
  });

  describe('«Guardar y activar»', () => {
    it('guarda con { token, storeId, inventoryId }, limpia el campo y recarga el estado', async () => {
      renderPage();

      const user = await pickWarehouse('Tienda Principal — Almacén Central');
      await user.type(screen.getByLabelText(/^token$/i), TEST_TOKEN);
      mockGetConnection.mockResolvedValue(VIEW_ACTIVE);
      await user.click(screen.getByRole('button', { name: 'Guardar y activar' }));

      await waitFor(() =>
        expect(mockSaveConnection).toHaveBeenCalledWith('fake-token', {
          token: TEST_TOKEN,
          storeId: 'store-1',
          inventoryId: 'inv-1',
        }),
      );
      expect(await screen.findByText('Activa')).toBeInTheDocument();
      expect(screen.getByLabelText(/^token$/i)).toHaveValue('');
      expect(toast.success).toHaveBeenCalled();
      expect(document.body.textContent).not.toContain('sk_live');
    });

    it('con la conexión ya guardada, cambiar de almacén sin token no manda la clave token', async () => {
      mockGetConnection.mockResolvedValue(VIEW_ACTIVE);
      renderPage();

      const user = await pickWarehouse('Tienda Secundaria — Almacén Norte');
      await user.click(screen.getByRole('button', { name: 'Guardar y activar' }));

      await waitFor(() => expect(mockSaveConnection).toHaveBeenCalledTimes(1));
      expect(mockSaveConnection).toHaveBeenCalledWith('fake-token', {
        storeId: 'store-2',
        inventoryId: 'inv-2',
      });
      const payload = mockSaveConnection.mock.calls[0][1];
      expect('token' in payload).toBe(false);
    });

    it('renovar un token vencido: pega el nuevo y guarda', async () => {
      mockGetConnection.mockResolvedValue(VIEW_TOKEN_INVALID);
      renderPage();

      const user = await pickWarehouse('Tienda Principal — Almacén Central');
      await user.type(screen.getByLabelText(/^token$/i), TEST_TOKEN);
      mockGetConnection.mockResolvedValue(VIEW_ACTIVE);
      await user.click(screen.getByRole('button', { name: 'Guardar y activar' }));

      await waitFor(() =>
        expect(mockSaveConnection).toHaveBeenCalledWith('fake-token', {
          token: TEST_TOKEN,
          storeId: 'store-1',
          inventoryId: 'inv-1',
        }),
      );
      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    });

    it('un 500 no muestra «Internal server error»: usa un texto en español', async () => {
      mockSaveConnection.mockRejectedValue({
        response: { status: 500, data: { message: 'Internal server error' } },
      });
      renderPage();

      const user = await pickWarehouse('Tienda Principal — Almacén Central');
      await user.type(screen.getByLabelText(/^token$/i), TEST_TOKEN);
      await user.click(screen.getByRole('button', { name: 'Guardar y activar' }));

      expect(await screen.findByText('No se pudo guardar la conexión. Inténtalo de nuevo.')).toBeInTheDocument();
      expect(screen.queryByText(/Internal server error/)).not.toBeInTheDocument();
    });

    it('con el token vencido no deja guardar sin pegar uno nuevo', async () => {
      mockGetConnection.mockResolvedValue(VIEW_TOKEN_INVALID);
      renderPage();

      await screen.findByRole('alert');
      await waitFor(() => expect(screen.getByLabelText(/tienda y almacén/i)).toHaveValue('inv-1'));
      expect(screen.getByRole('button', { name: 'Guardar y activar' })).toBeDisabled();

      const user = userEvent.setup();
      await user.type(screen.getByLabelText(/^token$/i), TEST_TOKEN);
      expect(screen.getByRole('button', { name: 'Guardar y activar' })).toBeEnabled();
    });

    it('un 400 del backend muestra su mensaje y no recarga el estado', async () => {
      mockSaveConnection.mockRejectedValue({
        response: { status: 400, data: { message: TOKEN_EXPIRED_MESSAGE } },
      });
      renderPage();

      const user = await pickWarehouse('Tienda Principal — Almacén Central');
      await user.type(screen.getByLabelText(/^token$/i), TEST_TOKEN);
      await user.click(screen.getByRole('button', { name: 'Guardar y activar' }));

      expect(await screen.findByText(TOKEN_EXPIRED_MESSAGE)).toBeInTheDocument();
      expect(mockGetConnection).toHaveBeenCalledTimes(1);
      // El campo conserva lo escrito para que lo corrija.
      expect(screen.getByLabelText(/^token$/i)).toHaveValue(TEST_TOKEN);
    });
  });

  describe('pedidos que no entraron', () => {
    beforeEach(() => {
      mockGetConnection.mockResolvedValue(VIEW_ACTIVE);
      mockGetFailed.mockResolvedValue({ items: [FAILED_ORDER] });
    });

    it('lista cada pedido con su motivo y «Reintentar» llama retryFlujosFailedOrder', async () => {
      renderPage();

      expect(await screen.findByText(/Pedidos que no entraron \(1\)/)).toBeInTheDocument();
      expect(screen.getByText(/Juan Pérez/)).toBeInTheDocument();
      expect(screen.getByText(/Powip rechazó el pedido: falta el teléfono/)).toBeInTheDocument();

      mockGetFailed.mockResolvedValue({ items: [] });
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Reintentar' }));

      await waitFor(() => expect(mockRetry).toHaveBeenCalledWith('fake-token', FAILED_ORDER_ID));
      await waitFor(() => expect(screen.queryByText(/Pedidos que no entraron \(\d+\)/)).not.toBeInTheDocument());
      expect(toast.success).toHaveBeenCalled();
    });

    it('si Powip lo rechaza otra vez, muestra el motivo y deja el pedido en la lista', async () => {
      mockRetry.mockResolvedValue({ outcome: 'rejected', message: 'Falta el teléfono del cliente.' });
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Reintentar' }));

      await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Falta el teléfono del cliente.'));
      expect(screen.getByText(/Pedidos que no entraron \(1\)/)).toBeInTheDocument();
    });

    it('si el pedido ya estaba en Powip, lo avisa y refresca la lista', async () => {
      mockRetry.mockResolvedValue({ outcome: 'duplicate' });
      mockGetFailed.mockResolvedValueOnce({ items: [FAILED_ORDER] }).mockResolvedValue({ items: [] });
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Reintentar' }));

      await waitFor(() => expect(toast.info).toHaveBeenCalledWith('Ese pedido ya estaba en Powip.'));
      await waitFor(() => expect(screen.queryByText(/Pedidos que no entraron \(\d+\)/)).not.toBeInTheDocument());
    });

    it('un 503 con mensaje al reintentar muestra ese mensaje (Flujos o Powip no disponibles)', async () => {
      const message = 'Flujos no responde en este momento. Inténtalo en unos minutos.';
      mockRetry.mockRejectedValue({ response: { status: 503, data: { message } } });
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Reintentar' }));

      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    });

    it('un 500 al reintentar no muestra «Internal server error»: usa el texto en español', async () => {
      mockRetry.mockRejectedValue({ response: { status: 500, data: { message: 'Internal server error' } } });
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Reintentar' }));

      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith('No se pudo reintentar el pedido. Inténtalo de nuevo.'),
      );
    });

    it('sin pedidos fallidos no muestra la sección', async () => {
      mockGetFailed.mockResolvedValue({ items: [] });
      renderPage();

      await screen.findByText('Activa');
      expect(screen.queryByText(/Pedidos que no entraron \(\d+\)/)).not.toBeInTheDocument();
    });

    it('«Reintentar» de un rechazo común llama sin opciones y no ofrece «Traer igual»', async () => {
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Reintentar' }));

      await waitFor(() => expect(mockRetry).toHaveBeenCalledTimes(1));
      expect(mockRetry.mock.calls[0]).toEqual(['fake-token', FAILED_ORDER_ID]);
      expect(screen.queryByRole('button', { name: 'Traer igual' })).not.toBeInTheDocument();
    });

    it('si Powip lo retiene otra vez («held»), avisa con el mensaje y vuelve a leer la lista', async () => {
      const message = 'Parece el mismo pedido que ORD-123 (Shopify): mismo celular y producto en las últimas 24 h.';
      mockRetry.mockResolvedValue({ outcome: 'held', message, possibleDuplicateOf: 'ORD-123' });
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Reintentar' }));

      await waitFor(() => expect(toast.info).toHaveBeenCalledWith(message));
      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
      // Cargó la lista al abrir y otra vez después del reintento.
      await waitFor(() => expect(mockGetFailed).toHaveBeenCalledTimes(2));
    });

    it('si «held» llega sin mensaje, avisa con el texto de respaldo', async () => {
      mockRetry.mockResolvedValue({ outcome: 'held' });
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Reintentar' }));

      await waitFor(() =>
        expect(toast.info).toHaveBeenCalledWith(
          'Sigue pareciéndose a un pedido que ya entró por otro canal, así que no se creó.',
        ),
      );
      expect(toast.error).not.toHaveBeenCalled();
    });
  });

  describe('pedidos retenidos por parecerse a otro («Traer igual»)', () => {
    beforeEach(() => {
      mockGetConnection.mockResolvedValue(VIEW_ACTIVE);
      mockGetFailed.mockResolvedValue({ items: [HELD_ORDER] });
    });

    it('muestra el motivo y «Traer igual» en vez de «Reintentar»', async () => {
      renderPage();

      expect(await screen.findByText(/Pedidos que no entraron \(1\)/)).toBeInTheDocument();
      expect(screen.getByText(/María López/)).toBeInTheDocument();
      expect(screen.getByText(`«${HELD_REASON}»`)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Traer igual' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
    });

    it('el primer clic no llama al servidor: cambia la fila a una confirmación con «Sí, traer» y «Cancelar»', async () => {
      const confirmSpy = jest.spyOn(window, 'confirm');
      try {
        renderPage();

        const user = userEvent.setup();
        await user.click(await screen.findByRole('button', { name: 'Traer igual' }));

        expect(screen.getByText('¿Seguro? Se creará aunque se parezca a ORD-123')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Sí, traer' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Traer igual' })).not.toBeInTheDocument();
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(mockRetry).not.toHaveBeenCalled();
        expect(confirmSpy).not.toHaveBeenCalled();
      } finally {
        confirmSpy.mockRestore();
      }
    });

    it('si possibleDuplicateOf llega vacío, igual ofrece «Traer igual» y la confirmación dice «otro pedido»', async () => {
      mockGetFailed.mockResolvedValue({ items: [{ ...HELD_ORDER, possibleDuplicateOf: '' }] });
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Traer igual' }));

      expect(screen.getByText('¿Seguro? Se creará aunque se parezca a otro pedido')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Sí, traer' }));
      await waitFor(() =>
        expect(mockRetry).toHaveBeenCalledWith('fake-token', HELD_ORDER_ID, { allowPossibleDuplicate: true }),
      );
    });

    it('«Sí, traer» llama retryFlujosFailedOrder con { allowPossibleDuplicate: true } y recarga la lista', async () => {
      mockGetFailed.mockResolvedValueOnce({ items: [HELD_ORDER] }).mockResolvedValue({ items: [] });
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Traer igual' }));
      await user.click(screen.getByRole('button', { name: 'Sí, traer' }));

      await waitFor(() =>
        expect(mockRetry).toHaveBeenCalledWith('fake-token', HELD_ORDER_ID, { allowPossibleDuplicate: true }),
      );
      expect(mockRetry).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith('El pedido entró a Powip.'));
      await waitFor(() => expect(screen.queryByText(/Pedidos que no entraron \(\d+\)/)).not.toBeInTheDocument());
    });

    it('«Cancelar» vuelve al botón «Traer igual» sin llamar al servidor', async () => {
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Traer igual' }));
      await user.click(screen.getByRole('button', { name: 'Cancelar' }));

      expect(screen.getByRole('button', { name: 'Traer igual' })).toBeInTheDocument();
      expect(screen.queryByText(/¿Seguro\?/)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Sí, traer' })).not.toBeInTheDocument();
      expect(mockRetry).not.toHaveBeenCalled();
    });

    it('la confirmación es solo de esa fila: las demás siguen con su botón', async () => {
      mockGetFailed.mockResolvedValue({ items: [HELD_ORDER, FAILED_ORDER] });
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Traer igual' }));

      expect(screen.getByText(/¿Seguro\? Se creará aunque se parezca a ORD-123/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    });

    it('si el servidor falla al traerlo, avisa con un texto en español y deja el pedido en la lista', async () => {
      mockRetry.mockRejectedValue({ response: { status: 500, data: { message: 'Internal server error' } } });
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Traer igual' }));
      await user.click(screen.getByRole('button', { name: 'Sí, traer' }));

      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith('No se pudo reintentar el pedido. Inténtalo de nuevo.'),
      );
      expect(screen.getByText(/Pedidos que no entraron \(1\)/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Traer igual' })).toBeInTheDocument();
    });
  });

  describe('retención por Powip (held)', () => {
    const HOLD_TEXT =
      'Tu conexión quedó guardada. Powip está terminando de preparar la importación de Flujos para tu empresa; los pedidos empiezan a entrar en breve.';

    it('con held: true muestra el texto exacto y esconde «Consultar ahora»', async () => {
      mockGetConnection.mockResolvedValue({ ...VIEW_ACTIVE, held: true });
      renderPage();

      expect(await screen.findByText(HOLD_TEXT)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Consultar ahora' })).not.toBeInTheDocument();
    });

    it('con held: true el resto de los botones del administrador siguen', async () => {
      mockGetConnection.mockResolvedValue({ ...VIEW_ACTIVE, held: true });
      renderPage();

      expect(await screen.findByText(HOLD_TEXT)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Pausar' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Desconectar' })).toBeInTheDocument();
    });

    it('con held: true un usuario sin permisos de administrador también ve el texto', async () => {
      mockUseAuth.mockReturnValue(MOCK_AUTH_NON_ADMIN as unknown as ReturnType<typeof useAuth>);
      mockGetConnection.mockResolvedValue({ ...VIEW_ACTIVE, held: true });
      renderPage();

      expect(await screen.findByText(HOLD_TEXT)).toBeInTheDocument();
    });

    it('con held: false sigue igual que hoy: sin texto y con «Consultar ahora»', async () => {
      mockGetConnection.mockResolvedValue({ ...VIEW_ACTIVE, held: false });
      renderPage();

      expect(await screen.findByRole('button', { name: 'Consultar ahora' })).toBeInTheDocument();
      expect(screen.queryByText(HOLD_TEXT)).not.toBeInTheDocument();
      expect(screen.queryByText(/terminando de preparar la importación/)).not.toBeInTheDocument();
    });

    it('con held: true y sin consultas no dice «Aún no hay consultas»: no se va a consultar', async () => {
      mockGetConnection.mockResolvedValue({
        ...VIEW_ACTIVE,
        held: true,
        lastRunAt: null,
        lastRunStatus: null,
        lastRunSummary: null,
      });
      renderPage();

      expect(await screen.findByText(HOLD_TEXT)).toBeInTheDocument();
      expect(screen.queryByText(/Aún no hay consultas/i)).not.toBeInTheDocument();
    });

    it('sin el campo held lo toma como false', async () => {
      mockGetConnection.mockResolvedValue(VIEW_ACTIVE);
      renderPage();

      expect(await screen.findByRole('button', { name: 'Consultar ahora' })).toBeInTheDocument();
      expect(screen.queryByText(HOLD_TEXT)).not.toBeInTheDocument();
    });

    it('al guardar una conexión retenida, el aviso es el texto de la retención y no «entrarán solos»', async () => {
      mockSaveConnection.mockResolvedValue({ ...VIEW_ACTIVE, held: true });
      renderPage();

      const user = await pickWarehouse('Tienda Principal — Almacén Central');
      await user.type(screen.getByLabelText(/^token$/i), TEST_TOKEN);
      await user.click(screen.getByRole('button', { name: 'Guardar y activar' }));

      await waitFor(() => expect(mockSaveConnection).toHaveBeenCalled());
      expect(toast.success).toHaveBeenCalledWith(HOLD_TEXT);
      expect(await screen.findByText(HOLD_TEXT)).toBeInTheDocument();
    });
  });

  describe('Pausar, Activar, Consultar ahora y Desconectar', () => {
    it('«Pausar» llama pauseFlujos y pasa a «Pausada»', async () => {
      mockGetConnection.mockResolvedValue(VIEW_ACTIVE);
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Pausar' }));

      await waitFor(() => expect(mockPause).toHaveBeenCalledWith('fake-token'));
      expect(await screen.findByText('Pausada')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Activar' })).toBeInTheDocument();
    });

    it('«Activar» llama resumeFlujos y vuelve a «Activa»', async () => {
      mockGetConnection.mockResolvedValue({ ...VIEW_ACTIVE, isActive: false });
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Activar' }));

      await waitFor(() => expect(mockResume).toHaveBeenCalledWith('fake-token'));
      expect(await screen.findByText('Activa')).toBeInTheDocument();
    });

    it('«Consultar ahora» llama syncFlujosNow y avisa', async () => {
      mockGetConnection.mockResolvedValue(VIEW_ACTIVE);
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Consultar ahora' }));

      await waitFor(() => expect(mockSyncNow).toHaveBeenCalledWith('fake-token'));
      expect(toast.success).toHaveBeenCalled();
    });

    it('«Desconectar» pide confirmación en un AlertDialog y no usa window.confirm', async () => {
      mockGetConnection.mockResolvedValue(VIEW_ACTIVE);
      const confirmSpy = jest.spyOn(window, 'confirm');
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Desconectar' }));

      const dialog = await screen.findByRole('alertdialog');
      expect(within(dialog).getByText(/borra el token/i)).toBeInTheDocument();
      expect(mockDisconnect).not.toHaveBeenCalled();

      mockGetConnection.mockResolvedValue(VIEW_EMPTY);
      await user.click(within(dialog).getByRole('button', { name: 'Desconectar' }));

      await waitFor(() => expect(mockDisconnect).toHaveBeenCalledWith('fake-token'));
      expect(await screen.findByText(/Crea tu token en Flujos/)).toBeInTheDocument();
      expect(screen.queryByText(/••••0000/)).not.toBeInTheDocument();
      expect(confirmSpy).not.toHaveBeenCalled();
      confirmSpy.mockRestore();
    });

    it('«Cancelar» en el diálogo no desconecta nada', async () => {
      mockGetConnection.mockResolvedValue(VIEW_ACTIVE);
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Desconectar' }));
      const dialog = await screen.findByRole('alertdialog');
      await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(mockDisconnect).not.toHaveBeenCalled();
    });

    it('si una acción falla, avisa con el mensaje del backend', async () => {
      mockGetConnection.mockResolvedValue(VIEW_ACTIVE);
      mockPause.mockRejectedValue({ response: { data: { message: 'No se pudo pausar.' } } });
      renderPage();

      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: 'Pausar' }));

      await waitFor(() => expect(toast.error).toHaveBeenCalledWith('No se pudo pausar.'));
    });
  });

  describe('usuario sin permiso de administrador', () => {
    beforeEach(() => {
      mockUseAuth.mockReturnValue(MOCK_AUTH_NON_ADMIN as unknown as ReturnType<typeof useAuth>);
      mockGetConnection.mockResolvedValue(VIEW_ACTIVE);
    });

    it('ve el estado, pero no el formulario ni los botones', async () => {
      renderPage();

      expect(await screen.findByText('Activa')).toBeInTheDocument();
      expect(screen.getByText(/••••0000/)).toBeInTheDocument();
      expect(screen.getByText(/3 nuevos/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Guardar y activar' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Probar conexión' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Pausar' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Desconectar' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Consultar ahora' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/^token$/i)).not.toBeInTheDocument();
    });

    it('no pide la lista de pedidos que no entraron (el servidor la reserva al administrador)', async () => {
      renderPage();

      expect(await screen.findByText('Activa')).toBeInTheDocument();
      expect(mockGetFailed).not.toHaveBeenCalled();
      expect(screen.queryByText(/Pedidos que no entraron \(\d+\)/)).not.toBeInTheDocument();
    });

    it('si el servidor responde 403 al leer el estado, explica que es solo para administradores', async () => {
      mockGetConnection.mockRejectedValue({ response: { status: 403 } });
      renderPage();

      expect(await screen.findByText(/administrador/i)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Guardar y activar' })).not.toBeInTheDocument();
    });
  });

  describe('errores de carga y sin sesión', () => {
    it('si no se puede leer el estado, muestra un mensaje de error', async () => {
      mockGetConnection.mockRejectedValue(new Error('Network Error'));
      renderPage();

      expect(await screen.findByText('No se pudo cargar la integración con Flujos.')).toBeInTheDocument();
    });

    it('sin companyId en el auth no renderiza nada', () => {
      mockUseAuth.mockReturnValue({
        ...MOCK_AUTH,
        auth: { ...MOCK_AUTH.auth, company: undefined },
      } as unknown as ReturnType<typeof useAuth>);
      const { container } = renderPage();

      expect(container).toBeEmptyDOMElement();
      expect(mockGetConnection).not.toHaveBeenCalled();
    });
  });
});
