/**
 * FEAT-40 auditoría (revisión final, M2) — con el pedido ficticio de la vista previa, encender o apagar «Entrega
 * programada» y «Referencia» cambia lo que se ve: el ficticio trae fecha de entrega y es a domicilio con referencia
 * (la «Ref» solo se imprime a domicilio).
 */
import { defaultTemplate, parse, setBlock, text } from "@/lib/order-labels/__tests__/fixtures";
import { enrichLabelOrder } from "@/lib/order-labels/enrich";
import { fullPart, renderLabel } from "@/lib/order-labels/renderer";
import { labelSize } from "@/lib/order-labels/sizes";
import type { LabelTemplate, LabelTipo } from "@/lib/order-labels/types";
import { fictitiousSampleOrder } from "../sampleOrder";

const order = enrichLabelOrder(fictitiousSampleOrder("s1"), { name: "ACME", stores: [{ id: "s1", name: "KUNCA" }] }, "");
const size = labelSize({ size: "10x15", a4_por_hoja: 4 }, []);
const html = (tipo: LabelTipo, t: LabelTemplate) => renderLabel(tipo, t, order, size, fullPart(order));

it.each<[LabelTipo, string, string, string]>([
  ["picking", "ident", "entrega", "Entrega: 20/11/26"],
  ["picking", "cliente", "referencia", "Ref: Frente al parque"],
  ["despacho", "dest", "referencia", "Ref: Frente al parque"],
])("%s · %s.%s: encenderlo o apagarlo cambia la vista previa", (tipo, block, field, line) => {
  const on = defaultTemplate(tipo);
  const off = setBlock(on, block, { fields: { [field]: false } });
  expect(html(tipo, on)).not.toBe(html(tipo, off));
  expect(text(parse(html(tipo, on)).body)).toContain(line);
  expect(text(parse(html(tipo, off)).body)).not.toContain(line);
});
