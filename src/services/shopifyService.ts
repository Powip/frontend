import axiosAuth from "@/lib/axiosAuth";
import { GATEWAY } from "@/lib/gateway";

const API_INTEGRATIONS =
  process.env.NEXT_PUBLIC_API_INTEGRATIONS || GATEWAY.integrations;

export interface ShopifyShopStatus {
  isConnected: boolean;
  shop_url: string;
  store_id?: string;
  inventory_id?: string;
}

export const getShopifyStatus = async (
  companyId: string,
): Promise<ShopifyShopStatus[]> => {
  const response = await axiosAuth.get(
    `${API_INTEGRATIONS}/shopify/status/${companyId}`,
  );
  return response.data;
};

export const syncShopifyProducts = async (
  shopUrl: string,
  companyId: string,
  inventoryId?: string,
  storeId?: string,
): Promise<any> => {
  const response = await axiosAuth.post(`${API_INTEGRATIONS}/shopify/sync`, {
    shopUrl,
    companyId,
    inventoryId,
    storeId,
  });
  return response.data;
};

export const getShopifyProducts = async (shopUrl: string): Promise<any[]> => {
  const response = await axiosAuth.get(
    `${API_INTEGRATIONS}/shopify/products/${shopUrl}`,
  );
  return response.data;
};

export interface LinkShopifyAppInput {
  code: string;
  storeId: string;
  inventoryId: string;
}

export interface LinkedShopifyApp {
  shopUrl: string;
  storeId: string;
  inventoryId: string;
}

/**
 * Vincula la tienda de Shopify que abrió la app con una tienda y un almacén de la empresa (la empresa sale de
 * la sesión). El cuerpo lleva solo estos tres campos.
 */
export const linkShopifyApp = async ({
  code,
  storeId,
  inventoryId,
}: LinkShopifyAppInput): Promise<LinkedShopifyApp> => {
  const response = await axiosAuth.post(`${API_INTEGRATIONS}/shopify/app/link`, {
    code,
    storeId,
    inventoryId,
  });
  return response.data;
};

/** Respuesta de `POST /shopify/app/billing/claim`. */
export interface ShopifyBillingClaim {
  required: boolean;
  active: boolean;
  pricingUrl: string | null;
}

/** El reclamo consulta a Shopify antes de responder: necesita más margen que el tiempo de espera por defecto. */
const CLAIM_TIMEOUT_MS = 60_000;

/**
 * Asocia a la cuenta que inició sesión el plan que la tienda de Shopify contrató (la cuenta sale de la
 * sesión). El cuerpo lleva solo el código con el que la app abrió el alta.
 */
export const claimShopifyBilling = async (code: string): Promise<ShopifyBillingClaim> => {
  const response = await axiosAuth.post(
    `${API_INTEGRATIONS}/shopify/app/billing/claim`,
    { code },
    { timeout: CLAIM_TIMEOUT_MS },
  );
  return response.data;
};
