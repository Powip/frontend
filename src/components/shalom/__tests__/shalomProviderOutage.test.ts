import {
  isShalomProviderOutageMessage,
  plainShalomErrorMessage,
  SHALOM_PROVIDER_DOWN_MESSAGE,
} from '../shalomProviderOutage';
import { isValidManualGuideNumber, isValidManualTrackingCode } from '../ShalomManualRegisterForm';

describe('shalomProviderOutage', () => {
  it('reconoce caídas y fallos de verificación de Shalom', () => {
    expect(isShalomProviderOutageMessage('Auto-login failed: Verificación de seguridad fallida')).toBe(true);
    expect(isShalomProviderOutageMessage('Error 522 de Cloudflare')).toBe(true);
    expect(isShalomProviderOutageMessage('connect ETIMEDOUT')).toBe(true);
  });

  it('no toma por caída un error de los datos del pedido', () => {
    expect(isShalomProviderOutageMessage('El DNI del destinatario es inválido')).toBe(false);
    expect(isShalomProviderOutageMessage('Seleccione un producto')).toBe(false);
    expect(isShalomProviderOutageMessage('')).toBe(false);
    expect(isShalomProviderOutageMessage(undefined)).toBe(false);
  });

  it('muestra mensaje claro en caída y conserva el motivo en los demás casos', () => {
    expect(plainShalomErrorMessage('Auto-login failed', 'Auto-login failed')).toBe(SHALOM_PROVIDER_DOWN_MESSAGE);
    expect(plainShalomErrorMessage('Seleccione un producto', 'Seleccione un producto')).toBe('Seleccione un producto');
  });
});

describe('validación de la guía a mano', () => {
  it('número de guía: solo dígitos, desde 6 (la API oficial usa guías como «0001234»)', () => {
    expect(isValidManualGuideNumber('95069625')).toBe(true);
    expect(isValidManualGuideNumber('1234567')).toBe(true);
    expect(isValidManualGuideNumber('0001234')).toBe(true);
    expect(isValidManualGuideNumber(' 0001234 ')).toBe(true);
    expect(isValidManualGuideNumber('12345')).toBe(false);
    expect(isValidManualGuideNumber('95069625a')).toBe(false);
    expect(isValidManualGuideNumber('')).toBe(false);
  });

  it('código: exactamente 4 caracteres', () => {
    expect(isValidManualTrackingCode('HM3T')).toBe(true);
    expect(isValidManualTrackingCode('HM3')).toBe(false);
    expect(isValidManualTrackingCode('HM3TX')).toBe(false);
  });
});
