import { AxiosError, type AxiosResponse } from "axios";
import axiosAuth from "@/lib/axiosAuth";
import { ESPERA_MAXIMA_MS, enviarMensaje, errorPideChatNuevo, mensajeDeError } from "../agenteApi";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { post: jest.fn() } }));

function conRespuesta(status: number, data: unknown): AxiosError {
  return new AxiosError("falló", "ERR_BAD_RESPONSE", undefined, undefined, { status, data } as AxiosResponse);
}

describe("mensajeDeError", () => {
  it.each([
    [conRespuesta(500, { message: "Internal server error" }), /tuvo un problema.*otra vez/],
    [conRespuesta(502, "<html>Bad gateway</html>"), /tuvo un problema.*otra vez/],
    [conRespuesta(400, { message: ["contexto.titulo must be shorter than or equal to 150 characters"] }), /F5/],
    [conRespuesta(401, { message: "Unauthorized" }), /Vuelve a iniciar sesión/],
    [conRespuesta(429, { message: "ThrottlerException: Too Many Requests" }), /Espera unos minutos/],
    [new AxiosError("Network Error", "ERR_NETWORK"), /Revisa tu internet/],
    [new AxiosError("timeout of 90000ms exceeded", "ECONNABORTED"), /tardó demasiado/],
    [new Error("boom"), /otra vez/],
  ])("dice en palabras simples qué pasó y qué hacer (%#)", (error, esperado) => {
    expect(mensajeDeError(error)).toMatch(esperado);
    expect(mensajeDeError(error)).not.toMatch(/server error|must be|Unauthorized|Throttler|timeout of/i);
  });

  it("respeta el mensaje propio de ms-agente", () => {
    const message = "Pau está apagada por ahora. Intenta más tarde.";
    expect(mensajeDeError(conRespuesta(503, { code: "PAU_APAGADO", message }))).toBe(message);
  });
});

describe("errorPideChatNuevo", () => {
  it("solo con el código AGENTE_IA_LARGA", () => {
    const message = "Esta conversación ya es demasiado larga para el modelo. Empieza un chat nuevo y vuelve a preguntar.";
    expect(errorPideChatNuevo(conRespuesta(503, { code: "AGENTE_IA_LARGA", message }))).toBe(true);
    expect(mensajeDeError(conRespuesta(503, { code: "AGENTE_IA_LARGA", message }))).toBe(message);
    expect(errorPideChatNuevo(conRespuesta(503, { code: "PAU_APAGADO", message: "x" }))).toBe(false);
    expect(errorPideChatNuevo(conRespuesta(500, "<html>"))).toBe(false);
    expect(errorPideChatNuevo(new Error("boom"))).toBe(false);
  });
});

describe("enviarMensaje", () => {
  it("no espera para siempre: el pedido lleva un límite de tiempo", async () => {
    (axiosAuth.post as jest.Mock).mockResolvedValue({ data: {} });
    await enviarMensaje({ texto: "hola", historial: [], storeIds: [] });
    expect((axiosAuth.post as jest.Mock).mock.calls[0][2]).toEqual({ timeout: ESPERA_MAXIMA_MS });
  });
});
