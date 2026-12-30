// CRM v19 (caps. 35, 36, 38, 41, 42, 44 y 47): tipos de ms-crm /crm/sale-product y vecinos.

import type { Message } from "./crm";

export type CompletenessKey = "guion" | "objeciones" | "manual" | "material" | "ficha" | "seguimiento" | "venta";

export interface CompletenessRow {
  productId: string;
  percent: number;
  tone: "green" | "amber" | "red";
  missing: CompletenessKey[];
  detail: {
    venta: "Activo" | "Apagado";
    guion: "Propio" | "Hereda";
    objeciones: number;
    manual: { done: number; need: number };
    material: number;
    ficha: string;
    seguimiento: string;
  };
}

export interface ProductManual {
  howToUse: string;
  composition: string;
  care: string;
  sizeGuide: string;
  warnings: string;
  hasSizes: boolean;
  complete: boolean;
  updatedByName: string | null;
  updatedAt: string | null;
}

export type ProductManualInput = Partial<Pick<ProductManual, "howToUse" | "composition" | "care" | "sizeGuide" | "warnings" | "hasSizes">>;

export interface ProductObjection {
  id: string;
  title: string;
  answer: string;
  topic: string | null;
  assetId: string | null;
  uses30d: number;
  wonRate: number | null;
  stats: string;
}

export interface ProductObjections {
  own: ProductObjection[];
  general: ProductObjection[];
}

export interface ProductObjectionInput {
  id?: string;
  title: string;
  answer: string;
  topic?: string | null;
  assetId?: string | null;
}

export interface SequenceRule {
  ruleId: string;
  name: string;
  stageName: string | null;
  waitMinutes: number;
  active: boolean;
  message: string;
  override: string;
}

export interface ProductSequence {
  rules: SequenceRule[];
  label: string;
  postsaleHowToUse: boolean;
  postsaleStatus: "Listo" | "Falta manual";
}

export interface ByProductRow {
  productId: string;
  name: string | null;
  imageUrl: string | null;
  rompeVisto: { active: boolean; sender: string | null; chips: string[] };
  sequence: string;
  postsale: { on: boolean; status: "Listo" | "Falta manual" };
}

export type QuickType = "texto" | "imagenes" | "videos" | "audios";
export type QuickTab = "todo" | QuickType;

export interface QuickItem {
  id: string;
  folder: string;
  type: QuickType;
  title: string;
  subtitle: string;
  body: string | null;
  mediaUrl: string | null;
  thumbUrl: string | null;
  wonRate: number | null;
  /** pack: promo de pack de Core del producto (cap. 38.3), con la foto del producto. */
  origin: "objection" | "material" | "shortcut" | "pack";
  closes: string | null;
}

export interface QuickPanel {
  productId: string | null;
  chatProductId: string | null;
  product: { productId: string; name: string | null; imageUrl: string | null } | null;
  products: Array<{ productId: string; name: string | null; imageUrl: string | null }>;
  detectedObjectionId: string | null;
  counts: Record<QuickTab, number>;
  folders: Array<{ key: string; label: string; items: QuickItem[] }>;
}

export interface AutoStagesConfig {
  on: boolean;
  interesado: boolean;
  cotizado: boolean;
  link: boolean;
  pensando: boolean;
  pensando_hours: number;
  count_phone_messages: boolean;
  lastStale?: { at: string; count: number } | null;
}

export type ComplaintReason = "danado" | "otro_producto" | "demora" | "cobro" | "atencion" | "otro";
export type ComplaintResolution = "cambio" | "devolucion" | "saldo" | "conforme" | "otro";

export const COMPLAINT_REASONS: Record<ComplaintReason, string> = {
  danado: "Llegó dañado o con falla",
  otro_producto: "Llegó otro producto o talla",
  demora: "Demora en la entrega",
  cobro: "Cobro mal hecho",
  atencion: "Atención de la vendedora o del courier",
  otro: "Otro",
};

export const COMPLAINT_RESOLUTIONS: Record<ComplaintResolution, string> = {
  cambio: "Se cambió el producto",
  devolucion: "Se devolvió el dinero",
  saldo: "Saldo a favor",
  conforme: "Se explicó y quedó conforme",
  otro: "Otro",
};

export interface Complaint {
  id: string;
  conversationId: string;
  orderId: string | null;
  reason: ComplaintReason;
  reasonLabel: string;
  detail: string;
  status: "open" | "resolved";
  chip: string;
  resolution: ComplaintResolution | null;
  resolutionLabel: string | null;
  resolutionNote: string | null;
  createdByName: string | null;
  createdAt: string;
  resolvedByName: string | null;
  resolvedAt: string | null;
  /** Fotos del chat adjuntas al registrar (cap. 44). Ausente en respuestas de un ms-crm anterior. */
  photos?: Message[];
}

export type SaleRole = "admin" | "supervisor" | "agent";

export interface SalePermissions {
  role: SaleRole;
  permissions: Array<{ key: string; label: string }>;
  matrix: Record<"supervisor" | "agent", Record<string, boolean>>;
}

/** Anuncio que ya trajo chats, con el producto que le asignó Publicidad (solo lectura). */
export interface AdLink {
  adId: string;
  headline: string | null;
  productId: string;
  storeId: string | null;
}
