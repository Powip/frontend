import axiosAuth from "@/lib/axiosAuth";
import { API } from "@/lib/api";
import type {
  Material,
  MaterialInput,
  MaterialUpdate,
  Objection,
  ObjectionInput,
  ObjectionStats,
  ObjectionUpdate,
  Script,
  ScriptInput,
  ScriptOverrideInput,
  ScriptPlaybookInput,
  ScriptReads,
  Sheet,
  SheetInput,
  SheetUpdate,
  UploadMaterialInput,
} from "@/types/crmContent";
import type { Message } from "@/types/crm";

const BASE = `${API.crm}/crm`;
const enc = encodeURIComponent;

// --- Guion ---

export async function getScript(storeId?: string | null): Promise<Script> {
  const url = `${BASE}/content/script`;
  return (await (storeId ? axiosAuth.get<Script>(url, { params: { storeId } }) : axiosAuth.get<Script>(url))).data;
}

/** Solo administrador. Sube la versión. */
export async function saveScript(input: ScriptInput): Promise<Script> {
  return (await axiosAuth.put<Script>(`${BASE}/content/script`, input)).data;
}

/** Solo administrador: temperatura y reglas de cierre (no cambia la versión del guion). */
/** Pasos propios de una categoría o producto; vacíos vuelven a heredar. */
export async function saveScriptOverride(input: ScriptOverrideInput): Promise<Script> {
  return (await axiosAuth.put<Script>(`${BASE}/content/script/override`, input)).data;
}

export async function saveScriptPlaybook(input: ScriptPlaybookInput): Promise<Script> {
  return (await axiosAuth.patch<Script>(`${BASE}/content/script/playbook`, input)).data;
}

export async function markScriptRead(): Promise<Script> {
  return (await axiosAuth.post<Script>(`${BASE}/content/script/read`)).data;
}

/** Solo administrador. */
export async function getScriptReads(): Promise<ScriptReads> {
  return (await axiosAuth.get<ScriptReads>(`${BASE}/content/script/reads`)).data;
}

// --- Objeciones ---

export async function listObjections(): Promise<Objection[]> {
  return (await axiosAuth.get<{ items: Objection[] }>(`${BASE}/content/objections`)).data.items;
}

export async function createObjection(input: ObjectionInput): Promise<Objection> {
  return (await axiosAuth.post<Objection>(`${BASE}/content/objections`, input)).data;
}

/**
 * «Enseñarle la respuesta a Pau»: cualquier usuario puede proponer. Queda
 * inactiva hasta que un administrador la apruebe (si propone un administrador,
 * queda activa de inmediato).
 */
export async function proposeObjection(input: ObjectionInput): Promise<Objection> {
  return (await axiosAuth.post<Objection>(`${BASE}/content/objections/propose`, input)).data;
}

export async function updateObjection(id: string, input: ObjectionUpdate): Promise<Objection> {
  return (await axiosAuth.patch<Objection>(`${BASE}/content/objections/${enc(id)}`, input)).data;
}

export async function deleteObjection(id: string): Promise<void> {
  await axiosAuth.delete(`${BASE}/content/objections/${enc(id)}`);
}

/** Registra que la vendedora usó esa respuesta en ese chat. */
export async function registerObjectionUse(
  conversationId: string,
  objectionId: string,
): Promise<void> {
  await axiosAuth.post(`${BASE}/conversations/${enc(conversationId)}/objections`, { objectionId });
}

/** Solo administrador. */
export async function getObjectionStats(days = 30): Promise<ObjectionStats> {
  return (
    await axiosAuth.get<ObjectionStats>(`${BASE}/content/objections/stats`, { params: { days } })
  ).data;
}

// --- Fichas ---

export async function listSheets(search?: string): Promise<Sheet[]> {
  const q = search?.trim();
  return (
    await axiosAuth.get<{ items: Sheet[] }>(`${BASE}/content/sheets`, {
      params: q ? { search: q } : undefined,
    })
  ).data.items;
}

export async function createSheet(input: SheetInput): Promise<Sheet> {
  return (await axiosAuth.post<Sheet>(`${BASE}/content/sheets`, input)).data;
}

export async function updateSheet(id: string, input: SheetUpdate): Promise<Sheet> {
  return (await axiosAuth.patch<Sheet>(`${BASE}/content/sheets/${enc(id)}`, input)).data;
}

export async function deleteSheet(id: string): Promise<void> {
  await axiosAuth.delete(`${BASE}/content/sheets/${enc(id)}`);
}

// --- Material ---

/** `general` = material del negocio sin producto. */
export async function listMaterials(sheetId: string): Promise<Material[]> {
  return (
    await axiosAuth.get<{ items: Material[] }>(`${BASE}/content/materials`, {
      params: { sheetId },
    })
  ).data.items;
}

export async function createMaterial(input: MaterialInput): Promise<Material & { status?: "published" | "pending" }> {
  return (await axiosAuth.post<Material>(`${BASE}/content/materials`, input)).data;
}

export async function updateMaterial(id: string, input: MaterialUpdate): Promise<Material & { status?: "published" | "pending" }> {
  return (await axiosAuth.patch<Material>(`${BASE}/content/materials/${enc(id)}`, input)).data;
}

export async function deleteMaterial(id: string): Promise<void> {
  await axiosAuth.delete(`${BASE}/content/materials/${enc(id)}`);
}

/** Sube un archivo desde la PC (foto, video MP4, audio o PDF, hasta 16 MB) y lo guarda como material. */
export async function uploadMaterialFile(input: UploadMaterialInput): Promise<Material & { status?: "published" | "pending" }> {
  const form = new FormData();
  form.append("file", input.file);
  if (input.sheetId) form.append("sheetId", input.sheetId);
  if (input.payment) form.append("payment", "true");
  if (input.kind) form.append("kind", input.kind);
  if (input.title?.trim()) form.append("title", input.title.trim());
  return (await axiosAuth.post<Material & { status?: "published" | "pending" }>(`${BASE}/content/materials/upload`, form)).data;
}

/** Envía al cliente un material (archivo o enlace) o una foto del catálogo de la ficha. */
export async function sendMaterialToChat(
  conversationId: string,
  input: { materialId?: string; sheetId?: string; catalogPhotoUrl?: string; caption?: string },
): Promise<Message> {
  const url = `${BASE}/conversations/${enc(conversationId)}/messages/material`;
  return (await axiosAuth.post<Message>(url, input)).data;
}

export { crmError as crmContentError } from "@/services/crmService";

// --- Testimonio guardado desde una foto del chat (mockup 152) ---

export interface ChatTestimonyMark {
  messageId: string;
  materialId: string;
  status: "published" | "pending";
}

/** Fotos de esta conversación que ya son testimonio (guardado o por aprobar). */
export async function listChatTestimonies(conversationId: string): Promise<ChatTestimonyMark[]> {
  const { data } = await axiosAuth.get<{ items: ChatTestimonyMark[] }>(
    `${BASE}/conversations/${enc(conversationId)}/testimonies`,
  );
  return data.items;
}

/** Copia la foto del cliente al CRM y crea el testimonio. La vendedora lo deja por aprobar. */
export async function saveChatTestimony(
  conversationId: string,
  messageId: string,
  input: { sheetId: string; title: string },
): Promise<Material & { status?: "published" | "pending" }> {
  const url = `${BASE}/conversations/${enc(conversationId)}/messages/${enc(messageId)}/testimony`;
  return (await axiosAuth.post<Material & { status?: "published" | "pending" }>(url, input)).data;
}
