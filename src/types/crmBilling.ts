/** Venta del CRM en «Plan y facturación»: GET /subscription/subscriptions/billing/crm (ms-subscription). */
export type CrmPlanCode = "crm" | "crm_pau";

/** Por qué esta cuenta no puede comprar ahora. */
export type CrmBlockedReason = "NOT_ON_SALE" | "EXEMPT" | "NOT_MANAGER" | "NO_FLOW_PLAN";

export interface CrmPlanOption {
  code: CrmPlanCode;
  name: string;
  description: string | null;
  monthlyAmount: number;
  /** false con la venta apagada: se muestra «Próximamente». */
  onSale: boolean;
}

export interface CrmPurchase {
  id: string;
  code: CrmPlanCode;
  kind: "BUY" | "UPGRADE" | "DOWNGRADE";
  amount: number;
  monthlyAmount: number;
  currency: string;
  status: "PENDING" | "PAID" | "FAILED";
  /** Solo al comprar o cambiar con cobro: la página de pago de Flow. */
  redirectUrl: string | null;
  createdAt: string;
  paidAt: string | null;
  activeUntil: string | null;
  renewing: boolean;
}

export interface CrmBilling {
  canBuy: boolean;
  blockedReason: CrmBlockedReason | null;
  currency: string;
  options: CrmPlanOption[];
  /** Lo que la empresa tiene hoy por compra (el de más nivel). */
  access: { code: CrmPlanCode; until: string } | null;
  /** La compra que Flow cobra cada mes. */
  renewal: { purchaseId: string; code: CrmPlanCode; monthlyAmount: number; nextChargeDate: string } | null;
  /** Lo que se cobra hoy por pasar de CRM chat a CRM chat + Pau. */
  upgradeAmount: number | null;
  purchases: CrmPurchase[];
}
