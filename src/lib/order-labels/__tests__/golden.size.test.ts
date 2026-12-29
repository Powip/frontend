import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { paginateLabel } from "@/lib/order-labels/paginator";
import { fullPart, renderLabel } from "@/lib/order-labels/renderer";
import { labelSize } from "@/lib/order-labels/sizes";
import type { LabelOrder, LabelTipo } from "@/lib/order-labels/types";
import { ORD_155373, ORD_158663, ORD_158962, ORD_TIENDA, defaultTemplate, fakeMeasurer, renderOrder, setBlock, shalomVariant } from "./fixtures";

/**
 * Comparación automática «plantilla sin tamaño de texto = sale igual que antes».
 * Golden = hash del HTML que daba `main` ANTES de agregar `size` por bloque. Para regenerarlo (solo si el diseño cambia a propósito):
 * GOLDEN_UPDATE=1 npx jest src/lib/order-labels/__tests__/golden.size.test.ts
 */
const GOLDEN = join(__dirname, "golden.size.json");

const longItems = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ cantidad: (i % 3) + 1, nombre: `Chompa Ovejera Kunca Edición Limitada ${i + 1}`, variante: "Beige Claro / XL", sku: `SHOIMP-9NDOY4-BEI-XL-${i}`, precio_lista: 8900 + i, series: null }));
const LARGO: LabelOrder = {
  ...ORD_155373, numero: "ORD-1234567890", guia: "GE-202611-0248100000", tracking: "SH-99887766554433221100-LARGO", codigo_envio: "123456789012", clave: "48211234",
  cliente: { nombre: "María Fernanda del Carmen Quispe Huamán de la Cruz", telefono: "984 111 222", dni: "70123456" },
  direccion: "Av. Los Conquistadores Norte Mz. K Lt. 12-B, Urb. Las Palmeras del Inca, Dpto 302, a espaldas del colegio San Martín de Porres, cerca del grifo",
  referencia: "Casa de reja verde, tocar el timbre dos veces", distrito: "Santiago de Surco", provincia: "Lima", departamento: "Lima",
  items: longItems(15), unidades: 30, nota: "Llamar antes de despachar y confirmar la hora de entrega con la clienta por WhatsApp.",
};
const UNO: LabelOrder = { ...LARGO, numero: "ORD-1", items: longItems(1), unidades: 1 };
const ORDERS: Record<string, LabelOrder> = { ORD_158663, ORD_158962, ORD_155373, ORD_TIENDA, LARGO, UNO };
const PAPERS = [
  { id: "10x10", size: "10x10", a4_por_hoja: 4 }, { id: "10x15", size: "10x15", a4_por_hoja: 4 }, { id: "t80", size: "t80", a4_por_hoja: 4 },
  { id: "a4-1", size: "a4", a4_por_hoja: 1 }, { id: "a4-2", size: "a4", a4_por_hoja: 2 }, { id: "a4-4", size: "a4", a4_por_hoja: 4 }, { id: "propia", size: "ps-100x120", a4_por_hoja: 4 },
] as const;
const PAPER_SIZES = [{ id: "ps-100x120", nombre: "Rollo 10 × 12", ancho_mm: 100, alto_mm: 120 }];
const sha = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

function build(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [oname, o] of Object.entries(ORDERS)) {
    const ro = renderOrder(o);
    for (const p of PAPERS) {
      const size = labelSize({ size: p.size, a4_por_hoja: p.a4_por_hoja }, PAPER_SIZES);
      for (const tipo of ["picking", "despacho"] as LabelTipo[]) {
        const tpls = { base: defaultTemplate(tipo, { size: p.size, a4_por_hoja: p.a4_por_hoja }) } as Record<string, ReturnType<typeof defaultTemplate>>;
        if (tipo === "despacho") tpls.variante = setBlock(shalomVariant({ size: p.size, a4_por_hoja: p.a4_por_hoja }), "cobro", { on: true });
        for (const [tname, t] of Object.entries(tpls)) {
          out[`${oname}|${p.id}|${tipo}|${tname}|full`] = sha(renderLabel(tipo, t, ro, size, fullPart(ro)));
          const pag = paginateLabel(tipo, t, ro, size, fakeMeasurer(8));
          out[`${oname}|${p.id}|${tipo}|${tname}|pag`] = sha(`${pag.overflow}|${pag.pages.join("\u0001")}`);
        }
      }
    }
  }
  return out;
}

it("sin tamaño de texto, todas las etiquetas salen idénticas a main (hash del HTML)", () => {
  const now = build();
  if (process.env.GOLDEN_UPDATE === "1" || !existsSync(GOLDEN)) {
    writeFileSync(GOLDEN, `${JSON.stringify(now, null, 1)}\n`);
    return;
  }
  const golden = JSON.parse(readFileSync(GOLDEN, "utf8")) as Record<string, string>;
  expect(Object.keys(now).sort()).toEqual(Object.keys(golden).sort());
  const diff = Object.keys(golden).filter((k) => golden[k] !== now[k]);
  expect(diff).toEqual([]);
});
