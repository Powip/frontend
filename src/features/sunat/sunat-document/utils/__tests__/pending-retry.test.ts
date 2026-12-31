import { describePendingRetry } from "../pending-retry";

const NOW = new Date("2026-12-29T17:40:00.000Z");

describe("describePendingRetry", () => {
  it("0140: dice que SUNAT pidió esperar y la hora de Lima del reintento", () => {
    expect(
      describePendingRetry(
        {
          nextAttemptAt: "2026-12-29T17:51:28.665Z",
          failedAttempts: 4,
          reason: "Existe un Documento igual en Proceso. Vuelva intentarlo en 15 minutos.",
        },
        NOW,
      ),
    ).toBe(
      "SUNAT todavía lo está procesando y pidió esperar. Powip lo vuelve a enviar solo a las 12:51. No lo emitas de nuevo.",
    );
  });

  it("timeout", () => {
    expect(
      describePendingRetry(
        {
          nextAttemptAt: "2026-12-29T17:42:00.000Z",
          failedAttempts: 1,
          reason: "SUNAT submission timed out",
        },
        NOW,
      ),
    ).toContain("SUNAT no respondió a tiempo.");
  });

  it("hora ya pasada: lo está reenviando", () => {
    expect(
      describePendingRetry(
        { nextAttemptAt: "2026-12-29T17:39:00.000Z", failedAttempts: 2, reason: null },
        NOW,
      ),
    ).toBe("SUNAT no dio respuesta. Powip lo está volviendo a enviar.");
  });

  it("sin reintento: nada", () => {
    expect(describePendingRetry(null, NOW)).toBeNull();
    expect(describePendingRetry(undefined, NOW)).toBeNull();
  });
});
