import { z } from "zod";
import { COUNTRY_CODES } from "../../shared/enums/sunat.enums";
import {
  CURRENCIES,
  IDENTITY_DOCUMENT_TYPES,
  SUNAT_DOCUMENT_TYPES,
  SUNAT_TAX_AFFECTATION_TYPES,
  UNIT_CODES,
} from "../enums/sunat-document.enums";

const sunatDocumentCustomerSchema = z
  .object({
    name: z.string().trim().optional().nullable(),
    identityDocumentType: z.enum(IDENTITY_DOCUMENT_TYPES).optional().nullable(),
    identityDocumentNumber: z.string().trim().optional().nullable(),
    countryCode: z.enum(COUNTRY_CODES).optional().nullable(),
    address: z.string().trim().optional().nullable(),
  })
  .optional()
  .nullable();

const sunatDocumentLineItemSchema = z.object({
  sku: z.string().trim().min(1, "Falta el código (SKU)"),
  productName: z.string().trim().min(1, "Falta la descripción del producto"),
  quantity: z
    .number({ error: "Falta la cantidad" })
    .positive("La cantidad debe ser mayor que cero"),
  unitPrice: z
    .number({ error: "Falta el precio unitario" })
    .nonnegative("El precio unitario no puede ser negativo"),
  subtotal: z
    .number({ error: "Falta el subtotal" })
    .nonnegative("El subtotal no puede ser negativo"),
  discountAmount: z
    .number({ error: "Falta el descuento" })
    .nonnegative("El descuento no puede ser negativo"),
  unitCode: z.enum(UNIT_CODES),
  taxType: z.enum(SUNAT_TAX_AFFECTATION_TYPES),
  /**
   * Regalo (13/31): valor referencial unitario SIN IGV (precio normal / 1.18).
   * SUNAT lo pide como precio tipo 02; lo cobrado queda en 0.
   */
  referenceUnitValue: z.number().nonnegative().optional(),
  /**
   * Solo pantalla, nunca se envía: lo que la línea traía antes de marcarla
   * como regalo, para poder volver atrás si el usuario cambia de opción.
   */
  giftOrigin: z
    .object({
      unitPrice: z.number(),
      discountAmount: z.number(),
      taxType: z.enum(SUNAT_TAX_AFFECTATION_TYPES),
      suggestedValue: z.number().optional(),
    })
    .optional(),

  /**
   * Solo pantalla, nunca se envía: lo que la venta traía en esta línea (sin
   * IGV), para sugerir el precio normal de un regalo.
   */
  giftSale: z
    .object({
      unitPrice: z.number(),
      discountAmount: z.number(),
      isGift: z.boolean(),
      referenceUnitValue: z.number().optional(),
    })
    .optional(),
});

const sunatDocumentTotalsSchema = z.object({
  currency: z.enum(CURRENCIES),
  subtotal: z.number().nonnegative(),
  discountTotal: z.number().nonnegative(),
  shippingTotal: z.number().nonnegative(),
  taxTotal: z.number().nonnegative(),
  grandTotal: z.number().nonnegative(),
});

const sunatDocumentSchema = z
  .object({
    orderId: z.string().trim().min(1, "Order ID is required"),
    taxDocumentType: z.enum(SUNAT_DOCUMENT_TYPES, {
      error: "Tax document type is required",
    }),
    series: z
      .string({ error: "Series is required" })
      .trim()
      .regex(/^[A-Z0-9]{1,4}$/, "Series must contain only uppercase letters and numbers"),
    /**
     * Issuer SUNAT profile (RUC) for multi-RUC companies. Omitted = the
     * company's default profile.
     */
    sunatProfileId: z.string().trim().min(1).optional(),
    customer: sunatDocumentCustomerSchema,
    totals: sunatDocumentTotalsSchema,
    items: z.array(sunatDocumentLineItemSchema).min(1, "Agrega al menos un ítem"),
    /** Anticipo (advance payment) of the order. */
    isPrepayment: z.boolean().optional(),
    /** Final document: anticipos of the order it deducts. */
    prepaymentDocumentIds: z.array(z.string().min(1)).optional(),
  })
  .superRefine((document, ctx) => {
    const isInvoice = document.taxDocumentType === SUNAT_DOCUMENT_TYPES.INVOICE;
    const isBoleta = document.taxDocumentType === SUNAT_DOCUMENT_TYPES.SALES_RECEIPT;
    const grandTotal = document.totals?.grandTotal ?? 0;

    const requiresCustomer = isInvoice || (isBoleta && grandTotal >= 700);

    if (requiresCustomer) {
      if (!document.customer?.identityDocumentType) {
        ctx.addIssue({
          code: "custom",
          message: "Document type is required",
          path: ["customer", "identityDocumentType"],
        });
      }

      if (!document.customer?.identityDocumentNumber?.trim()) {
        ctx.addIssue({
          code: "custom",
          message: "Document number is required",
          path: ["customer", "identityDocumentNumber"],
        });
      }

      if (!document.customer?.name?.trim()) {
        ctx.addIssue({
          code: "custom",
          message: "Customer name is required",
          path: ["customer", "name"],
        });
      }

      // SUNAT rejects an invoice whose customer is not identified by RUC
      // (error 2801) and the correlative is already spent by then.
      if (isInvoice && document.customer?.identityDocumentType) {
        if (document.customer.identityDocumentType !== IDENTITY_DOCUMENT_TYPES.RUC) {
          ctx.addIssue({
            code: "custom",
            message: "La factura requiere el RUC del cliente",
            path: ["customer", "identityDocumentType"],
          });
        } else if (
          document.customer.identityDocumentNumber?.trim() &&
          !/^\d{11}$/.test(document.customer.identityDocumentNumber.trim())
        ) {
          ctx.addIssue({
            code: "custom",
            message: "El RUC debe tener 11 dígitos",
            path: ["customer", "identityDocumentNumber"],
          });
        }
      }

      if (isInvoice && !document.customer?.address?.trim()) {
        ctx.addIssue({
          code: "custom",
          message: "Address is required for invoices",
          path: ["customer", "address"],
        });
      }
    }
  });

const MAX_DOCUMENTS_PER_REQUEST = 100;

export const createSunatDocumentsSchema = z
  .object({
    documents: z
      .array(sunatDocumentSchema)
      .min(1, "At least one document is required")
      .max(
        MAX_DOCUMENTS_PER_REQUEST,
        `A maximum of ${MAX_DOCUMENTS_PER_REQUEST} documents can be submitted per request`,
      ),
  })
  .superRefine((value, ctx) => {
    const seenOrderIds = new Map<string, number>();

    value.documents.forEach((document, index) => {
      const firstIndex = seenOrderIds.get(document.orderId);

      if (firstIndex === undefined) {
        seenOrderIds.set(document.orderId, index);
        return;
      }

      ctx.addIssue({
        code: "custom",
        message: `Duplicate orderId "${document.orderId}" (already used at documents[${firstIndex}])`,
        path: ["documents", index, "orderId"],
      });
    });
  });

export type CreateSunatDocumentsFormValues = z.infer<typeof createSunatDocumentsSchema>;
