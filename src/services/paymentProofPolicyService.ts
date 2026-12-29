import axiosAuth from "@/lib/axiosAuth";

/** Ajuste por empresa: qué perfiles pueden registrar un pago sin captura (el Nº de operación sigue obligatorio). */
export interface PaymentProofPolicy {
  /** Perfiles (nombre de rol) que no están obligados a subir comprobante. Vacío = todos lo suben. */
  exemptRoles: string[];
  /** Si el perfil del usuario actual está exento. El servidor igual vuelve a decidir al registrar. */
  exempt: boolean;
  /** Solo el administrador puede cambiar el ajuste. */
  canEdit: boolean;
}

const BASE = () => `${process.env.NEXT_PUBLIC_API_VENTAS}/payments/proof-policy`;

export const paymentProofPolicyService = {
  get: async () => (await axiosAuth.get<PaymentProofPolicy>(BASE())).data,
  save: async (exemptRoles: string[]) => (await axiosAuth.put<PaymentProofPolicy>(BASE(), { exemptRoles })).data,
};
