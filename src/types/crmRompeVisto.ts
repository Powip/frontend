/** «Rompe visto» (v16, 17.3): hasta 3 descuentos para el cliente que deja el precio en visto. */
export type RvSender = "seller" | "auto" | "suggest";
export type RvPhase = "replied" | "done" | "paused" | "scheduled" | "due" | "late";

export interface RvMaterial {
  id: string;
  kind: string;
  title: string;
}

export interface RvAttachable extends RvMaterial {
  sheetName: string | null;
}

export interface RvStep {
  position: number;
  afterHours: number;
  price: number;
  minPrice: number | null;
  freeShipping: boolean;
  giftProductId: string | null;
  giftName: string | null;
  validHours: number;
  material: RvMaterial | null;
  message: string;
  offer: string;
  outsideWindow: boolean;
}

export interface RvConfig {
  id: string | null;
  storeProductId: string;
  productId: string;
  active: boolean;
  sender: RvSender;
  canEditMessage: boolean;
  canEditMedia: boolean;
  canLowerPrice: boolean;
  steps: RvStep[];
  updatedByName: string | null;
}

export interface RvStepInput {
  afterHours: number;
  price: number;
  minPrice?: number | null;
  freeShipping?: boolean;
  giftProductId?: string | null;
  validHours: number;
  materialId?: string | null;
  message: string;
}

export interface RvConfigInput {
  active: boolean;
  sender: RvSender;
  canEditMessage: boolean;
  canEditMedia: boolean;
  canLowerPrice: boolean;
  steps: RvStepInput[];
}

export interface RvChat {
  id: string;
  storeProductId: string;
  productName: string;
  phase: RvPhase;
  paused: boolean;
  sentCount: number;
  totalSteps: number;
  nextIndex: number | null;
  dueAt: string | null;
  lateMinutes: number;
  baseAt: string;
  sender: RvSender;
  canEditMessage: boolean;
  canEditMedia: boolean;
  canLowerPrice: boolean;
  steps: RvStep[];
  log: Array<{ position: number; price: number; byName: string | null; sentAt: string }>;
  myVersion: { message: string; material: RvMaterial | null } | null;
  nextMessage: string | null;
  nextTemplate: string | null;
  /** La ventana de 24 h del chat está cerrada ahora. */
  windowClosed: boolean;
}

export interface RvConversation {
  candidates: Array<{ storeProductId: string; productName: string; suggested: boolean }>;
  chat: RvChat | null;
}

export interface RvSendInput {
  price?: number;
  message?: string;
  materialId?: string | null;
  saveAsMine?: boolean;
}

export interface RvRow {
  conversationId: string;
  customerName: string | null;
  storeId: string | null;
  productName: string;
  position: number;
  totalSteps: number;
  offer: string;
  material: RvMaterial | null;
  mine: boolean;
  phase: RvPhase;
  dueAt: string | null;
  lateMinutes: number;
  assignedUserId: string | null;
  assignedUserName: string | null;
  sender: RvSender;
}

export interface RvList {
  rows: RvRow[];
  kpis: { dueNow: number; scheduled: number; late: number; sent: number; replied: number };
  myVersions: Array<{ storeProductId: string; productName: string; position: number; message: string; material: RvMaterial | null }>;
}
