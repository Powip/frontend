const readBlobText = (blob: Blob): Promise<string> =>
  typeof blob.text === "function"
    ? blob.text()
    : new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob);
      });

/**
 * Motivo que dio ms-integrations al rechazar un PDF de Shalom (la respuesta llega como Blob). Solo para 4xx: son
 * avisos para el usuario (guía de otra empresa, guía no guardada, falta elegir empresa). Un 5xx o una caída devuelven
 * null y la pantalla muestra su mensaje genérico de reintento.
 */
export const shalomDocumentErrorMessage = async (error: unknown): Promise<string | null> => {
  const response = (error as { response?: { status?: number; data?: unknown } } | null)?.response;
  const status = Number(response?.status);
  if (!(status >= 400 && status < 500)) return null;
  try {
    const data = response?.data;
    const parsed =
      typeof Blob !== "undefined" && data instanceof Blob
        ? JSON.parse(await readBlobText(data))
        : typeof data === "string"
          ? JSON.parse(data)
          : data;
    const message = (parsed as { message?: unknown } | null)?.message;
    return typeof message === "string" && message.trim() ? message.trim() : null;
  } catch {
    return null;
  }
};
