"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, AlertTriangle, CheckCircle2, FileText, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { EmisionPipeline } from "@/app/facturacion/components/EmisionPipeline";
import { GiftChoicePanel } from "@/app/facturacion/components/GiftChoicePanel";
import { IssuerSelectField } from "@/app/facturacion/components/IssuerSelectField";
import { ItemsEditTable, ItemsErrorsList } from "@/app/facturacion/components/ItemsEditTable";
import { EmissionResult } from "@/app/facturacion/components/modals/EmissionResult";
import { VerifyIdentityButton } from "@/app/facturacion/components/VerifyIdentityButton";
import { useIdentityAutoLookupEnabled } from "@/features/identity-lookup/hooks/use-identity-auto-lookup-enabled";
import { ZeroValueLinesAlert } from "@/app/facturacion/components/ZeroValueLinesAlert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toIdentityLookupDocumentType } from "@/features/identity-lookup/adapters/to-identity-lookup-document-type.adapter";
import type { IdentityLookupResult } from "@/features/identity-lookup/models/identity-lookup-result.model";
import type { Order } from "@/features/sales/models/order";
import type { SunatDocumentType } from "@/features/sunat/sunat-document/enums/sunat-document.enums";
import {
  DEFAULT_SUNAT_DOCUMENT_SEQUENCES,
  IDENTITY_DOCUMENT_TYPES,
  SUNAT_DOCUMENT_TYPE_LABELS,
  SUNAT_DOCUMENT_TYPES,
} from "@/features/sunat/sunat-document/enums/sunat-document.enums";
import { useCreateSunatDocuments } from "@/features/sunat/sunat-document/hooks/use-create-sunat-documents";
import { useOrderPrepayments } from "@/features/sunat/sunat-document/hooks/use-order-prepayments";
import { toCreateSunatDocumentsRequestDto } from "@/features/sunat/sunat-document/mappers/to-create-sunat-documents-request-dto.mapper";
import type { SunatDocument } from "@/features/sunat/sunat-document/models/sunat-document.model";
import type { CreateSunatDocumentsFormValues } from "@/features/sunat/sunat-document/schemas/create-sunat-documents.schema";
import { createSunatDocumentsSchema } from "@/features/sunat/sunat-document/schemas/create-sunat-documents.schema";
import { buildSunatDocumentFromSale } from "@/features/sunat/sunat-document/utils/build-sunat-document-from-sale";
import { findLinesWithoutValue } from "@/features/sunat/sunat-document/utils/find-lines-without-value";
import {
  GENERIC_EMISSION_ERROR_MESSAGE,
  getEmissionErrorMessage,
} from "@/features/sunat/sunat-document/utils/get-emission-error-message";
import {
  documentNumberOf,
  grandTotalOf,
  prepaidAmountOf,
  prepaymentTaxTypeFor,
  toPrepaymentDocument,
} from "@/features/sunat/sunat-document/utils/prepayments";
import { useSunatDocumentSequences } from "@/features/sunat/sunat-document-sequence/hooks/use-sunat-document-sequences";
import type { SunatDocumentSequence } from "@/features/sunat/sunat-document-sequence/models/sunat-document-sequence";
import {
  requiredSeriesPrefix,
  seriesPrefixProblem,
} from "@/features/sunat/sunat-document-sequence/utils/series-prefix";
import { useIssuerSelection } from "@/features/sunat/sunat-profile/hooks/use-issuer-selection";
import { isNuevoRus, toSunatTaxRegime } from "@/features/sunat/sunat-profile/utils/tax-regime";

const PIPELINE_STEPS = [
  "Generando XML UBL 2.1",
  "Firmando digitalmente con certificado P12",
  "Enviando al OSE",
  "Esperando CDR de SUNAT",
];

interface EmitirComprobanteModalProps {
  isOpen: boolean;
  onClose: () => void;
  sale: Order;
  onEmissionFinished?: (response: unknown) => void;
  /** Multi-RUC: RUC preselected in the facturación bar. Default profile otherwise. */
  issuerProfileId?: string;
  /**
   * `issuerProfileId` is the RUC the order bills with («Facturar con», or the
   * RUC of an anticipo in force): the modal emits only with it and never
   * switches to another RUC. Without it, the user picks among active RUCs.
   */
  lockIssuer?: boolean;
  /** Why the RUC can't be changed, shown under it when `lockIssuer`. */
  issuerLockHint?: string;
  /** «Volver a emitir» de un anticipo rechazado: abre la pestaña Anticipo con ese monto. */
  initialPrepaymentAmount?: number;
}

type Step = "form" | "pipeline" | "ok" | "bad";

/** "full": the sale's comprobante (deducts open anticipos). "prepayment": an anticipo. */
type EmissionMode = "full" | "prepayment";

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/**
 * Resolves which series to stamp on the document for `taxDocumentType`:
 * the company's configured default sequence (set from the Series tab) when
 * one exists, falling back to Powip's canonical series (F001/B001/...) for
 * document types the company hasn't configured a default for yet - e.g.
 * right after signup, before `useSunatDocumentSequences` has any rows for
 * that type.
 */
function getDefaultSequence(
  taxDocumentType: SunatDocumentType,
  sequences: SunatDocumentSequence[],
): SunatDocumentSequence | undefined {
  return sequences.find(
    (sequence) => sequence.taxDocumentType === taxDocumentType && sequence.isDefault,
  );
}

function getDefaultSeries(
  taxDocumentType: SunatDocumentType,
  sequences: SunatDocumentSequence[],
): string {
  const defaultSequence = getDefaultSequence(taxDocumentType, sequences);

  if (defaultSequence) {
    return defaultSequence.series;
  }

  const fallback = DEFAULT_SUNAT_DOCUMENT_SEQUENCES.find(
    (definition) => definition.taxDocumentType === taxDocumentType,
  );

  return fallback?.series ?? "";
}

function getCustomerFormValues(
  sale: Order,
): NonNullable<CreateSunatDocumentsFormValues["documents"][number]["customer"]> {
  const documentType = sale.customer.documentType;

  const identityDocumentType =
    documentType === "RUC"
      ? IDENTITY_DOCUMENT_TYPES.RUC
      : documentType === "CARNET"
        ? IDENTITY_DOCUMENT_TYPES.CARNET_EXTRANJERIA
        : documentType === "PASAPORTE"
          ? IDENTITY_DOCUMENT_TYPES.PASAPORTE
          : IDENTITY_DOCUMENT_TYPES.DNI;

  return {
    name: sale.customer.fullName,
    identityDocumentType,
    identityDocumentNumber: sale.customer.documentNumber,
    countryCode: "PE",
    address: sale.customer.address,
  };
}

export default function EmitirComprobanteModal({
  isOpen,
  onClose,
  sale,
  onEmissionFinished,
  issuerProfileId,
  lockIssuer = false,
  issuerLockHint,
  initialPrepaymentAmount,
}: EmitirComprobanteModalProps) {
  const createSunatDocuments = useCreateSunatDocuments();

  // Multi-RUC: which RUC signs and numbers this document. Series below are
  // read from that RUC, never from another issuer.
  const issuer = useIssuerSelection(issuerProfileId, isOpen, { locked: lockIssuer });
  const issuerProfileIdSelected = issuer.selected?.id;
  // Read by the reset effect without re-running it: changing the RUC must
  // not wipe what the user already edited in the form.
  const issuerProfileIdRef = useRef(issuerProfileIdSelected);
  issuerProfileIdRef.current = issuerProfileIdSelected;

  // Nuevo RUS: the selected RUC only issues boletas and no line shows IGV.
  const taxRegime = toSunatTaxRegime(issuer.selected?.taxRegime);
  const nuevoRus = isNuevoRus(taxRegime);
  const taxRegimeRef = useRef(taxRegime);
  taxRegimeRef.current = taxRegime;
  // Regime the form's document was built with (see the rebuild effect).
  const builtTaxRegimeRef = useRef(taxRegime);

  // Powers the series auto-fill and the missing-correlativo warning below:
  // whichever sequence is marked `isDefault` for the selected tax document
  // type (configured from the Series tab) is what gets stamped on the
  // document, instead of the hardcoded F001/B001 canonical series. Applies
  // the same way to both selectable types here (Boleta and Factura) — the
  // modal doesn't special-case either one.
  const { data: sequences = [], isLoading: isLoadingSequences } = useSunatDocumentSequences(
    issuerProfileIdSelected,
    { enabled: !issuer.isLoading },
  );

  const form = useForm<CreateSunatDocumentsFormValues>({
    resolver: zodResolver(createSunatDocumentsSchema),
    defaultValues: {
      documents: [buildSunatDocumentFromSale(sale)],
    },
    mode: "onBlur",
  });

  const [step, setStep] = useState<Step>("form");
  const [pipelineIndex, setPipelineIndex] = useState(0);
  // Why the backend refused to create the document, when it says so.
  const [emissionError, setEmissionError] = useState<string | null>(null);
  // Document the backend created; its status says whether SUNAT took it.
  const [emitted, setEmitted] = useState<SunatDocument | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Anticipos: the seller either issues an anticipo for the amount received
  // or the full comprobante, which deducts every open anticipo of the order.
  const [mode, setMode] = useState<EmissionMode>("full");
  const [prepaymentAmountInput, setPrepaymentAmountInput] = useState("");
  const isSubmittingRef = useRef(false);
  // DNI/RUC ya buscados en RENIEC/SUNAT: no se pagan dos veces (p. ej. al reintentar).
  const identityLookedUpKeys = useRef(new Set<string>());
  const orderPrepayments = useOrderPrepayments(String(sale.id), isOpen);

  const documentType = useWatch({
    control: form.control,
    name: "documents.0.taxDocumentType",
  });

  const totals = useWatch({
    control: form.control,
    name: "documents.0.totals",
  });

  const watchedItems = useWatch({
    control: form.control,
    name: "documents.0.items",
  });

  // SUNAT rejects the whole document when a line is worth S/ 0.00 (error
  // 3105), and the rejection spends the number: stop it before sending.
  const linesWithoutValue = findLinesWithoutValue(watchedItems ?? []);

  const customerIdentityDocumentType = useWatch({
    control: form.control,
    name: "documents.0.customer.identityDocumentType",
  });

  const customerIdentityDocumentNumber = useWatch({
    control: form.control,
    name: "documents.0.customer.identityDocumentNumber",
  });

  // Búsqueda automática en RENIEC/SUNAT: solo si la empresa la tiene
  // encendida y solo para un número que la persona escribió aquí, no para el
  // que llega precargado de la venta (no gasta ni pisa el nombre guardado).
  const identityAutoLookupEnabled = useIdentityAutoLookupEnabled();
  const [typedIdentityDocumentNumber, setTypedIdentityDocumentNumber] = useState<string | null>(
    null,
  );

  const isInvoice = documentType === SUNAT_DOCUMENT_TYPES.INVOICE;
  const grandTotal = Number(totals?.grandTotal ?? 0);
  const isCustomerRequired = isInvoice || grandTotal >= 700;

  // Boleta and Factura are the only two types selectable in this modal
  // (see the Select below), and both require a default sequence with an
  // actual correlativo configured in the Series tab — without one, SUNAT
  // emission will fail, so submission is blocked until it's resolved.
  const isMissingDefaultSequence =
    !isLoadingSequences && Boolean(documentType) && !getDefaultSequence(documentType, sequences);

  const defaultSequence = documentType ? getDefaultSequence(documentType, sequences) : undefined;
  const isIssuerBlocked = issuer.blockReason !== null;
  // SUNAT rejects a boleta outside a B series or a factura outside an F
  // series (e.g. EB01, SUNAT's own free system): never send it.
  const seriesProblem =
    documentType && defaultSequence
      ? seriesPrefixProblem(documentType, defaultSequence.series)
      : null;

  const isPrepaymentMode = mode === "prepayment";
  const currency = totals?.currency ?? "PEN";
  // totals.subtotal is already net of discounts (it is what SUNAT receives).
  // The summary lists the discount on its own line, so it shows the amount
  // before discount: Subtotal - Descuento + IGV = Total.
  const subtotalBeforeDiscount = round2(
    Number(totals?.subtotal ?? 0) + Number(totals?.discountTotal ?? 0),
  );
  const prepaidAmount = prepaidAmountOf(orderPrepayments.ready);
  const pendingAmount = round2(grandTotal - prepaidAmount);
  const prepaymentAmount = round2(Number(prepaymentAmountInput.replace(",", ".")) || 0);
  const prepaymentTaxType = prepaymentTaxTypeFor(watchedItems ?? []);
  // An anticipo cannot reach the sale's value: the last payment is the final comprobante.
  const prepaymentAmountError =
    prepaymentAmountInput.trim() === ""
      ? null
      : prepaymentAmount <= 0
        ? "Ingresa un monto mayor a 0."
        : prepaymentAmount >= pendingAmount
          ? `Debe ser menor a lo que falta pagar (${currency} ${pendingAmount.toFixed(2)}). Si ya pagó todo, emite el comprobante completo.`
          : null;
  const isPrepaymentInvalid =
    isPrepaymentMode && (prepaymentAmountInput.trim() === "" || prepaymentAmountError !== null);
  // Nothing new is issued for the sale until SUNAT answers every anticipo in process:
  // the final comprobante needs them settled, and another anticipo would duplicate them.
  // Accepted anticipos do not block (a sale may have several) and rejected ones are not listed.
  const isWaitingForPrepayments = orderPrepayments.waiting.length > 0;
  const deductsPrepayments = !isPrepaymentMode && orderPrepayments.ready.length > 0;

  useEffect(() => {
    form.setValue("documents.0.sunatProfileId", issuerProfileIdSelected);
  }, [form, issuerProfileIdSelected]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const document = buildSunatDocumentFromSale(sale, { taxRegime: taxRegimeRef.current });
    builtTaxRegimeRef.current = taxRegimeRef.current;

    form.reset({
      documents: [{ ...document, sunatProfileId: issuerProfileIdRef.current }],
    });

    setStep("form");
    setPipelineIndex(0);
    setMode(initialPrepaymentAmount ? "prepayment" : "full");
    setPrepaymentAmountInput(initialPrepaymentAmount ? String(initialPrepaymentAmount) : "");
  }, [isOpen, sale, form, initialPrepaymentAmount]);

  // Switching to a RUC with another regime changes every line's tax type and
  // the document type (Nuevo RUS: boleta without IGV), so the document is
  // rebuilt from the sale. Switching between RUCs of the same regime keeps
  // what the user edited.
  useEffect(() => {
    if (!isOpen || builtTaxRegimeRef.current === taxRegime) {
      return;
    }

    builtTaxRegimeRef.current = taxRegime;

    form.reset({
      documents: [
        {
          ...buildSunatDocumentFromSale(sale, { taxRegime }),
          sunatProfileId: issuerProfileIdRef.current,
        },
      ],
    });
  }, [isOpen, taxRegime, sale, form]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!documentType) {
      return;
    }

    form.setValue("documents.0.series", getDefaultSeries(documentType, sequences), {
      shouldValidate: true,
    });

    const customer = form.getValues("documents.0.customer");
    if (
      !customer &&
      (documentType === SUNAT_DOCUMENT_TYPES.INVOICE || sale.customer?.documentNumber)
    ) {
      form.setValue("documents.0.customer", getCustomerFormValues(sale), {
        shouldValidate: true,
      });
    }

    // An invoice only admits a customer identified by RUC. A sale whose
    // customer came with a DNI would otherwise be sent as "DNI" and SUNAT
    // rejects it (2801) after the correlative is already spent.
    if (
      documentType === SUNAT_DOCUMENT_TYPES.INVOICE &&
      form.getValues("documents.0.customer.identityDocumentType") !== IDENTITY_DOCUMENT_TYPES.RUC
    ) {
      form.setValue("documents.0.customer.identityDocumentType", IDENTITY_DOCUMENT_TYPES.RUC, {
        shouldValidate: true,
      });
    }
  }, [documentType, form, sale, sequences]);

  function runPipelineAnimation() {
    setPipelineIndex(0);

    let index = 0;

    timerRef.current = setInterval(() => {
      index += 1;

      if (index >= PIPELINE_STEPS.length - 1) {
        if (timerRef.current) {
          clearInterval(timerRef.current);
        }
      }

      setPipelineIndex(Math.min(index, PIPELINE_STEPS.length - 1));
    }, 650);
  }

  async function handleSubmit(values: CreateSunatDocumentsFormValues) {
    // A fast double click fires twice before React re-renders the disabled button.
    if (isSubmittingRef.current) {
      return;
    }
    // The order's RUC can't emit (inactive, expired or deleted): never fall
    // back to another RUC, the backend would use the default one.
    if (isIssuerBlocked || (lockIssuer && !issuerProfileIdRef.current) || seriesProblem) {
      return;
    }
    isSubmittingRef.current = true;
    setStep("pipeline");
    runPipelineAnimation();

    try {
      // Route through the shared mapper (same one LoteEmisionModal uses) so
      // both single- and bulk-emission flows apply identical sanitization —
      // trimming blanks and falling back to the "-" SUNAT placeholder for an
      // anonymous boleta customer, instead of duplicating (and drifting from)
      // that logic here.
      const [document] = values.documents;
      const toSend: CreateSunatDocumentsFormValues = isPrepaymentMode
        ? {
            documents: [
              toPrepaymentDocument(document, {
                amount: prepaymentAmount,
                orderNumber: sale.orderNumber,
                taxType: prepaymentTaxType,
              }),
            ],
          }
        : {
            documents: [
              {
                ...document,
                isPrepayment: undefined,
                // Full values go to the backend, which deducts these anticipos.
                prepaymentDocumentIds: orderPrepayments.ready.map((prepayment) => prepayment.id),
              },
            ],
          };
      const payload = toCreateSunatDocumentsRequestDto(toSend);

      const response = await createSunatDocuments.mutateAsync(payload);

      if (timerRef.current) {
        clearInterval(timerRef.current);
      }

      // The endpoint answers 201 even when the document was not created:
      // the reason comes inside the response, not as an HTTP error.
      const [failure] = response.errors;

      const [created] = response.documents;

      if (failure || !created) {
        setEmissionError(
          failure ? getEmissionErrorMessage(failure) : GENERIC_EMISSION_ERROR_MESSAGE,
        );
        setStep("bad");
        onEmissionFinished?.(response);
        return;
      }

      setPipelineIndex(PIPELINE_STEPS.length);
      setEmitted(created);
      setStep("ok");

      onEmissionFinished?.(response);
    } catch (error) {
      console.error("Emission failed:", error);
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }

      setEmissionError(null);
      setStep("bad");
    } finally {
      isSubmittingRef.current = false;
    }
  }

  function handleClose() {
    if (createSunatDocuments.isPending) {
      return;
    }

    if (timerRef.current) {
      clearInterval(timerRef.current);
    }

    form.reset();
    setStep("form");
    setPipelineIndex(0);
    setTypedIdentityDocumentNumber(null);

    onClose();
  }

  function handleRetry() {
    setEmissionError(null);
    setStep("form");
    setPipelineIndex(0);
  }

  function handleIdentityVerified(result: IdentityLookupResult) {
    form.setValue("documents.0.customer.name", result.fullName, {
      shouldValidate: true,
      shouldDirty: true,
    });

    // Only invoices show/require the address field, and RUC is the only
    // lookup document type that ever returns one - so this only ever
    // fires when it's actually relevant to fill.
    if (result.address) {
      form.setValue("documents.0.customer.address", result.address, {
        shouldValidate: true,
        shouldDirty: true,
      });
    }
  }

  const isPending = createSunatDocuments.isPending;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          handleClose();
        }
      }}
    >
      <DialogContent className="flex max-h-[90vh] flex-col p-0 sm:max-w-[720px]">
        {step === "form" && (
          <>
            <DialogHeader className="shrink-0 border-b px-6 py-5">
              <DialogTitle className="flex items-center gap-2 text-xl">
                <FileText className="h-5 w-5 text-primary" />
                Emitir Comprobante Electrónico
              </DialogTitle>

              <DialogDescription>
                Venta <span className="font-bold text-foreground">{sale.orderNumber}</span> — Total{" "}
                <span className="font-bold text-primary">
                  {currency} {grandTotal.toFixed(2)}
                </span>
                {prepaidAmount > 0 && (
                  <>
                    {" "}
                    · Falta pagar{" "}
                    <span className="font-bold text-foreground">
                      {currency} {pendingAmount.toFixed(2)}
                    </span>
                  </>
                )}
              </DialogDescription>
            </DialogHeader>

            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(handleSubmit)}
                className="flex min-h-0 flex-1 flex-col"
              >
                <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                  <div className="grid gap-5">
                    <div className="grid gap-2">
                      <Label>¿Qué vas a emitir?</Label>

                      <Tabs value={mode} onValueChange={(value) => setMode(value as EmissionMode)}>
                        <TabsList className="grid w-full grid-cols-2">
                          <TabsTrigger value="full" disabled={isPending}>
                            Comprobante de la venta
                          </TabsTrigger>
                          <TabsTrigger value="prepayment" disabled={isPending}>
                            Anticipo (adelanto)
                          </TabsTrigger>
                        </TabsList>
                      </Tabs>

                      {isPrepaymentMode && (
                        <p className="text-xs text-muted-foreground">
                          El cliente pagó una parte antes de la entrega. Al cobrar el resto emite el
                          comprobante de la venta: el anticipo se descuenta solo.
                        </p>
                      )}
                    </div>

                    <IssuerSelectField
                      selection={issuer}
                      disabled={isPending}
                      lockedHint={issuerLockHint}
                      hint={
                        defaultSequence ? (
                          <>
                            Se emitirá con la serie <b>{defaultSequence.series}</b> · próximo N°{" "}
                            <b>
                              {defaultSequence.series}-
                              {String(defaultSequence.nextCorrelative).padStart(8, "0")}
                            </b>
                          </>
                        ) : undefined
                      }
                    />

                    <FormField
                      control={form.control}
                      name="documents.0.taxDocumentType"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Tipo de Comprobante</FormLabel>

                          <Select value={field.value} onValueChange={field.onChange}>
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                            </FormControl>

                            <SelectContent>
                              <SelectItem value={SUNAT_DOCUMENT_TYPES.SALES_RECEIPT}>
                                Boleta de Venta
                              </SelectItem>

                              {!nuevoRus && (
                                <SelectItem value={SUNAT_DOCUMENT_TYPES.INVOICE}>
                                  Factura
                                </SelectItem>
                              )}
                            </SelectContent>
                          </Select>

                          {nuevoRus && (
                            <p className="text-xs text-muted-foreground">
                              Este RUC está en el Nuevo RUS: solo emite boletas y sin IGV. El
                              cliente paga lo mismo.
                            </p>
                          )}

                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <div className="grid gap-5 sm:grid-cols-2">
                      <FormField
                        control={form.control}
                        name="documents.0.series"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Serie</FormLabel>

                            <FormControl>
                              <Input {...field} readOnly />
                            </FormControl>

                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <div className="grid gap-2">
                        <Label>Venta</Label>

                        <Input value={sale.orderNumber} readOnly />
                      </div>
                    </div>

                    {seriesProblem && (
                      <div
                        role="alert"
                        data-testid="serie-invalida"
                        className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm dark:border-red-900 dark:bg-red-950/40"
                      >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />

                        <div>
                          <span className="font-semibold">{seriesProblem} </span>
                          Crea una serie que empiece con {requiredSeriesPrefix(documentType ?? "")}{" "}
                          y márcala como predeterminada
                          {issuer.isMultiRuc && issuer.selected
                            ? ` para el RUC ${issuer.selected.ruc}`
                            : ""}{" "}
                          en la pestaña &quot;Series y Correlativos&quot;. No se envió nada a SUNAT.
                        </div>
                      </div>
                    )}

                    {isMissingDefaultSequence && documentType && (
                      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />

                        <div>
                          <span className="font-semibold">
                            No hay un correlativo configurado para{" "}
                            {SUNAT_DOCUMENT_TYPE_LABELS[documentType]}.{" "}
                          </span>
                          Configura una serie predeterminada
                          {issuer.isMultiRuc && issuer.selected
                            ? ` para el RUC ${issuer.selected.ruc}`
                            : ""}{" "}
                          en la pestaña &quot;Series y Correlativos&quot; antes de emitir este
                          comprobante.
                        </div>
                      </div>
                    )}

                    <div className="space-y-4 rounded-md border p-4">
                      <div className="flex items-center justify-between gap-4">
                        <Label className="font-semibold">
                          Datos del cliente{" "}
                          {!isCustomerRequired && (
                            <span className="text-xs font-normal text-muted-foreground">
                              (Opcional para boletas &lt; S/ 700)
                            </span>
                          )}
                        </Label>

                        <VerifyIdentityButton
                          documentType={toIdentityLookupDocumentType(customerIdentityDocumentType)}
                          documentNumber={customerIdentityDocumentNumber}
                          lookedUpKeys={identityLookedUpKeys.current}
                          autoLookup={
                            identityAutoLookupEnabled &&
                            customerIdentityDocumentNumber === typedIdentityDocumentNumber
                          }
                          onVerified={handleIdentityVerified}
                        />
                      </div>

                      <div className="grid gap-5 sm:grid-cols-2">
                        <FormField
                          control={form.control}
                          name="documents.0.customer.identityDocumentType"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Tipo Doc.</FormLabel>

                              <Select value={field.value ?? ""} onValueChange={field.onChange}>
                                <FormControl>
                                  <SelectTrigger>
                                    <SelectValue placeholder="Sin documento" />
                                  </SelectTrigger>
                                </FormControl>

                                <SelectContent>
                                  {isInvoice ? (
                                    <SelectItem value={IDENTITY_DOCUMENT_TYPES.RUC}>RUC</SelectItem>
                                  ) : (
                                    <>
                                      <SelectItem value={IDENTITY_DOCUMENT_TYPES.DNI}>
                                        DNI
                                      </SelectItem>
                                      <SelectItem value={IDENTITY_DOCUMENT_TYPES.RUC}>
                                        RUC
                                      </SelectItem>
                                      <SelectItem
                                        value={IDENTITY_DOCUMENT_TYPES.CARNET_EXTRANJERIA}
                                      >
                                        CE
                                      </SelectItem>
                                      <SelectItem value={IDENTITY_DOCUMENT_TYPES.PASAPORTE}>
                                        Pasaporte
                                      </SelectItem>
                                    </>
                                  )}
                                </SelectContent>
                              </Select>

                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="documents.0.customer.identityDocumentNumber"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Número Doc.</FormLabel>

                              <FormControl>
                                <Input
                                  {...field}
                                  value={field.value ?? ""}
                                  onChange={(event) => {
                                    field.onChange(event);
                                    setTypedIdentityDocumentNumber(event.target.value);
                                  }}
                                  placeholder={isInvoice ? "20601234567" : "71234567"}
                                />
                              </FormControl>

                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>

                      <FormField
                        control={form.control}
                        name="documents.0.customer.name"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Nombre / Razón Social</FormLabel>

                            <FormControl>
                              <Input
                                {...field}
                                value={field.value ?? ""}
                                placeholder="Ej. Juan Pérez / Cliente Varios"
                              />
                            </FormControl>

                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      {isInvoice && (
                        <FormField
                          control={form.control}
                          name="documents.0.customer.address"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Dirección Fiscal</FormLabel>

                              <FormControl>
                                <Input
                                  {...field}
                                  value={field.value ?? ""}
                                  placeholder="Av. Larco 123, Miraflores"
                                />
                              </FormControl>

                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      )}
                    </div>

                    {isPrepaymentMode ? (
                      <div className="space-y-3 rounded-md border p-4">
                        <div className="grid gap-2">
                          <Label htmlFor="prepayment-amount">Monto recibido (con IGV)</Label>

                          <Input
                            id="prepayment-amount"
                            inputMode="decimal"
                            placeholder="Ej. 100.00"
                            value={prepaymentAmountInput}
                            onChange={(event) => setPrepaymentAmountInput(event.target.value)}
                            aria-invalid={prepaymentAmountError !== null}
                          />

                          {prepaymentAmountError && (
                            <p className="text-sm font-medium text-destructive">
                              {prepaymentAmountError}
                            </p>
                          )}
                        </div>

                        <div className="rounded-md bg-muted/30 px-4 py-3 text-sm">
                          <div className="flex justify-between text-muted-foreground">
                            <span>Concepto</span>
                            <span>Anticipo del pedido {sale.orderNumber}</span>
                          </div>

                          {!nuevoRus && prepaymentTaxType === "10" && (
                            <div className="mt-1 flex justify-between text-muted-foreground">
                              <span>IGV (18%) incluido</span>
                              <span>
                                {currency}{" "}
                                {(prepaymentAmount - round2(prepaymentAmount / 1.18)).toFixed(2)}
                              </span>
                            </div>
                          )}

                          <div className="mt-2 flex justify-between border-t pt-2 text-base font-bold">
                            <span>Total del anticipo</span>
                            <span className="text-primary">
                              {currency} {prepaymentAmount.toFixed(2)}
                            </span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        <GiftChoicePanel taxRegime={taxRegime} />

                        <FormField
                          control={form.control}
                          name="documents.0.items"
                          render={() => (
                            <FormItem>
                              <FormLabel>Ítems del pedido</FormLabel>

                              <FormControl>
                                <ItemsEditTable taxRegime={taxRegime} />
                              </FormControl>

                              <FormMessage />
                              <ItemsErrorsList />
                            </FormItem>
                          )}
                        />

                        <ZeroValueLinesAlert taxRegime={taxRegime} />

                        <div className="rounded-md border bg-muted/30 px-4 py-3 text-sm">
                          <div className="flex justify-between text-muted-foreground">
                            <span>Subtotal</span>

                            <span>
                              {totals?.currency ?? "PEN"} {subtotalBeforeDiscount.toFixed(2)}
                            </span>
                          </div>

                          {Number(totals?.discountTotal ?? 0) > 0 && (
                            <div className="mt-1 flex justify-between text-muted-foreground">
                              <span>Descuento</span>

                              <span>
                                - {totals?.currency ?? "PEN"}{" "}
                                {Number(totals.discountTotal).toFixed(2)}
                              </span>
                            </div>
                          )}

                          {Number(totals?.shippingTotal ?? 0) > 0 && (
                            <div className="mt-1 flex justify-between text-muted-foreground">
                              <span>Envío</span>

                              <span>
                                {totals?.currency ?? "PEN"}{" "}
                                {Number(totals.shippingTotal).toFixed(2)}
                              </span>
                            </div>
                          )}

                          {/* A Nuevo RUS boleta must not show any tax. */}
                          {!nuevoRus && (
                            <div className="mt-1 flex justify-between text-muted-foreground">
                              <span>IGV (18%)</span>

                              <span>
                                {totals?.currency ?? "PEN"}{" "}
                                {Number(totals?.taxTotal ?? 0).toFixed(2)}
                              </span>
                            </div>
                          )}

                          <div className="mt-2 flex justify-between border-t pt-2 text-base font-bold">
                            <span>Total</span>

                            <span className="text-primary">
                              {totals?.currency ?? "PEN"} {grandTotal.toFixed(2)}
                            </span>
                          </div>

                          {deductsPrepayments && (
                            <>
                              {orderPrepayments.ready.map((prepayment) => (
                                <div
                                  key={prepayment.id}
                                  className="mt-1 flex justify-between text-muted-foreground"
                                >
                                  <span>Anticipo {documentNumberOf(prepayment)}</span>
                                  <span>
                                    - {currency} {grandTotalOf(prepayment).toFixed(2)}
                                  </span>
                                </div>
                              ))}

                              <div className="mt-2 flex justify-between border-t pt-2 text-base font-bold">
                                <span>A pagar</span>
                                <span className="text-primary">
                                  {currency} {pendingAmount.toFixed(2)}
                                </span>
                              </div>
                            </>
                          )}
                        </div>

                        {deductsPrepayments && (
                          <p className="text-xs text-muted-foreground">
                            Este comprobante lista todo el pedido y descuenta{" "}
                            {orderPrepayments.ready.length === 1
                              ? "el anticipo ya emitido"
                              : `los ${orderPrepayments.ready.length} anticipos ya emitidos`}
                            . Usa el mismo tipo de comprobante y RUC que el anticipo.
                          </p>
                        )}
                      </>
                    )}

                    {isWaitingForPrepayments && (
                      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                        <div>
                          {isPrepaymentMode ? (
                            <>
                              <span className="font-semibold">
                                Hay un anticipo en proceso en SUNAT; espera su respuesta (
                                {orderPrepayments.waiting.map(documentNumberOf).join(", ")}).{" "}
                              </span>
                              Así evitas emitir el mismo anticipo dos veces.
                            </>
                          ) : (
                            <>
                              <span className="font-semibold">
                                SUNAT aún no responde el anticipo{" "}
                                {orderPrepayments.waiting.map(documentNumberOf).join(", ")}.{" "}
                              </span>
                              Espera su respuesta para emitir el comprobante de la venta.
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <DialogFooter className="shrink-0 border-t px-6 py-4">
                  {!isPrepaymentMode && linesWithoutValue.length > 0 && (
                    // The full explanation sits under the items, which may be
                    // scrolled out of view: keep the reason next to the button.
                    <span className="text-sm font-medium text-red-600 sm:mr-auto">
                      Hay una línea en S/ 0.00: revisa los ítems.
                    </span>
                  )}

                  <Button type="button" variant="ghost" onClick={handleClose} disabled={isPending}>
                    Cancelar
                  </Button>

                  <Button
                    type="submit"
                    disabled={
                      isPending ||
                      isMissingDefaultSequence ||
                      isIssuerBlocked ||
                      seriesProblem !== null ||
                      (lockIssuer && !issuer.selected) ||
                      orderPrepayments.isLoading ||
                      isPrepaymentInvalid ||
                      isWaitingForPrepayments ||
                      (!isPrepaymentMode && linesWithoutValue.length > 0) ||
                      (nuevoRus && isInvoice)
                    }
                  >
                    {isPending ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Emitiendo...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="mr-2 h-4 w-4" />
                        {isPrepaymentMode ? "Emitir anticipo" : "Emitir a SUNAT"}
                      </>
                    )}
                  </Button>
                </DialogFooter>
              </form>
            </Form>
          </>
        )}

        {step === "pipeline" && (
          <>
            <DialogHeader className="px-6 py-5">
              <DialogTitle className="flex items-center gap-2 text-xl">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                Emitiendo comprobante...
              </DialogTitle>

              <DialogDescription>
                Venta {sale.orderNumber} — no cierres esta ventana
              </DialogDescription>
            </DialogHeader>

            <div className="px-6 pb-6">
              <EmisionPipeline steps={PIPELINE_STEPS} activeIndex={pipelineIndex} />
            </div>
          </>
        )}

        {step === "ok" && emitted && (
          <EmissionResult document={emitted} onClose={handleClose} onRetry={handleRetry} />
        )}

        {step === "bad" && (
          <>
            <div className="px-6 py-8 text-center">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-400">
                <AlertCircle className="h-7 w-7" />
              </div>

              <h3 className="text-lg font-bold">No se pudo emitir el comprobante</h3>

              <p className="mt-3 text-sm text-red-600">
                {emissionError ?? "SUNAT/OSE rechazó o no pudo procesar la solicitud."}
              </p>
            </div>

            <DialogFooter className="border-t px-6 py-4">
              <Button variant="ghost" onClick={handleClose}>
                Cerrar
              </Button>

              <Button onClick={handleRetry}>Corregir datos y reintentar</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
