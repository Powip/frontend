/**
 * Tests: fechas del superadmin en hora de Lima.
 */
import { addDays, diasEntre, haceTexto, horaLima, limaDay, limaMonth, monthLabel, monthName, previousMonth } from "../fechas";

it("un instante UTC se lleva al día de Lima", () => {
  expect(limaDay("2026-12-01T04:59:00Z")).toBe("2026-11-30");
  expect(limaDay("2026-12-01T05:00:00Z")).toBe("2026-12-01");
  expect(limaMonth("2026-12-01T03:00:00Z")).toBe("2026-11");
});

it("una fecha sin zona ya es de Lima", () => {
  expect(limaDay("2026-11-28T23:30:00")).toBe("2026-11-28");
  expect(limaDay("2026-11-28")).toBe("2026-11-28");
});

it("rótulos y aritmética de meses y días", () => {
  expect(monthLabel("2026-11")).toBe("noviembre 2026");
  expect(monthName("2026-11")).toBe("noviembre");
  expect(previousMonth("2026-01")).toBe("2025-12");
  expect(previousMonth("2026-12")).toBe("2026-11");
  expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
});

it("hace cuánto, en palabras", () => {
  const now = new Date("2026-12-02T15:00:00Z");
  expect(haceTexto(null, now)).toBe("nunca");
  expect(haceTexto("2026-12-02T14:50:00Z", now)).toBe("hace 10 min");
  expect(haceTexto("2026-12-02T13:00:00Z", now)).toBe("hace 2 h");
  expect(haceTexto("2026-12-01T15:00:00Z", now)).toBe("hace 1 día");
  expect(haceTexto("2026-11-22T15:00:00Z", now)).toBe("hace 10 días");
  expect(haceTexto("2026-07-01T15:00:00Z", now)).toBe("hace 5 meses");
  expect(haceTexto("2024-11-01T15:00:00Z", now)).toBe("hace 2 años");
});

it("la hora se muestra en Lima", () => {
  expect(horaLima(new Date("2026-12-02T19:32:00Z"))).toBe("14:32");
});

it("diasEntre cuenta días enteros entre dos días de Lima, con signo", () => {
  expect(diasEntre("2026-12-10", "2026-12-25")).toBe(15);
  expect(diasEntre("2026-12-25", "2026-12-25")).toBe(0);
  expect(diasEntre("2026-12-25", "2026-12-10")).toBe(-15);
  // Cruza el fin de año y un bisiesto sin perder ni ganar un día.
  expect(diasEntre("2026-12-31", "2027-01-01")).toBe(1);
  expect(diasEntre("2028-02-28", "2028-03-01")).toBe(2);
});
