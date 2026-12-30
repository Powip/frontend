// Contrato de ms-crm para guion, objeciones y fichas de venta.

export interface ScriptStep {
  name: string;
  /** Admite `{nombre}`: primer nombre del contacto. */
  message: string;
  question: string;
  /** CRM v19 (cap. 40): indicación para la vendedora. Nunca va en el mensaje ni la envía Pau. */
  sellerNote?: string;
}

export type TemperatureKey = "caliente" | "tibio" | "frio";

/** Señal del cliente y jugada que toca. */
export interface ScriptTemperature {
  key: TemperatureKey;
  signal: string;
  play: string;
}

export interface ScriptClosingRules {
  /** HH:mm, hora de Lima: antes se ofrece «despacho hoy». */
  cutoffTime: string;
  /** «Últimas unidades» solo con este stock o menos. */
  lastUnits: number;
  /** Responder al instante a quien llega por un anuncio. */
  instantReply: boolean;
  /** Promo del día, la misma para todas las vendedoras. */
  promo: string;
  /** Día de Lima (YYYY-MM-DD) en que se guardó: vence ese día a las 23:59. */
  promoDate?: string | null;
}

export interface ScriptPlaybookInput {
  temperature?: ScriptTemperature[];
  closingRules?: ScriptClosingRules;
}

export interface Script {
  steps: ScriptStep[];
  temperature: ScriptTemperature[];
  closingRules: ScriptClosingRules;
  /** Promo vigente hoy; vacía si no hay o ya venció. */
  activePromo?: string;
  /** 0 y sin pasos = aún no hay guion. */
  version: number;
  note: string | null;
  updatedAt: string | null;
  updatedByName: string | null;
  myReadVersion: number;
  /** Tienda pedida (`null` = guion general de la empresa). */
  storeId?: string | null;
  /** La tienda no tiene pasos propios: usa los de la empresa. */
  inheritsGeneral?: boolean;
  /** Nadie escribió pasos: rige la metodología POWIP. */
  isMethodology?: boolean;
  /** Pasos propios por categoría (`cat:<tienda>:<categoría>`) o producto (`prod:<ficha>`); clave = índice del paso. */
  overrides?: Record<string, Record<string, ScriptStepOverride>>;
}

/** Texto propio de un paso; vacío = hereda. */
export interface ScriptStepOverride {
  message: string;
  question: string;
}

export interface ScriptInput {
  steps: ScriptStep[];
  note?: string;
  /** Guion general de esta tienda; sin tienda, el de la empresa. */
  storeId?: string;
}

export interface ScriptOverrideInput {
  key: string;
  steps: Array<{ index: number; message: string; question: string }>;
}

export interface ScriptRead {
  userId: string;
  userName: string;
  readVersion: number;
  readAt: string | null;
  upToDate: boolean;
}

export interface ScriptReads {
  version: number;
  items: ScriptRead[];
}

export interface Objection {
  id: string;
  name: string;
  response: string;
  position: number;
  active: boolean;
  createdAt: string;
  /** Quien la propuso desde un chat (no nulo = propuesta; inactiva hasta que un administrador la apruebe). */
  proposedByName: string | null;
  /** CRM v19 (U.9): producto del Core. Null = «General de la tienda». */
  productId?: string | null;
  /** CRM v19 (cap. 38/39): carpeta del panel de respuestas. */
  topic?: string | null;
}

export interface ObjectionInput {
  name: string;
  response: string;
  /** Vacío = «General de la tienda». */
  productId?: string;
  /** Vacío = sin tema. */
  topic?: string;
}

export interface ObjectionUpdate {
  name?: string;
  response?: string;
  active?: boolean;
  position?: number;
  /** Vacío = «General de la tienda». */
  productId?: string;
  topic?: string;
}

export interface ObjectionStat {
  objectionId: string;
  name: string;
  uses: number;
  conversations: number;
  won: number;
  byUser: { userId: string; userName: string; uses: number }[];
}

export interface ObjectionStats {
  days: number;
  total: number;
  items: ObjectionStat[];
}

export type MaterialKind = "photo" | "video" | "audio" | "pdf" | "link";

export interface Material {
  id: string;
  sheetId: string | null;
  kind: MaterialKind;
  title: string;
  url: string;
  position: number;
  /** Método de pago del negocio (Yape, cuenta bancaria…). */
  payment?: boolean;
  /** Foto guardada en el CRM (desde el chat): `url` es un enlace firmado que vence. */
  storedMedia?: boolean;
  /** Mensaje del chat del que salió el testimonio. */
  sourceMessageId?: string | null;
  /** Quién lo agregó o propuso (id de usuario): la vendedora solo cambia o quita lo suyo. */
  addedById?: string | null;
}

export interface MaterialInput {
  sheetId?: string;
  payment?: boolean;
  kind: MaterialKind;
  title: string;
  url: string;
}

export interface MaterialUpdate {
  kind?: MaterialKind;
  title?: string;
  url?: string;
  position?: number;
}

export interface Sheet {
  id: string;
  name: string;
  price: string | null;
  /** Producto del Core vinculado (precios y stock en vivo). */
  coreProductId?: string | null;
  forWhom: string;
  highlights: string;
  alternatives: string;
  complements: string;
  /** Ofertas y packs reales del producto; Pau no ofrece otros. */
  offers?: string;
  category?: string | null;
  storeId?: string | null;
  active: boolean;
  materials: Material[];
  /** Fotos del catálogo de Powip del producto vinculado (las mismas que usa POWIP Live). */
  catalogPhotos?: CatalogPhoto[];
  updatedAt: string;
}

/** Foto del catálogo de Powip: se envía tal cual desde el chat, no se copia al CRM. */
export interface CatalogPhoto {
  id: string | null;
  url: string;
}

/** Tipo de archivo subido desde la PC; `sizes` = tabla de tallas (foto o PDF). */
export type UploadMaterialKind = "photo" | "video" | "audio" | "pdf" | "sizes";

export interface UploadMaterialInput {
  file: File;
  sheetId?: string;
  payment?: boolean;
  kind?: UploadMaterialKind;
  title?: string;
}

export interface SheetInput {
  name: string;
  price?: string;
  /** Vacío quita el vínculo con el Core. */
  coreProductId?: string;
  forWhom?: string;
  highlights?: string;
  alternatives?: string;
  complements?: string;
  offers?: string;
}

export type SheetUpdate = Partial<SheetInput> & { active?: boolean };
