/**
 * Frontera de seguridad del renderer (picking y despacho): todo texto que viene del pedido, de la sesión o de la
 * plantilla sale escapado. Un test por tabla con `<img src=x onerror=1>` en cada campo de texto, con todos los
 * bloques y campos encendidos, sin «ocultar vacíos» ni «ocultar ceros» y el encabezado en «ambos» (así salen el
 * nombre de la tienda, la razón social y el RUC en los dos tipos).
 */
import type { LabelCompanyContext } from "@/lib/order-labels/enrich";
import { fullPart, renderLabel } from "@/lib/order-labels/renderer";
import { labelSize } from "@/lib/order-labels/sizes";
import { DEFAULT_TITLES } from "@/lib/order-labels/titles";
import type { LabelOrder, LabelOrderItem, LabelTemplate, LabelTipo } from "@/lib/order-labels/types";
import { COMPANY, ORD_155373, ORD_158663, ORD_158962, defaultTemplate, parse, renderOrder, text, withConfig } from "./fixtures";

const P = "<img src=x onerror=1>";
const INJECTED = "img[onerror], script";
const TIPOS: LabelTipo[] = ["picking", "despacho"];
const size = labelSize({ size: "10x15", a4_por_hoja: 4 }, []);

/** Todos los bloques y campos encendidos, `hideEmpty` y `hideZero` apagados, encabezado «ambos». */
function allOn(tipo: LabelTipo, labels: Record<string, string> = {}): LabelTemplate {
  const base = defaultTemplate(tipo, { header_mode: "ambos" });
  return withConfig(base, {
    blocks: base.config.blocks.map((b) => ({ ...b, on: true, fields: Object.fromEntries(Object.keys(b.fields).map((k) => [k, true])) })),
    labels,
    opts: { hideZero: false, hideEmpty: false, loc: "dpd" },
  });
}

const render = (tipo: LabelTipo, order: LabelOrder, company: LabelCompanyContext = COMPANY, labels?: Record<string, string>): Document => {
  const ro = renderOrder(order, company);
  return parse(renderLabel(tipo, allOn(tipo, labels), ro, size, fullPart(ro)));
};

/** En qué tipo de etiqueta se imprime el dato (para afirmar que salió como texto). `[]` = no se imprime en ninguno. */
type Shows = LabelTipo[];
const BOTH: Shows = ["picking", "despacho"];
const PICKING: Shows = ["picking"];
const DESPACHO: Shows = ["despacho"];
const NONE: Shows = [];

interface Case { name: string; order: LabelOrder; company?: LabelCompanyContext; shows: Shows; expected?: string }

const o = ORD_158663; // recojo en agencia, con clave visible, por cobrar y adelanto: imprime casi todo
const item0 = o.items[0];
const withItem = (patch: Partial<LabelOrderItem>): LabelOrder => ({ ...o, items: [{ ...item0, ...patch }, ...o.items.slice(1)] });
const storeNamed = (id: string, name: string): LabelCompanyContext => ({ ...COMPANY, stores: COMPANY.stores!.map((s) => (s.id === id ? { ...s, name } : s)) });

const ORDER_CASES: Case[] = [
  { name: "id", order: { ...o, id: P }, shows: NONE },
  { name: "numero", order: { ...o, numero: P }, shows: BOTH },
  { name: "fecha", order: { ...o, fecha: P }, shows: PICKING },
  { name: "entrega", order: { ...o, entrega: P }, shows: PICKING },
  { name: "estado (código desconocido)", order: { ...o, estado: P }, shows: PICKING },
  { name: "store_id", order: { ...o, store_id: P }, shows: NONE },
  { name: "canal", order: { ...o, canal: P }, shows: PICKING },
  { name: "cliente.nombre", order: { ...o, cliente: { ...o.cliente, nombre: P } }, shows: BOTH },
  { name: "cliente.telefono", order: { ...o, cliente: { ...o.cliente, telefono: P } }, shows: BOTH },
  { name: "cliente.dni", order: { ...o, cliente: { ...o.cliente, dni: P } }, shows: BOTH },
  { name: "modalidad (valor fuera del enum)", order: { ...o, modalidad: P as LabelOrder["modalidad"] }, shows: NONE },
  { name: "agencia", order: { ...o, agencia: P }, shows: BOTH },
  { name: "direccion", order: { ...o, modalidad: "domicilio", direccion: P }, shows: BOTH },
  { name: "distrito", order: { ...o, distrito: P }, shows: BOTH },
  { name: "provincia", order: { ...o, provincia: P }, shows: BOTH },
  { name: "departamento", order: { ...o, departamento: P }, shows: BOTH },
  { name: "referencia (a domicilio)", order: { ...o, modalidad: "domicilio", direccion: "Av. Otra 1", referencia: P }, shows: BOTH },
  { name: "courier_id", order: { ...o, courier_id: P }, shows: NONE },
  { name: "courier", order: { ...o, courier: P }, shows: BOTH },
  { name: "almacen", order: { ...o, almacen: P }, shows: PICKING },
  { name: "guia", order: { ...o, guia: P }, shows: DESPACHO },
  { name: "tracking", order: { ...o, tracking: P }, shows: BOTH },
  { name: "oficina", order: { ...o, oficina: P }, shows: BOTH },
  { name: "codigo_envio", order: { ...o, codigo_envio: P }, shows: BOTH },
  { name: "clave", order: { ...o, clave: P }, shows: BOTH },
  { name: "tax_mode", order: { ...o, tax_mode: P }, shows: NONE },
  { name: "adelanto_metodo", order: { ...o, adelanto_metodo: P }, shows: PICKING },
  { name: "adelanto_metodo (pedido pagado: banda en mayúsculas)", order: { ...ORD_155373, adelanto_metodo: P }, shows: BOTH, expected: P.toUpperCase() },
  { name: "metodo_pago (sale en mayúsculas)", order: { ...o, metodo_pago: P }, shows: BOTH, expected: P.toUpperCase() },
  { name: "nota", order: { ...o, nota: P }, shows: PICKING },
  // items[] (despacho solo imprime cuántos son)
  { name: "items[].nombre", order: withItem({ nombre: P }), shows: PICKING },
  { name: "items[].variante", order: withItem({ variante: P }), shows: PICKING },
  { name: "items[].sku", order: withItem({ sku: P }), shows: PICKING },
  { name: "items[].series.codigos", order: withItem({ series: { rotulo: "IMEI", codigos: ["356938035643809", P], aviso: null } }), shows: PICKING },
  { name: "items[].series.aviso", order: withItem({ series: { rotulo: "IMEI", codigos: [], aviso: P } }), shows: PICKING },
  { name: "items[].series.rotulo (valor fuera del enum)", order: withItem({ series: { rotulo: P as "IMEI", codigos: ["356938035643809"], aviso: null } }), shows: PICKING },
  // Empresa y tienda de la sesión
  { name: "nombre de la tienda (con logo)", order: o, company: storeNamed("s-kunca", P), shows: BOTH },
  { name: "nombre de la tienda (sin logo: iniciales)", order: ORD_158962, company: storeNamed("s-kcweb", P), shows: BOTH },
  { name: "razón social", order: o, company: { ...COMPANY, name: P }, shows: BOTH },
  { name: "RUC", order: o, company: { ...COMPANY, cuit: P }, shows: BOTH },
  { name: "dirección de la empresa", order: o, company: { ...COMPANY, billingAddress: P }, shows: DESPACHO },
  { name: "teléfono de la empresa", order: o, company: { ...COMPANY, phone: P }, shows: DESPACHO },
];

const rows = TIPOS.flatMap((tipo) => ORDER_CASES.map((c) => ({ tipo, ...c })));

describe("datos del pedido, de los productos y de la sesión", () => {
  it.each(rows)("$tipo · $name: no inyecta HTML", ({ tipo, order, company }) => {
    expect(render(tipo, order, company).querySelector(INJECTED)).toBeNull();
  });

  it.each(rows.filter((r) => r.shows.includes(r.tipo)))("$tipo · $name: sale tal cual, como texto", ({ tipo, order, company, expected }) => {
    expect(text(render(tipo, order, company).body)).toContain(expected ?? P);
  });
});

/**
 * Cada título como título de plantilla. Algunos se excluyen entre sí (por cobrar / pagado, agencia / dirección,
 * oficina repetida con la agencia), así que se renderizan los tres pedidos de ejemplo y el título tiene que salir
 * en al menos uno.
 */
describe("títulos de la plantilla (cada clave de DEFAULT_TITLES)", () => {
  const titleRows = TIPOS.flatMap((tipo) => Object.keys(DEFAULT_TITLES[tipo]).map((key) => ({ tipo, key })));
  const renders = (tipo: LabelTipo, key: string) => [ORD_158663, ORD_155373, ORD_158962].map((order) => render(tipo, order, COMPANY, { [key]: P }));

  it.each(titleRows)("$tipo · $key: no inyecta HTML y sale como texto", ({ tipo, key }) => {
    const docs = renders(tipo, key);
    expect(docs.map((doc) => doc.querySelector(INJECTED))).toEqual([null, null, null]);
    expect(docs.some((doc) => text(doc.body).includes(P))).toBe(true);
  });
});
