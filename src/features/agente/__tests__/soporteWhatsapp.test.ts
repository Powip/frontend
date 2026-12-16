import { SUPPORT_WHATSAPP_URL } from "@/app/configuracion/_components/HelpSection";
import {
  SOPORTE_WHATSAPP_NUMERO,
  textoReporteSoporte,
  urlReporteSoporte,
} from "../soporteWhatsapp";

const reporte = {
  numero: "A1B2C3D4",
  centroAyudaUrl: "https://ayuda.test",
  resumen: "Al emitir la boleta sale «Error 500».\nNo me deja facturar.",
  pantalla: "/facturacion",
  urgente: true,
};

describe("soporteWhatsapp", () => {
  it("usa el mismo número que la Ayuda de Configuración", () => {
    expect(SOPORTE_WHATSAPP_NUMERO).toBe("51923101193");
    expect(SUPPORT_WHATSAPP_URL).toContain(`wa.me/${SOPORTE_WHATSAPP_NUMERO}`);
  });

  it("arma el texto con reporte, empresa, usuario, pantalla y qué falló", () => {
    expect(
      textoReporteSoporte({
        reporte,
        empresa: "Tienda Demo",
        usuario: "Ana Pérez",
        email: "ana@tienda.test",
      }),
    ).toBe(
      [
        "Hola, soporte de Powip. Reporto una falla desde Pau, agente IA de Powip.",
        "Reporte: A1B2C3D4 (URGENTE)",
        "Empresa: Tienda Demo",
        "Usuario: Ana Pérez (ana@tienda.test)",
        "Pantalla: /facturacion",
        "Qué falló: Al emitir la boleta sale «Error 500». No me deja facturar.",
      ].join("\n"),
    );
  });

  it("pone «No indicado» si faltan datos", () => {
    const texto = textoReporteSoporte({
      reporte: { ...reporte, urgente: false, pantalla: "", resumen: " " },
    });
    expect(texto).toContain("Reporte: A1B2C3D4\n");
    expect(texto).toContain("Empresa: No indicada");
    expect(texto).toContain("Usuario: No indicado");
    expect(texto).toContain("Pantalla: No indicada");
    expect(texto).toContain("Qué falló: No indicado");
  });

  it("devuelve un enlace wa.me con el texto codificado", () => {
    const datos = { reporte, empresa: "Tienda & Cía", usuario: "Ana", email: "" };
    const url = urlReporteSoporte(datos);
    expect(url.startsWith("https://wa.me/51923101193?text=")).toBe(true);
    expect(url).not.toContain(" ");
    expect(url).not.toContain("&C");
    expect(new URL(url).searchParams.get("text")).toBe(textoReporteSoporte(datos));
  });

  it("agrega lo que el agente vio y revisó, como máximo 8 líneas", () => {
    const evidencia = Array.from({ length: 10 }, (_, i) => `línea ${i + 1}`);
    const texto = textoReporteSoporte({ reporte: { ...reporte, evidencia } });
    expect(texto).toContain(
      "Qué falló: Al emitir la boleta sale «Error 500». No me deja facturar.\nLo que Pau vio y revisó:\n- línea 1\n",
    );
    expect(texto).toContain("- línea 8");
    expect(texto).not.toContain("- línea 9");
    expect(textoReporteSoporte({ reporte: { ...reporte, evidencia: [] } })).not.toContain(
      "vio y revisó",
    );
  });
});
