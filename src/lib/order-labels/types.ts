/**
 * FEAT-40 F2 — tipos del motor de etiquetas de pedido. Copia literal de
 * contratos.md §1 (plantilla), §5 (`LabelOrder`) y §6.1 (`LabelTemplatesResponse`), con la adenda
 * de la auditoría (`constraints-ajustes.md`, puntos 1–7), que manda sobre contratos §2–§5.
 * Si algo cambia, se cambia primero el contrato.
 *
 * Ojo: `src/lib/labels/` es el módulo (distinto) de etiquetas de producto y
 * también exporta `LabelBlock` y `LabelField`; este vive en `order-labels/`.
 */

export type LabelTipo = "picking" | "despacho";
export type HeaderMode = "tienda" | "razon" | "ambos";
export type BuiltinSize = "10x10" | "10x15" | "t80" | "a4";
/** BuiltinSize o el id (uuid) de una fila de label_paper_sizes */
export type SizeKey = BuiltinSize | string;

/** Tamaño del texto de un bloque: «Grande» (`l`, ×1.25) o «Muy grande» (`xl`, ×1.5). Sin la clave = Normal (como siempre). */
export type BlockTextSize = "l" | "xl";
export const BLOCK_TEXT_SCALE: Record<BlockTextSize, number> = { l: 1.25, xl: 1.5 };
export const isBlockTextSize = (v: unknown): v is BlockTextSize => v === "l" || v === "xl";

export interface LabelBlock {
  id: string;                       // id de bloque del catálogo del tipo (contratos §2)
  on: boolean;
  size?: BlockTextSize;             // ausente = Normal; ms-courier solo guarda "l" | "xl"
  fields: Record<string, boolean>;  // claves = campos del catálogo de ese bloque
}

export type CustomFieldType = "text" | "img" | "data";
/** Claves de contratos §4 más `entrega` y `referencia` de la adenda de la auditoría (punto 6), en ese orden */
export type DataFieldKey =
  | "numero" | "fecha" | "entrega" | "estado" | "tienda" | "canal" | "cliente" | "telefono" | "dni" | "direccion" | "referencia"
  | "distrito" | "provincia" | "departamento" | "courier" | "modalidad" | "almacen" | "guia" | "tracking"
  | "oficina" | "codigo_envio" | "metodo" | "total" | "adelanto" | "cobrar" | "items" | "unidades" | "nota" | "asesora";
export interface CustomField {
  type: CustomFieldType;
  text?: string;           // text: texto con variables {clave}
  field?: DataFieldKey;    // data: clave de contratos §4
  label?: string;          // data: título; ausente = nombre del dato; "" = sin título
  img_url?: string;        // img: URL pública del bucket (contratos §6.3)
  img_size?: "s" | "m" | "l";   // img: alto FIJO 8 / 14 / 22 mm (ancho automático, máx. 100 %): la medición no depende de que la imagen haya cargado
  style: "" | "box" | "dest";   // normal / recuadro / destacado negro (no aplica a img)
  align: "center" | "left";
  cond: "all" | "cod" | "paid"; // todos / solo por_cobrar > 0 / solo por_cobrar = 0
}

export interface TemplateConfig {
  blocks: LabelBlock[];                 // el orden del arreglo = orden de impresión
  required: Record<string, string[]>;   // solo variantes de despacho; {} en el resto
  labels: Record<string, string>;       // "bloque.clave" → texto (contratos §3)
  custom: CustomField[];                // máx. 10
  opts: { hideZero: boolean; hideEmpty: boolean; loc: "dpd" | "dpr" };
}

export interface LabelTemplate {
  id: string | null;          // null = default de POWIP sin guardar
  tipo: LabelTipo;
  courier_id: string | null;  // null = General (siempre null en picking)
  size: SizeKey;
  a4_por_hoja: 1 | 2 | 4;
  header_mode: HeaderMode;
  config: TemplateConfig;
  is_default: boolean;
  updated_at: string | null;  // ISO
}

/** Lo que se manda al guardar (PUT). */
export type LabelTemplateInput = Pick<LabelTemplate, "size" | "a4_por_hoja" | "header_mode" | "config">;

export interface LabelPaperSize {
  id: string;
  nombre: string;          // ≤ 60 caracteres
  ancho_mm: number;        // 40..210
  alto_mm: number | null;  // 30..297; null = alto automático (rollo continuo)
}

export interface LabelOrderItem {
  cantidad: number;
  nombre: string;
  variante: string | null;      // atributos unidos con " / "
  sku: string | null;           // null si vacío, "-" o "S/SKU"
  precio_lista: number;         // céntimos enteros (unitPrice × 100)
  series: { rotulo: "IMEI" | "Serie" | "IMEI/serie"; codigos: string[]; aviso: string | null } | null;
}

export interface LabelOrderMontos {     // TODOS en céntimos enteros
  productos: number;   // Σ cantidad × precio_lista
  descuento: number;
  envio: number;
  igv: number;
  total: number;       // grandTotal guardado (design §9)
  adelanto: number;    // Σ pagos PAID
  por_cobrar: number;  // max(0, total − adelanto)
}

export interface LabelOrder {
  id: string;
  numero: string;               // orderNumber
  cambio?: { tipo: "CAMBIO" | "FALTANTE" | "RECOJO" | "CANCELACION"; origen: string; entrega?: string[]; recoge?: string[] } | null; // FEAT-44: pedido vinculado; un ms-ventas viejo no lo manda
  fecha: string;                // "dd/mm/aa", created_at en America/Lima
  entrega: string | null;       // "dd/mm/aa", callbackAt (entrega programada) en America/Lima; null si no hay fecha
  estado: string;               // estado operativo (código, p. ej. "PENDIENTE"); el renderer lo rotula
  store_id: string | null;
  canal: string | null;         // código del sistema (WHATSAPP, TIENDA_FISICA…); el renderer lo rotula
  cliente: { nombre: string; telefono: string | null; dni: string | null };
  // "tienda" = retiro en la tienda del negocio (RETIRO_TIENDA, sin agencia): la dirección del cliente no es destino,
  // así que agencia, dirección, ubicación y referencia van en null.
  modalidad: "agencia" | "domicilio" | "tienda";
  agencia: string | null;       // solo si modalidad = agencia
  direccion: string | null;
  distrito: string | null;
  provincia: string | null;
  departamento: string | null;
  referencia: string | null;    // referencia de la dirección del cliente («Ref:»); vacía → null
  courier_id: string | null;
  courier: string | null;
  almacen: string | null;       // nombre del almacén de salida
  guia: string | null;          // GE-… de ms-courier
  tracking: string | null;
  oficina: string | null;
  codigo_envio: string | null;
  clave: string | null;         // solo dueño de la empresa Y regla de pago la entrega
  clave_oculta: boolean;        // dueño de la empresa, hay clave, pero el pago no la entrega
  items: LabelOrderItem[];
  unidades: number;
  montos: LabelOrderMontos;
  tax_mode: string | null;
  adelanto_metodo: string | null; // código del sistema (YAPE, MERCADO_PAGO…); el renderer lo rotula
  metodo_pago: string | null;   // ídem; sin «contra entrega»
  nota: string | null;          // customerNotes: la nota que hoy imprime la etiqueta (F0); NUNCA `notes` (nota interna)
  asesora?: string | null;     // seller_name del pedido (quien vendió); vacío → null. Opcional: un ms-ventas viejo no lo manda
}

export interface LabelTemplatesResponse {
  picking: LabelTemplate;
  despacho: { general: LabelTemplate; variants: LabelTemplate[] };  // solo de couriers activos (un courier desactivado vuelve a la General)
  couriers: { id: string; name: string }[];                         // couriers ACTIVOS de la empresa ("isActive")
  paper_sizes: LabelPaperSize[];
}
