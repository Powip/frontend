import type { QuickReply, QuickReplyInput, QuickReplyScope } from "@/types/crmQuickReplies";

/** Reglas puras de «Respuestas rápidas» (CRM v16, 17.4). */
export const QUICK_REPLY_BODY_MAX = 1000;
export const QUICK_REPLIES_HINT =
  "Texto con foto, video o audio. Las del negocio las ve todo el equipo; las tuyas, solo tú.";

const KIND_LABEL: Record<string, string> = { photo: "Foto", video: "Video", audio: "Audio", pdf: "PDF" };

export function kindLabel(kind: string | null | undefined): string {
  return (kind && KIND_LABEL[kind]) || "Archivo";
}

/** Igual que el servidor: «/Envío Lima» → «envio-lima». */
export function normalizeShortcut(raw: string): string {
  return raw
    .trim()
    .replace(/^\/+/, "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 40);
}

/**
 * Chips que se muestran según lo escrito: si el mensaje empieza con «/», filtra por atajo;
 * si no, todas. Primero las del negocio (el servidor ya las ordena).
 */
export function filterReplies(replies: QuickReply[], text: string): QuickReply[] {
  const typed = text.trimStart();
  if (!typed.startsWith("/")) return replies;
  const q = normalizeShortcut(typed.split(/\s/)[0]);
  if (!q) return replies;
  return replies.filter((r) => r.shortcut.startsWith(q));
}

export function chipLabel(reply: Pick<QuickReply, "shortcut" | "scope">): string {
  return `/${reply.shortcut}${reply.scope === "mine" ? " · mía" : ""}`;
}

export interface QuickReplyDraft {
  id: string | null;
  shortcut: string;
  body: string;
  storeId: string | null;
  scope: QuickReplyScope;
  materialId: string | null;
}

export function emptyDraft(storeId: string | null, isAdmin: boolean): QuickReplyDraft {
  return { id: null, shortcut: "", body: "", storeId, scope: isAdmin ? "store" : "mine", materialId: null };
}

export function draftOf(reply: QuickReply): QuickReplyDraft {
  return {
    id: reply.id,
    shortcut: reply.shortcut,
    body: reply.body,
    storeId: reply.storeId,
    scope: reply.scope,
    materialId: reply.material?.id ?? null,
  };
}

/** Error de validación o los datos listos para guardar. */
export function inputFromDraft(draft: QuickReplyDraft, isAdmin: boolean): { error: string } | { input: QuickReplyInput } {
  const shortcut = normalizeShortcut(draft.shortcut);
  if (!shortcut) return { error: "El atajo necesita letras o números." };
  const body = draft.body.trim();
  if (!body) return { error: "Escribe el texto de la respuesta." };
  if (body.length > QUICK_REPLY_BODY_MAX) return { error: `El texto admite hasta ${QUICK_REPLY_BODY_MAX} caracteres.` };
  const scope: QuickReplyScope = isAdmin ? draft.scope : "mine";
  return { input: { shortcut, body, storeId: draft.storeId, scope, materialId: draft.materialId } };
}
