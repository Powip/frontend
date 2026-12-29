/** «Respuestas rápidas» del chat (CRM v16, 17.4). */
export type QuickReplyScope = "store" | "mine";
export type QuickReplyMediaKind = "photo" | "video" | "audio" | "pdf";

export interface QuickReplyMaterial {
  id: string;
  kind: QuickReplyMediaKind | string;
  title: string;
}

export interface QuickReply {
  id: string;
  /** Sin «/». */
  shortcut: string;
  body: string;
  /** Null = todas las tiendas. */
  storeId: string | null;
  /** «store» = del negocio (todo el equipo); «mine» = solo yo. */
  scope: QuickReplyScope;
  ownerName: string | null;
  editable: boolean;
  material: QuickReplyMaterial | null;
  updatedAt: string;
}

export interface AttachableMaterial extends QuickReplyMaterial {
  /** Producto (ficha) del material; null = material general. */
  sheetName: string | null;
}

export interface QuickReplyInput {
  shortcut: string;
  body: string;
  storeId: string | null;
  scope: QuickReplyScope;
  materialId: string | null;
}

export type QuickReplyPatch = Partial<Omit<QuickReplyInput, "scope">>;
