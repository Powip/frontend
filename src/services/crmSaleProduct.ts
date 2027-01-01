import axiosAuth from "@/lib/axiosAuth";
import { API } from "@/lib/api";
import type {
  AutoStagesConfig,
  ByProductRow,
  Complaint,
  ComplaintReason,
  ComplaintResolution,
  CompletenessRow,
  ProductManual,
  ProductManualInput,
  ProductObjectionInput,
  ProductObjections,
  ProductSequence,
  QuickPanel,
  QuickTab,
  SalePermissions,
} from "@/types/crmSaleProduct";

const SP = `${API.crm}/crm/sale-product`;
const enc = encodeURIComponent;

export async function getCompleteness(storeId: string): Promise<CompletenessRow[]> {
  const data = (await axiosAuth.get<CompletenessRow[]>(`${SP}/completeness`, { params: { storeId } })).data;
  return Array.isArray(data) ? data : [];
}

export async function getByProduct(storeId: string): Promise<ByProductRow[]> {
  const data = (await axiosAuth.get<ByProductRow[]>(`${SP}/by-product`, { params: { storeId } })).data;
  return Array.isArray(data) ? data : [];
}

export async function getTriggers(productId: string, storeId: string): Promise<{ keywords: string[] }> {
  return (await axiosAuth.get<{ keywords: string[] }>(`${SP}/${enc(productId)}/triggers`, { params: { storeId } })).data;
}

export async function saveTriggers(productId: string, storeId: string, keywords: string[]): Promise<{ keywords: string[] }> {
  return (await axiosAuth.put<{ keywords: string[] }>(`${SP}/${enc(productId)}/triggers`, { storeId, keywords })).data;
}

export async function getManual(productId: string): Promise<ProductManual> {
  return (await axiosAuth.get<ProductManual>(`${SP}/${enc(productId)}/manual`)).data;
}

export async function saveManual(productId: string, input: ProductManualInput): Promise<ProductManual> {
  return (await axiosAuth.put<ProductManual>(`${SP}/${enc(productId)}/manual`, input)).data;
}

export async function getProductObjections(productId: string): Promise<ProductObjections> {
  return (await axiosAuth.get<ProductObjections>(`${SP}/${enc(productId)}/objections`)).data;
}

export async function saveProductObjections(productId: string, items: ProductObjectionInput[]): Promise<ProductObjections> {
  return (await axiosAuth.put<ProductObjections>(`${SP}/${enc(productId)}/objections`, { items })).data;
}

export async function copyProductObjections(
  productId: string,
  storeId: string,
  fromProductId: string,
): Promise<ProductObjections & { copied: number }> {
  return (await axiosAuth.post<ProductObjections & { copied: number }>(`${SP}/${enc(productId)}/objections/copy`, { storeId, fromProductId })).data;
}

export async function getSequence(productId: string, storeId: string | null): Promise<ProductSequence> {
  return (await axiosAuth.get<ProductSequence>(`${SP}/${enc(productId)}/sequence`, { params: storeId ? { storeId } : {} })).data;
}

export async function saveSequence(
  productId: string,
  input: { storeId?: string | null; overrides?: Array<{ ruleId: string; message: string }>; postsaleHowToUse?: boolean },
): Promise<ProductSequence> {
  const body = { ...input, storeId: input.storeId || undefined };
  return (await axiosAuth.put<ProductSequence>(`${SP}/${enc(productId)}/sequence`, body)).data;
}

export async function getQuickPanel(
  conversationId: string,
  params: { productId?: string | null; type?: QuickTab; q?: string },
): Promise<QuickPanel> {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => !!v));
  return (await axiosAuth.get<QuickPanel>(`${API.crm}/crm/conversations/${enc(conversationId)}/quick-panel`, { params: clean })).data;
}

export async function markQuickUsed(conversationId: string, itemId: string, title: string): Promise<void> {
  await axiosAuth.post(`${API.crm}/crm/conversations/${enc(conversationId)}/quick-panel/used`, { itemId, title });
}

const AS = `${API.crm}/crm/auto-stages`;

export async function getAutoStages(): Promise<AutoStagesConfig> {
  return (await axiosAuth.get<AutoStagesConfig>(AS)).data;
}

export async function saveAutoStages(input: Partial<AutoStagesConfig>): Promise<AutoStagesConfig> {
  const { lastStale: _ignored, ...body } = input;
  return (await axiosAuth.put<AutoStagesConfig>(AS, body)).data;
}

export async function reorderChatsNow(): Promise<{ moved: number }> {
  return (await axiosAuth.post<{ moved: number }>(`${AS}/reorder`)).data;
}

export async function staleToLost(): Promise<{ moved: number }> {
  return (await axiosAuth.post<{ moved: number }>(`${AS}/stale-to-lost`)).data;
}

export async function undoStaleToLost(): Promise<{ restored: number }> {
  return (await axiosAuth.post<{ restored: number }>(`${AS}/stale-to-lost/undo`)).data;
}

const CP = `${API.crm}/crm/complaints`;

export async function listComplaints(conversationId: string): Promise<Complaint[]> {
  const data = (await axiosAuth.get<{ items: Complaint[] }>(CP, { params: { conversationId } })).data;
  return Array.isArray(data?.items) ? data.items : [];
}

export async function createComplaint(input: {
  conversationId: string;
  orderId?: string | null;
  reason: ComplaintReason;
  detail: string;
  mediaMessageIds?: string[];
}): Promise<Complaint> {
  const body = {
    ...input,
    orderId: input.orderId || undefined,
    mediaMessageIds: input.mediaMessageIds?.length ? input.mediaMessageIds : undefined,
  };
  return (await axiosAuth.post<Complaint>(CP, body)).data;
}

export async function resolveComplaint(id: string, input: { resolution: ComplaintResolution; note?: string }): Promise<Complaint> {
  return (await axiosAuth.patch<Complaint>(`${CP}/${enc(id)}`, input)).data;
}

const PERM = `${API.crm}/crm/sale-permissions`;

export async function getSalePermissions(): Promise<SalePermissions> {
  return (await axiosAuth.get<SalePermissions>(PERM)).data;
}

export async function saveSalePermissions(matrix: SalePermissions["matrix"]): Promise<SalePermissions> {
  return (await axiosAuth.put<SalePermissions>(PERM, matrix)).data;
}

export async function getAdsByProduct(storeId: string): Promise<Record<string, import("@/types/crmSaleProduct").AdLink[]>> {
  const data = (await axiosAuth.get<Record<string, import("@/types/crmSaleProduct").AdLink[]>>(`${SP}/ads`, { params: { storeId } })).data;
  return data && typeof data === "object" ? data : {};
}
