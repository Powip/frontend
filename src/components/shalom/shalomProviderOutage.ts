/** Texto que ve el usuario cuando Shalom (proveedor externo) está caído o no verifica la sesión. */
export const SHALOM_PROVIDER_DOWN_MESSAGE =
  "Shalom no responde ahora. Tu pedido queda guardado: reenvíalo en unos minutos.";

/** Mismo criterio que ms-integrations (`isShalomProviderOutage`): caídas y fallos de verificación. */
const PROVIDER_OUTAGE_PATTERN =
  /auto-login failed|verificaci[oó]n de seguridad fallida|no respondi[oó]|\b52[0-4]\b|timeout|ECONNRESET|ECONNREFUSED|ETIMEDOUT|socket hang up/i;

/** true si el error viene de Shalom (caída o verificación), no de los datos del pedido. */
export const isShalomProviderOutageMessage = (message: string | null | undefined): boolean =>
  !!message && PROVIDER_OUTAGE_PATTERN.test(message);

/** Error que se muestra al usuario: mensaje claro si es caída de Shalom; si no, el motivo original. */
export const plainShalomErrorMessage = (message: string, extracted: string): string =>
  isShalomProviderOutageMessage(message) ? SHALOM_PROVIDER_DOWN_MESSAGE : extracted;
