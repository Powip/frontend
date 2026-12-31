import { shalomDocumentErrorMessage } from '../shalomDocumentError';

const blobError = (status: number, body: unknown) => ({
  response: { status, data: new Blob([JSON.stringify(body)], { type: 'application/json' }) },
});

describe('shalomDocumentErrorMessage', () => {
  it('4xx con cuerpo Blob: devuelve el motivo de ms-integrations', async () => {
    await expect(
      shalomDocumentErrorMessage(blobError(404, { message: 'No se encontró esa guía de Shalom en esta empresa.' })),
    ).resolves.toBe('No se encontró esa guía de Shalom en esta empresa.');
  });

  it('4xx con cuerpo ya leído (objeto o texto JSON)', async () => {
    await expect(shalomDocumentErrorMessage({ response: { status: 400, data: { message: ' Selecciona la empresa. ' } } })).resolves.toBe(
      'Selecciona la empresa.',
    );
    await expect(shalomDocumentErrorMessage({ response: { status: 400, data: '{"message":"x"}' } })).resolves.toBe('x');
  });

  it('5xx, sin respuesta, sin mensaje o cuerpo ilegible: null (la pantalla usa su texto de reintento)', async () => {
    await expect(shalomDocumentErrorMessage(blobError(502, { message: 'caído' }))).resolves.toBeNull();
    await expect(shalomDocumentErrorMessage(new Error('Network Error'))).resolves.toBeNull();
    await expect(shalomDocumentErrorMessage(null)).resolves.toBeNull();
    await expect(shalomDocumentErrorMessage({ response: { status: 404, data: new Blob(['<html>']) } })).resolves.toBeNull();
    await expect(shalomDocumentErrorMessage({ response: { status: 404, data: { message: 42 } } })).resolves.toBeNull();
  });
});
