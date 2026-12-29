import {
  pauEtiqueta,
  pauExplicacion,
  pauFecha,
  pauPuedeApagar,
  pauPuedeEncender,
  pauResultadoLabel,
} from "../pauEstado";
import type { PauResumen } from "../pauSeguridadService";

const base: PauResumen = {
  agente: "interna",
  estado: "activa",
  puedeTrabajar: true,
  dePago: false,
  prueba: null,
  apagado: null,
};

describe("estado de Pau", () => {
  it("cada estado tiene etiqueta y tono del brandbook", () => {
    expect(pauEtiqueta("activa")).toEqual({ label: "Activa", tono: "success" });
    expect(pauEtiqueta("en_prueba").tono).toBe("info");
    expect(pauEtiqueta("sin_consentimiento").tono).toBe("warning");
    expect(pauEtiqueta("prueba_vencida").tono).toBe("error");
  });

  it("explica los días que quedan de la prueba", () => {
    const r: PauResumen = {
      ...base,
      estado: "en_prueba",
      prueba: { dias: 3, inicio: "2026-12-14T10:00:00Z", vence: "2026-12-17T10:00:00Z", diasRestantes: 2 },
    };
    expect(pauExplicacion(r)).toBe("Le quedan 2 días de prueba gratis.");
    expect(pauExplicacion({ ...r, prueba: { dias: 3, inicio: null, vence: null, diasRestantes: 1 } })).toBe("Le quedan 1 día de prueba gratis.");
  });

  it("Pau CRM sin firma no puede encenderse desde aquí", () => {
    const crm: PauResumen = { ...base, agente: "crm", estado: "sin_consentimiento", puedeTrabajar: false, dePago: true };
    expect(pauPuedeEncender(crm)).toBe(false);
    expect(pauPuedeApagar(crm)).toBe(false);
  });

  it("solo se enciende lo que la empresa apagó; el apagado global no", () => {
    const empresa: PauResumen = {
      ...base,
      estado: "apagada",
      puedeTrabajar: false,
      apagado: { nivel: "empresa", agente: "interna", motivo: "pruebas" },
    };
    expect(pauPuedeEncender(empresa)).toBe(true);
    expect(pauPuedeEncender({ ...empresa, apagado: { nivel: "global", agente: null, motivo: "x" } })).toBe(false);
    expect(pauPuedeApagar(base)).toBe(true);
  });

  it("etiquetas del registro y fecha vacía", () => {
    expect(pauResultadoLabel("negada")).toEqual({ label: "Bloqueado", tono: "error" });
    expect(pauResultadoLabel("algo_nuevo").label).toBe("algo nuevo");
    expect(pauFecha(null)).toBe("—");
    expect(pauFecha("no-es-fecha")).toBe("—");
  });
});
