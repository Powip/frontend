import type { LeadCod } from "@/services/codService";
import { antiguedad, atajosSeguimiento, fechaHora, linkRecordatorioPago, fechaLimaISO, grupoAgenda, iniciales, linkWhatsApp, minutosParaReasignar, relativoSeguimiento, soles, tonoAntiguedad } from "../codFormat";

const AHORA = new Date("2026-12-22T21:00:00.000Z"); // 16:00 en Lima
const en = (min: number) => new Date(AHORA.getTime() + min * 60_000).toISOString();

describe("codFormat", () => {
  it("escribe la antigüedad en minutos, horas o días", () => {
    expect(antiguedad(en(-0.2), AHORA)).toBe("1 min");
    expect(antiguedad(en(-45), AHORA)).toBe("45 min");
    expect(antiguedad(en(-120), AHORA)).toBe("2 h");
    expect(antiguedad(en(-23 * 60 - 50), AHORA)).toBe("23 h");
    expect(antiguedad(en(-26 * 60), AHORA)).toBe("1 d 2 h");
  });

  it("colorea la antigüedad: <24 h, 1–2 d, 3–5 d y 6+ d", () => {
    expect([23, 24, 71, 72, 143, 144].map((h) => tonoAntiguedad(en(-h * 60), AHORA)))
      .toEqual(["ok", "ambar", "ambar", "naranja", "naranja", "rojo"]);
  });

  it("dice cuándo toca el seguimiento", () => {
    expect(relativoSeguimiento(en(-15), AHORA)).toEqual({ texto: "Vencido hace 15 min", tono: "vencido" });
    expect(relativoSeguimiento(en(-180), AHORA)).toEqual({ texto: "Vencido hace 3 h", tono: "vencido" });
    expect(relativoSeguimiento(en(-72 * 60), AHORA)).toEqual({ texto: "Vencido hace 3 d", tono: "vencido" });
    expect(relativoSeguimiento(en(10), AHORA)).toEqual({ texto: "Ahora · en 10 min", tono: "pronto" });
    expect(relativoSeguimiento(en(40), AHORA)).toEqual({ texto: "en 40 min", tono: "pronto" });
    expect(relativoSeguimiento(en(120), AHORA)).toEqual({ texto: "Hoy 18:00", tono: "luego" });
    expect(relativoSeguimiento(en(18 * 60), AHORA)).toEqual({ texto: "Mañana 10:00", tono: "luego" });
    expect(relativoSeguimiento(en(66 * 60), AHORA)).toEqual({ texto: "25/12 10:00", tono: "luego" });
  });

  it("agrupa la agenda con el día de Lima, no el de UTC", () => {
    expect(grupoAgenda(en(-1), AHORA)).toBe("vencidos");
    expect(grupoAgenda(en(7 * 60), AHORA)).toBe("hoy"); // 23:00 en Lima, ya 23/12 en UTC
    expect(grupoAgenda(en(9 * 60), AHORA)).toBe("luego");
  });

  it("cuenta los minutos que faltan para reasignar, nunca negativos", () => {
    expect(minutosParaReasignar(null, AHORA)).toBeNull();
    expect(minutosParaReasignar(en(12.4), AHORA)).toBe(13);
    expect(minutosParaReasignar(en(-5), AHORA)).toBe(0);
  });

  it("toma la fecha escrita como hora de Lima", () => {
    expect(fechaLimaISO("2026-12-23T10:30")).toBe("2026-12-23T15:30:00.000Z");
    expect(fechaLimaISO("")).toBeNull();
  });

  it("iniciales y montos", () => {
    expect(iniciales("Anthuane Díaz Soto")).toBe("AD");
    expect(iniciales("Nicol")).toBe("NI");
    expect(soles(1234.5)).toBe("S/ 1,234.50");
  });

  it("arma el WhatsApp de confirmación y no inventa número", () => {
    const lead = { numero: "ORD-1", externo: "#2001", cliente: { nombre: "Rosa Quispe", telefono: "953448082" }, items: [{ nombre: "Polo", cantidad: 2 }], total: 100 } as LeadCod;
    const url = linkWhatsApp(lead, "KUNCA")!;
    expect(url).toContain("https://wa.me/51953448082?text=");
    expect(decodeURIComponent(url)).toContain("Hola Rosa, te escribimos de KUNCA por tu pedido #2001: 2 × Polo. Total: S/ 100.00.");
    expect(linkWhatsApp({ ...lead, cliente: { ...lead.cliente, telefono: null } }, "KUNCA")).toBeNull();
  });

  it("ofrece atajos en hora de Lima y no los que ya pasaron", () => {
    const de = (tipo: "tarde" | "dia" | "pago", ahora = AHORA) => atajosSeguimiento(tipo, ahora).map((a) => `${a.nombre} → ${fechaHora(a.venceAt)}`);
    expect(de("dia")).toEqual(["Mañana 10 a. m. → 23/12 10:00", "Mañana 4 p. m. → 23/12 16:00", "Pasado mañana 10 a. m. → 24/12 10:00"]);
    expect(de("tarde")).toContain("Hoy 7 p. m. → 22/12 19:00");
    // 20:30 en Lima ya es el 23 en UTC: «mañana» sigue siendo el 23.
    const noche = new Date("2026-12-23T01:30:00.000Z");
    expect(de("pago", noche)).toEqual(["En 1 h → 22/12 21:30", "En 3 h → 22/12 23:30", "Mañana 10 a. m. → 23/12 10:00"]);
  });

  it("el recordatorio de pago dice cuánto falta", () => {
    const datos = { numero: "ORD-1", externo: "#2001", total: 189, cliente: { nombre: "Rosa Quispe", telefono: "953448082" }, items: [] };
    expect(decodeURIComponent(linkRecordatorioPago(datos, "KUNCA", 30) ?? "")).toContain("tu adelanto de S/ 30.00");
    expect(decodeURIComponent(linkRecordatorioPago(datos, "KUNCA", 0) ?? "")).toContain("la captura de tu pago");
    expect(linkRecordatorioPago({ ...datos, cliente: { nombre: "Rosa", telefono: null } }, "KUNCA", 30)).toBeNull();
  });
});
