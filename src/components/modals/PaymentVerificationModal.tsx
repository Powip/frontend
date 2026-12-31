"use client";
import LiveYapeReviews from "@/features/live/LiveYapeReviews";
import { canReviewLivePayments } from "@/features/live/liveService";
import {useAuth} from "@/contexts/AuthContext";

import { lazy, Suspense, useState, useEffect, useRef, useCallback } from "react";
import { usePathname } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DollarSign,
  FileText,
  Upload,
  Check,
  AlertCircle,
  ExternalLink,
  Loader2,
  Pencil,
  X,
} from "lucide-react";
import axios from "axios";
import axiosAuth from "@/lib/axiosAuth";
import { usePaymentProofPolicy } from "@/hooks/usePaymentProofPolicy";
import { proofDuplicateMessage, useOperationCheck } from "@/lib/paymentProofDuplicate";
import { mensajeDelServidor, nroOperacionValido, requiereNroYCaptura } from "@/lib/validarPagos";
import { toast } from "sonner";
import { reviewCorePayment, updateCorePaymentReceiptAmount, listFinanceQueue } from "@/services/crmOrderPanelService";
import { CRM_PAU_QUEUE_KEY } from "@/components/finanzas/CrmPauReceipts";
import { useCrmAccess } from "@/hooks/useCrmPlan";
import { useQuery } from "@tanstack/react-query";
import {
  getLeadPaymentCapabilities,
  captureLeadPayment,
  approveLeadPayment,
  rejectLeadPayment,
  changeLeadPaymentAmount,
  uploadLeadPaymentProof,
} from "@/services/leadPaymentsService";
import ProofDropzone from "@/components/modals/ProofDropzone";
import { safePaymentProof } from "@/components/commercial-leads/paymentPresentation";
import { notifyCommercialChange } from "@/utils/commercialOrders";
import { driverPaymentLabel } from "@/utils/driverPayment";
import { isCcConfirmableCod } from "@/utils/customerServiceOrderAccess";
import { leadCommandId } from "@/components/commercial-leads/lead-ui";
import type { CaptureLeadPaymentInput, LeadPaymentCapabilities } from "@/types/leadPayments";
import { orderMethodLabel } from "@/utils/paymentMethodLabel";
import { cuentaLabel, cuentasActivasDe, cuentasDePagoService } from "@/services/cuentasDePagoService";

interface Payment {
  id: string;
  paymentMethod: string;
  amount: number;
  status: "PENDING" | "PAID" | "LOST";
  paymentProofUrl?: string | null;
  notes?: string | null;
  /** "DRIVER_LINK": lo registró el repartidor desde su link (voucher o efectivo). */
  sourceProvider?: string | null;
  paymentDate: string;
  externalReference?: string | null;
  leadId?: string | null;
  leadPaymentVersion?: number | null;
  /** Cuenta de la tienda a la que llegó el pago (Yape Chantal, etc.), si se eligió al registrarlo. */
  cuentaDestinoId?: string | null;
}

// Mismo detalle del pedido que abre Ventas (columna Resumen → Ver). Se reutiliza, no se copia.
const OrderDetailModal = lazy(() => import("@/components/modals/CustomerServiceModal"));

interface OrderData {
  customerName?: string | null;
  storeId?: string;
  externalSource?: string;
  companyId?: string;
  commercialLeadId?: string | null;
  commercialStage?: "LEAD" | "SALE" | null;
  canalOrigen?: string | null;
  currency?: string | null;
  grandTotal: number;
  /** FEAT-44: lo que cobra su pedido vinculado, no este. */
  saldoVinculado: number;
  payments: Payment[];
}

interface PaymentVerificationModalProps {
  open: boolean;
  onClose: () => void;
  orderId: string;
  orderNumber: string;
  onPaymentUpdated?: () => void;
  /** Solo permitir aprobar pagos desde /finanzas */
  canApprove?: boolean;
}

const CUENTA_NINGUNA = "__ninguna__";

const PAYMENT_METHODS = [
  { value: "YAPE", label: "Yape" },
  { value: "PLIN", label: "Plin" },
  { value: "TRANSFERENCIA", label: "Transferencia" },
  { value: "EFECTIVO", label: "Efectivo" },
  { value: "CONTRA_ENTREGA", label: "Contra Entrega" },
  { value: "BCP", label: "BCP" },
  { value: "BANCO_NACION", label: "Banco de la Nación" },
  { value: "MERCADO_PAGO", label: "Mercado Pago" },
  { value: "POS", label: "POS" },
];

const PROOF_FILE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];
const PROOF_FILE_ACCEPT = PROOF_FILE_TYPES.join(",");

// La fecha de pago es la del comprobante (cuando el cliente pagó), en hora de
// Lima. Se guarda al mediodía para que ningún huso la corra al día anterior.
const PAYMENT_TZ = "America/Lima";

function todayInLima() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: PAYMENT_TZ }).format(new Date());
}

function paymentDateToInput(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: PAYMENT_TZ }).format(date);
}

function inputToPaymentDate(value: string) {
  return `${value}T12:00:00-05:00`;
}

function formatPaymentDate(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("es-PE", { timeZone: PAYMENT_TZ, day: "2-digit", month: "2-digit", year: "numeric" });
}

function validateProofFile(file: File) {
  if (!PROOF_FILE_TYPES.includes(file.type)) {
    toast.error("Tipo de archivo no permitido. Use JPG, PNG, WEBP o PDF.");
    return false;
  }
  if (file.size > 5 * 1024 * 1024) {
    toast.error("El archivo es muy grande. Máximo 5MB.");
    return false;
  }
  return true;
}

export default function PaymentVerificationModal({
  open,
  onClose,
  orderId,
  orderNumber,
  onPaymentUpdated,
  canApprove = false,
}: PaymentVerificationModalProps) {
  const {auth, hasPermission}=useAuth();
  const canRecordOrderPayment = ["CREATE_SALE", "EDIT_SALE", "APPROVE_PAYMENTS"].some(hasPermission);
  const [orderData, setOrderData] = useState<OrderData | null>(null);
  const [leadPaymentCaps, setLeadPaymentCaps] = useState<LeadPaymentCapabilities | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [orderDetailOpen, setOrderDetailOpen] = useState(false);
  // Pagos del Core que vienen de un comprobante de Pau: se decide por el id del pago, no por texto.
  // Solo empresas con acceso al CRM lo consultan; sin acceso, ningún pago es de Pau.
  const crmAllowed = useCrmAccess(open).data?.allowed === true;
  const pauReceiptsQuery = useQuery({
    queryKey: CRM_PAU_QUEUE_KEY,
    queryFn: () => listFinanceQueue("porval", "pau"),
    enabled: open && crmAllowed,
    retry: false,
    staleTime: 15_000,
  });
  const pauCorePaymentIds = new Set(
    (pauReceiptsQuery.data ?? []).map((r) => r.corePaymentId).filter((id): id is string => !!id),
  );
  const isPauPayment = (payment: { id: string }) => pauCorePaymentIds.has(payment.id);
  // Cuentas de la tienda para elegir a cuál llegó el pago. Si falla o no hay ninguna, la ventana queda igual que siempre.
  const storeAccountsQuery = useQuery({
    queryKey: ["payment-store-accounts"],
    queryFn: () => cuentasDePagoService.list(true),
    enabled: open,
    retry: false,
    staleTime: 30_000,
  });
  const storeAccounts = storeAccountsQuery.data;
  const [cuentaDestinoId, setCuentaDestinoId] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadingProofForId, setUploadingProofForId] = useState<string | null>(
    null,
  );
  const [processingPaymentId, setProcessingPaymentId] = useState<string | null>(
    null,
  );
  const [editingAmountForId, setEditingAmountForId] = useState<string | null>(
    null,
  );
  const [editAmountValue, setEditAmountValue] = useState("");
  const [savingAmountForId, setSavingAmountForId] = useState<string | null>(
    null,
  );
  const pathname = usePathname();
  const isCcRoute = pathname === "/atencion-cliente" || pathname.startsWith("/atencion-cliente/");
  const isCcCodOrder = isCcConfirmableCod(orderData?.canalOrigen);
  const isCodOrderOnCcRoute = isCcRoute && isCcCodOrder;
  const canRecordCcPayment = isCodOrderOnCcRoute && hasPermission("MANAGE_CUSTOMER_SERVICE");

  // Aprobar/rechazar pagos solo puede pasar desde /finanzas (directiva de
  // negocio, ver FIX-aprobacion-pagos-solo-finanzas). El resto de pantallas
  // que usan este modal siguen pudiendo crear pagos y subir comprobantes.
  const isAllowedRoute =
    pathname === "/finanzas" || pathname.startsWith("/finanzas/");
  const finalCanApprove = canApprove && isAllowedRoute && hasPermission("APPROVE_PAYMENTS");

  // Form states
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [paymentDateValue, setPaymentDateValue] = useState(todayInLima);
  const [operationCode, setOperationCode] = useState("");
  // Pagos cuyo aprobar devolvió 409 «comprobante repetido»: solo se pueden rechazar.
  const [repeatedPaymentIds, setRepeatedPaymentIds] = useState<Set<string>>(new Set());
  const operationCheck = useOperationCheck(paymentMethod, operationCode);
  const [editingDetailsForId, setEditingDetailsForId] = useState<string | null>(null);
  const [editDateValue, setEditDateValue] = useState("");
  const [editCodeValue, setEditCodeValue] = useState("");
  const [savingDetailsForId, setSavingDetailsForId] = useState<string | null>(null);
  const captureScope = `${auth?.company?.id ?? ""}:${auth?.user?.id ?? ""}:${orderId}`;
  const activeCaptureScope = useRef(captureScope);
  activeCaptureScope.current = captureScope;
  const leadCapture = useRef<{scope:string;leadId:string;input:CaptureLeadPaymentInput;file:File|null} | null>(null);
  const leadProofRetry = useRef<{scope:string;leadId:string;paymentId:string;file:File;input:CaptureLeadPaymentInput} | null>(null);
  const [captureFrozen, setCaptureFrozen] = useState(false);
  const isLeadOrder = orderData?.commercialStage === "LEAD" || captureFrozen;
  const canCaptureLead = Boolean(leadPaymentCaps?.enabled && leadPaymentCaps.canCapture);
  // ms-ventas no admite pagos de pedido en un Lead. En Shopify COD desde Gestión CC, quien puede capturar registra el adelanto por el Lead.
  const mayUseLeadCapture = isLeadOrder && (!isCcCodOrder || isCcRoute);
  const needsLeadCapture = (mayUseLeadCapture && (!isCcCodOrder || (canCaptureLead && Boolean(orderData?.commercialLeadId)))) || captureFrozen;
  // Validar pagos v2.0 (11.3): sin efectivo, Nº de operación y comprobante son obligatorios (el anticipo de Lead va por otra ruta).
  // El Nº de operación se pide siempre; la captura, salvo que el administrador exente el perfil (el servidor decide igual).
  const { exempt: perfilExento } = usePaymentProofPolicy();
  const nroObligatorio = !needsLeadCapture && requiereNroYCaptura(paymentMethod);
  const comprobanteObligatorio = nroObligatorio && !perfilExento;
  // Cuenta de destino: solo si la tienda tiene cuentas activas del método elegido. "" = automática (si hay una sola, esa);
  // CUENTA_NINGUNA = la persona eligió no indicarla. Sin cuentas, nada de esto se muestra ni se envía.
  // También vale para el anticipo de un Lead (pedido sin confirmar): ms-ventas lo guarda en la misma tabla de pagos.
  const cuentasDelMetodo = cuentasActivasDe(storeAccounts, paymentMethod);
  const cuentaElegida =
    cuentaDestinoId === CUENTA_NINGUNA
      ? ""
      : (cuentasDelMetodo.find((c) => c.id === cuentaDestinoId) ?? (cuentasDelMetodo.length === 1 ? cuentasDelMetodo[0] : undefined))?.id ?? "";
  const canRecord = needsLeadCapture ? canCaptureLead : canRecordOrderPayment || canRecordCcPayment;
  const activeOrderIdRef = useRef<string | null>(null);
  const orderRequestRef = useRef(0);
  const operationEpoch = useRef(0);
  const operationLocks = useRef(new Set<string>());
  useEffect(() => {
    setLeadPaymentCaps(null);
    if (!open || !mayUseLeadCapture) return;
    let active = true;
    void getLeadPaymentCapabilities().then((caps) => { if (active && activeCaptureScope.current === captureScope) setLeadPaymentCaps(caps); }).catch(() => { if (active) setLeadPaymentCaps(null); });
    return () => { active = false; };
  }, [open, mayUseLeadCapture, orderData?.commercialLeadId, captureScope]);
  const currentOperation = (epoch: number) =>
    operationEpoch.current === epoch && activeOrderIdRef.current === orderId;
  const paymentChanged = () => {
    notifyCommercialChange(orderData?.companyId, orderData?.commercialLeadId ?? undefined);
    void fetchOrderData();
    onPaymentUpdated?.();
  };

  const fetchOrderData = useCallback(async () => {
    if (!orderId || activeOrderIdRef.current !== orderId) return;

    const requestId = ++orderRequestRef.current;
    const isCurrentRequest = () =>
      activeOrderIdRef.current === orderId &&
      orderRequestRef.current === requestId;
    setIsLoading(true);
    try {
      const res = await axiosAuth.get(
        `${process.env.NEXT_PUBLIC_API_VENTAS}/order-header/${orderId}`,
      );
      if (!isCurrentRequest()) return;
      setOrderData({
        customerName: res.data.customer?.fullName ?? null,
        storeId: res.data.storeId,
        externalSource: res.data.externalSource,
        companyId: res.data.companyId || res.data.customer?.companyId,
        commercialLeadId: res.data.commercialLeadId,
        commercialStage: res.data.commercialStage,
        canalOrigen: res.data.canalOrigen,
        currency: res.data.currency,
        grandTotal: Number(res.data.grandTotal),
        saldoVinculado: Number(res.data.saldoVinculado) || 0,
        payments: res.data.payments || [],
      });
    } catch (error) {
      if (!isCurrentRequest()) return;
      console.error("Error cargando datos de la orden", error);
      toast.error("Error al cargar datos de la orden");
    } finally {
      if (isCurrentRequest()) setIsLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    operationEpoch.current += 1;
    activeOrderIdRef.current = open ? orderId : null;
    if (open && orderId) {
      setOrderData(null);
      fetchOrderData();
      if (leadCapture.current?.scope !== captureScope) leadCapture.current = null;
      if (leadProofRetry.current?.scope !== captureScope) leadProofRetry.current = null;
      const previous = leadCapture.current || leadProofRetry.current;
      setAmount(previous ? String(previous.input.amount) : "");
      setPaymentMethod(previous?.input.paymentMethod || "");
      setCuentaDestinoId("");
      setFile(previous?.file || null);
      setCaptureFrozen(Boolean(previous));
      setEditingAmountForId(null);
      setEditAmountValue("");
      setSavingAmountForId(null);
      setProcessingPaymentId(null);
      setUploadingProofForId(null);
      setIsSubmitting(false);
    }
    return () => {
      activeOrderIdRef.current = null;
      orderRequestRef.current += 1;
      operationEpoch.current += 1;
    };
  }, [open, orderId, fetchOrderData, captureScope]);

  const totalPaid =
    orderData?.payments
      .filter((p) => p.status === "PAID")
      .reduce((sum, p) => sum + Number(p.amount), 0) || 0;

  const pendingPayments =
    orderData?.payments.filter((p) => p.status === "PENDING") || [];

  const pendingAmount = Math.round(((orderData?.grandTotal || 0) - (orderData?.saldoVinculado || 0) - totalPaid) * 100) / 100;

  const handleSubmitPayment = async () => {
    if(!canRecord)return;
    const epoch = operationEpoch.current;
    const lockKey = `${epoch}:new`;
    if (!currentOperation(epoch) || operationLocks.current.has(lockKey)) return;
    if (!amount || !paymentMethod) {
      toast.warning("Completa el monto y método de pago");
      return;
    }

    const numericAmount = parseFloat(amount);
    if (isNaN(numericAmount) || numericAmount <= 0) {
      toast.warning("El monto debe ser un número válido mayor a 0");
      return;
    }
    if (!needsLeadCapture) {
      if (requiereNroYCaptura(paymentMethod)) {
        if (!nroOperacionValido(operationCode)) {
          toast.warning("Falta el Nº de operación. Es obligatorio si no es efectivo.");
          return;
        }
        if (!file && !perfilExento) {
          toast.warning("Falta el comprobante. Es obligatorio si no es efectivo.");
          return;
        }
      }
      if (!paymentDateValue) {
        toast.warning("Indica la fecha de pago");
        return;
      }
      if (paymentDateValue > todayInLima()) {
        toast.warning("La fecha de pago no puede ser futura");
        return;
      }
    }

    operationLocks.current.add(lockKey);
    setIsSubmitting(true);
    try {
      if (needsLeadCapture) {
        if (!orderData?.commercialLeadId || !orderData.currency || !/^[A-Z]{3}$/.test(orderData.currency)) throw new Error("Revisa la moneda y el Lead vinculado antes de registrar el anticipo.");
        const isCurrentCapture = () => currentOperation(epoch) && activeCaptureScope.current === captureScope;
        const proofRetry = leadProofRetry.current;
        if (proofRetry) {
          if (proofRetry.scope !== captureScope) return;
          // Same capture replay is a scoped read of its current version, without granting ledger read or creating a second payment.
          const payment = await captureLeadPayment(proofRetry.leadId, proofRetry.input);
          if (!isCurrentCapture()) return;
          if (payment.id !== proofRetry.paymentId) throw new Error("La captura ya no identifica el mismo anticipo. Revísalo desde el Lead.");
          if (!payment?.leadPaymentVersion) throw new Error("Actualiza el anticipo antes de volver a adjuntar su comprobante.");
          await uploadLeadPaymentProof(proofRetry.leadId, proofRetry.paymentId, payment.leadPaymentVersion, proofRetry.file);
          if (!isCurrentCapture()) return;
          leadProofRetry.current = null;
        } else {
          if (!leadCapture.current) leadCapture.current = {scope:captureScope,leadId:orderData.commercialLeadId,input:{captureId:leadCommandId(),amount:numericAmount,currency:orderData.currency,paymentMethod:paymentMethod as CaptureLeadPaymentInput["paymentMethod"],...(cuentaElegida?{cuentaDestinoId:cuentaElegida}:{})},file};
          const operation = leadCapture.current;
          if (operation.scope !== captureScope) return;
          setCaptureFrozen(true);
          const payment = await captureLeadPayment(operation.leadId, operation.input);
          if (!isCurrentCapture()) return;
          leadCapture.current = null;
          if (operation.file) {
            leadProofRetry.current = {scope:captureScope,leadId:operation.leadId,paymentId:payment.id,file:operation.file,input:operation.input};
            if (!payment.leadPaymentVersion) throw new Error("El anticipo quedó guardado. Actualiza su versión antes de adjuntar el comprobante.");
            await uploadLeadPaymentProof(operation.leadId,payment.id,payment.leadPaymentVersion,operation.file);
            if (!isCurrentCapture()) return;
            leadProofRetry.current = null;
          }
        }
        setCaptureFrozen(false);
        setAmount("");setPaymentMethod("");setCuentaDestinoId("");setFile(null);
        toast.success("Anticipo registrado. La compra sigue pendiente de confirmación del vendedor.");
        paymentChanged();
        return;
      }
      const formData = new FormData();
      formData.append("amount", numericAmount.toString());
      formData.append("paymentMethod", paymentMethod);
      if (paymentDateValue) {
        formData.append("paymentDate", inputToPaymentDate(paymentDateValue));
      }
      if (operationCode.trim()) {
        formData.append("externalReference", operationCode.trim());
      }

      if (cuentaElegida) {
        formData.append("cuentaDestinoId", cuentaElegida);
      }

      if (file) {
        formData.append("file", file);
      }

      await axiosAuth.post(
        `${process.env.NEXT_PUBLIC_API_VENTAS}/payments/orders/${orderId}/payments/with-proof`,
        formData,
        {
          headers: {
            "Content-Type": "multipart/form-data",
          },
        },
      );

      if (!currentOperation(epoch)) return;
      toast.success("Pago registrado correctamente");
      setAmount("");
      setPaymentMethod("");
      setCuentaDestinoId("");
      setFile(null);
      setPaymentDateValue(todayInLima());
      setOperationCode("");
      paymentChanged();
    } catch (error) {
      if (!currentOperation(epoch)) return;
      console.error("Error registrando pago", error);
      const repeated = proofDuplicateMessage(error);
      if (repeated) {
        toast.error(repeated);
        return;
      }
      toast.error(leadProofRetry.current ? "El anticipo ya está guardado. Reintenta sólo el comprobante, sin crear otro pago." : leadCapture.current ? "No se pudo confirmar la respuesta. El reintento conserva el mismo anticipo y comando." : mensajeDelServidor(error, "Error al registrar el pago"));
    } finally {
      operationLocks.current.delete(lockKey);
      if (currentOperation(epoch)) setIsSubmitting(false);
    }
  };

  const handleApprovePayment = async (paymentId: string) => {
    const epoch = operationEpoch.current;
    const lockKey = `${epoch}:${paymentId}`;
    if (
      !finalCanApprove ||
      !currentOperation(epoch) ||
      operationLocks.current.has(lockKey)
    )
      return;
    operationLocks.current.add(lockKey);
    setProcessingPaymentId(paymentId);
    try {
      const payment = orderData?.payments.find((p) => p.id === paymentId);
      if (payment?.leadId) {
        if (!payment.leadPaymentVersion)
          throw new Error(
            "Actualiza el pago para consultar su versión vigente.",
          );
        await approveLeadPayment(payment.leadId, paymentId, {
          version: payment.leadPaymentVersion,
        });
      } else {
        // Pago de Pau: CRM aprueba el pago y hace sus efectos (venta cobrada, aviso, «Validado por Pau»).
        const crmReview =
          payment && isPauPayment(payment)
            ? await reviewCorePayment(paymentId, true)
            : null;
        if (!crmReview) {
          await axiosAuth.patch(
            `${process.env.NEXT_PUBLIC_API_VENTAS}/payments/payments/${paymentId}/approve`,
          );
        }
      }
      if (!currentOperation(epoch)) return;
      toast.success("Pago aprobado");
      paymentChanged();
    } catch (error) {
      if (!currentOperation(epoch)) return;
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;
      const repeated = proofDuplicateMessage(error);
      if (repeated) {
        toast.error(repeated);
        setRepeatedPaymentIds((prev) => new Set(prev).add(paymentId));
      } else if (status === 403) {
        toast.error("No tenés permiso para aprobar pagos");
      } else {
        console.error("Error aprobando pago", error);
        toast.error("Error al aprobar el pago");
      }
    } finally {
      operationLocks.current.delete(lockKey);
      if (currentOperation(epoch)) setProcessingPaymentId(null);
    }
  };

  const handleRejectPayment = async (paymentId: string, repeated = false) => {
    const rejectNotes = repeated ? "Comprobante repetido" : "Pago rechazado";
    const epoch = operationEpoch.current;
    const lockKey = `${epoch}:${paymentId}`;
    if (
      !finalCanApprove ||
      !currentOperation(epoch) ||
      operationLocks.current.has(lockKey)
    )
      return;
    if (
      !confirm(
        "¿Estás seguro de rechazar este pago? El pago quedará marcado como PERDIDO.",
      )
    ) {
      return;
    }
    operationLocks.current.add(lockKey);
    setProcessingPaymentId(paymentId);
    try {
      const payment = orderData?.payments.find((p) => p.id === paymentId);
      if (payment?.leadId) {
        if (!payment.leadPaymentVersion)
          throw new Error(
            "Actualiza el pago para consultar su versión vigente.",
          );
        await rejectLeadPayment(payment.leadId, paymentId, {
          version: payment.leadPaymentVersion,
          notes: rejectNotes,
        });
      } else {
        const crmReview =
          payment && isPauPayment(payment)
            ? await reviewCorePayment(paymentId, false, rejectNotes)
            : null;
        if (!crmReview) {
          await axiosAuth.patch(
            `${process.env.NEXT_PUBLIC_API_VENTAS}/payments/payments/${paymentId}/reject`,
            { notes: rejectNotes },
          );
        }
      }
      if (!currentOperation(epoch)) return;
      toast.success("Pago rechazado");
      paymentChanged();
    } catch (error) {
      if (!currentOperation(epoch)) return;
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;
      if (status === 403) {
        toast.error("No tenés permiso para rechazar pagos");
      } else {
        console.error("Error rechazando pago", error);
        toast.error("Error al rechazar el pago");
      }
    } finally {
      operationLocks.current.delete(lockKey);
      if (currentOperation(epoch)) setProcessingPaymentId(null);
    }
  };

  const handleStartEditAmount = (payment: Payment) => {
    setEditingAmountForId(payment.id);
    setEditAmountValue(String(Number(payment.amount)));
  };

  const handleCancelEditAmount = () => {
    setEditingAmountForId(null);
    setEditAmountValue("");
  };

  const handleUpdatePaymentAmount = async (paymentId: string) => {
    if(!canRecord)return;
    const epoch = operationEpoch.current;
    const lockKey = `${epoch}:${paymentId}`;
    if (
      !finalCanApprove ||
      !currentOperation(epoch) ||
      operationLocks.current.has(lockKey)
    )
      return;
    const numericAmount = parseFloat(editAmountValue);
    if (isNaN(numericAmount) || numericAmount <= 0) {
      toast.warning("El monto debe ser un número válido mayor a 0");
      return;
    }

    operationLocks.current.add(lockKey);
    setSavingAmountForId(paymentId);
    try {
      const payment = orderData?.payments.find((p) => p.id === paymentId);
      if (payment?.leadId) {
        if (!payment.leadPaymentVersion)
          throw new Error(
            "Actualiza el pago para consultar su versión vigente.",
          );
        await changeLeadPaymentAmount(payment.leadId, paymentId, {
          version: payment.leadPaymentVersion,
          amount: numericAmount,
        });
      } else {
        await axiosAuth.patch(
          `${process.env.NEXT_PUBLIC_API_VENTAS}/payments/payments/${paymentId}`,
          { amount: numericAmount },
        );
        // Si el pago es de Pau, el aviso de aprobación usa el monto corregido.
        if (payment && isPauPayment(payment)) {
          await updateCorePaymentReceiptAmount(paymentId, numericAmount);
        }
      }
      if (!currentOperation(epoch)) return;
      toast.success("Monto del pago actualizado");
      setEditingAmountForId(null);
      setEditAmountValue("");
      paymentChanged();
    } catch (error) {
      if (!currentOperation(epoch)) return;
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;
      if (status === 400) {
        toast.error(
          "No se puede editar el monto: el pago ya no está pendiente.",
        );
      } else {
        console.error("Error actualizando el monto del pago", error);
        toast.error("Error al actualizar el monto del pago");
      }
      fetchOrderData();
    } finally {
      operationLocks.current.delete(lockKey);
      if (currentOperation(epoch)) setSavingAmountForId(null);
    }
  };

  const handleUploadProofToPayment = async (
    paymentId: string,
    proofFile: File,
  ) => {
    if(!canRecord)return;
    const epoch = operationEpoch.current;
    const lockKey = `${epoch}:${paymentId}`;
    if (!currentOperation(epoch) || operationLocks.current.has(lockKey)) return;
    operationLocks.current.add(lockKey);
    setUploadingProofForId(paymentId);
    try {
      const formData = new FormData();
      formData.append("file", proofFile);

      const payment = orderData?.payments.find((p) => p.id === paymentId);
      if (payment?.leadId) {
        if (!payment.leadPaymentVersion)
          throw new Error(
            "Actualiza el pago para consultar su versión vigente.",
          );
        await uploadLeadPaymentProof(
          payment.leadId,
          paymentId,
          payment.leadPaymentVersion,
          proofFile,
        );
      } else {
        await axiosAuth.patch(
          `${process.env.NEXT_PUBLIC_API_VENTAS}/payments/payments/${paymentId}/upload-proof`,
          formData,
          { headers: { "Content-Type": "multipart/form-data" } },
        );
      }

      if (!currentOperation(epoch)) return;
      toast.success("Comprobante subido correctamente");
      paymentChanged();
    } catch (error) {
      if (!currentOperation(epoch)) return;
      console.error("Error subiendo comprobante", error);
      toast.error(proofDuplicateMessage(error) ?? "Error al subir el comprobante");
    } finally {
      operationLocks.current.delete(lockKey);
      if (currentOperation(epoch)) setUploadingProofForId(null);
    }
  };

  const canEditDetails = (payment: Payment) => canRecord && !payment.leadId;

  const handleStartEditDetails = (payment: Payment) => {
    setEditingDetailsForId(payment.id);
    setEditDateValue(paymentDateToInput(payment.paymentDate));
    setEditCodeValue(payment.externalReference ?? "");
  };

  const handleSaveDetails = async (paymentId: string) => {
    const epoch = operationEpoch.current;
    const lockKey = `${epoch}:details:${paymentId}`;
    if (!currentOperation(epoch) || operationLocks.current.has(lockKey)) return;
    if (!editDateValue) {
      toast.warning("Indica la fecha de pago");
      return;
    }
    if (editDateValue > todayInLima()) {
      toast.warning("La fecha de pago no puede ser futura");
      return;
    }
    operationLocks.current.add(lockKey);
    setSavingDetailsForId(paymentId);
    try {
      await axiosAuth.patch(
        `${process.env.NEXT_PUBLIC_API_VENTAS}/payments/payments/${paymentId}/details`,
        {
          paymentDate: inputToPaymentDate(editDateValue),
          externalReference: editCodeValue.trim() || null,
        },
      );
      if (!currentOperation(epoch)) return;
      toast.success("Datos del pago actualizados");
      setEditingDetailsForId(null);
      paymentChanged();
    } catch (error) {
      if (!currentOperation(epoch)) return;
      console.error("Error actualizando datos del pago", error);
      toast.error("No se pudieron guardar la fecha y el código de operación");
    } finally {
      operationLocks.current.delete(lockKey);
      if (currentOperation(epoch)) setSavingDetailsForId(null);
    }
  };

  const cuentaDelPago = (payment: Payment) =>
    payment.cuentaDestinoId ? storeAccounts?.find((c) => c.id === payment.cuentaDestinoId) : undefined;

  const renderPaymentDetails = (payment: Payment) => {
    if (editingDetailsForId === payment.id) {
      const saving = savingDetailsForId === payment.id;
      const isShopifyOrder = orderData?.externalSource === "shopify";
      return (
        <div className="mt-1 space-y-1.5">
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-0.5">
            <Label htmlFor={`edit-date-${payment.id}`} className="text-xs">Fecha de pago</Label>
            <Input
              id={`edit-date-${payment.id}`}
              type="date"
              max={todayInLima()}
              value={editDateValue}
              onChange={(e) => setEditDateValue(e.target.value)}
              className="h-8 w-36"
              disabled={saving}
            />
          </div>
          <div className="space-y-0.5">
            <Label htmlFor={`edit-code-${payment.id}`} className="text-xs">Código de operación</Label>
            <Input
              id={`edit-code-${payment.id}`}
              value={editCodeValue}
              maxLength={150}
              onChange={(e) => setEditCodeValue(e.target.value)}
              className="h-8 w-36"
              disabled={saving}
            />
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-8 bg-green-50 hover:bg-green-100 text-green-600"
            disabled={saving}
            onClick={() => handleSaveDetails(payment.id)}
          >
            {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : "Guardar"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-8"
            disabled={saving}
            onClick={() => setEditingDetailsForId(null)}
          >
            Cancelar
          </Button>
        </div>
        {isShopifyOrder && (
          <p role="alert" className="flex items-start gap-1 text-xs text-amber-700">
            <AlertCircle className="mt-px h-3 w-3 shrink-0" />
            <span>
              Este pago viene de Shopify. Si editas el código de operación, Shopify no lo reconocerá al actualizar.
            </span>
          </p>
        )}
        </div>
      );
    }
    const date = formatPaymentDate(payment.paymentDate);
    const code = payment.externalReference?.trim();
    return (
      <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        <span>Pagado el {date || "—"}</span>
        <span>· Op. {code || "—"}</span>
        {cuentaDelPago(payment) && <span data-testid="pago-cuenta">· Cuenta: {cuentaLabel(cuentaDelPago(payment)!)}</span>}
        {canEditDetails(payment) && (
          <button
            type="button"
            className="flex items-center gap-0.5 text-blue-600 hover:underline"
            onClick={() => handleStartEditDetails(payment)}
          >
            <Pencil className="h-3 w-3" />
            {code ? "Editar" : "Completar"}
          </button>
        )}
      </div>
    );
  };

  const renderProofUpload = (payment: Payment) => (
    <ProofDropzone
      variant="compact"
      accept={PROOF_FILE_ACCEPT}
      validate={validateProofFile}
      disabled={!canRecord}
      busy={uploadingProofForId === payment.id}
      onFile={(f) => {
        if (f) handleUploadProofToPayment(payment.id, f);
      }}
    />
  );

  const formatCurrency = (value: number) => {
    const label =
      orderData?.currency === "PEN" ||
      (!orderData?.currency && !orderData?.commercialLeadId)
        ? "S/"
        : orderData?.currency || "Moneda no informada";
    return `${label} ${value.toFixed(2)}`;
  };

  const handleClose = () => {
    onClose();
  };

  if (orderData?.externalSource === "POWIP_LIVE" && orderData.storeId) return <Dialog open={open} onOpenChange={value => { if (!value) handleClose(); }}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Pagos · {orderNumber}</DialogTitle></DialogHeader><LiveYapeReviews storeId={orderData.storeId} orderId={orderId} canReview={canReviewLivePayments(auth?.user)} onUpdated={paymentChanged}/></DialogContent></Dialog>;
  return (
    <Dialog open={open} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="sm:max-w-[550px] max-h-[85vh] flex flex-col">
        {orderData?.commercialLeadId && !isCodOrderOnCcRoute ? (
          <a
            className="text-sm underline"
            href={`/leads-comerciales?leadId=${encodeURIComponent(orderData.commercialLeadId)}`}
          >
            Consultar el Lead y sus anticipos originales
          </a>
        ) : null}
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <DollarSign className="h-5 w-5 text-primary" />
            Gestión de Pagos - Orden #{orderNumber}
          </DialogTitle>
          <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>Cliente: {orderData?.customerName ?? "—"}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setOrderDetailOpen(true)}
            >
              <FileText className="mr-1 h-4 w-4" />
              Ver
            </Button>
          </div>
        </DialogHeader>
        {/* Detalle del pedido: mismo componente que Ventas › Ver. Se abre encima y el modal de pagos
            sigue montado, así lo escrito (monto, motivo) no se pierde al volver. */}
        {orderDetailOpen && (
          <Suspense fallback={null}>
            <OrderDetailModal
              open
              orderId={orderId}
              onClose={() => setOrderDetailOpen(false)}
              onOrderUpdated={paymentChanged}
              showTracking
            />
          </Suspense>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center h-32 text-muted-foreground">
            Cargando...
          </div>
        ) : (
          <div className="space-y-4 overflow-y-auto">
            {/* Resumen */}
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-muted rounded-lg p-3 text-center">
                <p className="text-xs text-muted-foreground">Total</p>
                <p className="font-bold text-lg">
                  {formatCurrency(orderData?.grandTotal || 0)}
                </p>
              </div>
              <div className="bg-green-50 rounded-lg p-3 text-center">
                <p className="text-xs text-muted-foreground">Pagado</p>
                <p className="font-bold text-lg text-green-600">
                  {formatCurrency(totalPaid)}
                </p>
              </div>
              <div
                className={`rounded-lg p-3 text-center ${pendingAmount > 0 ? "bg-amber-50" : "bg-green-50"}`}
              >
                <p className="text-xs text-muted-foreground">Saldo</p>
                <p
                  className={`font-bold text-lg ${pendingAmount > 0 ? "text-amber-600" : "text-green-600"}`}
                >
                  {formatCurrency(pendingAmount)}
                </p>
              </div>
            </div>

            {/* Pagos pendientes de aprobación */}
            {pendingPayments.length > 0 && (
              <div className="border rounded-lg p-3">
                <h4 className="font-medium text-sm mb-2 flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 text-amber-500" />
                  Pagos Pendientes de Aprobación
                </h4>
                <div className="space-y-2">
                  {pendingPayments.map((payment) => (
                    <div
                      key={payment.id}
                      className="bg-amber-50 rounded-md p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          {editingAmountForId === payment.id ? (
                            <div className="flex items-center gap-2">
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                value={editAmountValue}
                                onChange={(e) =>
                                  setEditAmountValue(e.target.value)
                                }
                                className="h-8 w-28"
                                disabled={!canRecord||savingAmountForId === payment.id}
                              />
                              <span className="text-sm text-amber-900">
                                {orderMethodLabel(payment.paymentMethod)}
                              </span>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 bg-green-50 hover:bg-green-100 text-green-600"
                                disabled={!canRecord||savingAmountForId === payment.id}
                                onClick={() =>
                                  handleUpdatePaymentAmount(payment.id)
                                }
                              >
                                {savingAmountForId === payment.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  "Guardar"
                                )}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8"
                                disabled={!canRecord||savingAmountForId === payment.id}
                                onClick={handleCancelEditAmount}
                              >
                                Cancelar
                              </Button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-medium text-amber-900">
                                {formatCurrency(Number(payment.amount))} -{" "}
                                {orderMethodLabel(payment.paymentMethod)}
                              </p>
                              {finalCanApprove && (payment.leadId || hasPermission("VIEW_FINANCES")) && (
                                <button
                                  type="button"
                                  className="text-xs text-amber-700 hover:underline flex items-center gap-0.5"
                                  onClick={() => handleStartEditAmount(payment)}
                                >
                                  <Pencil className="h-3 w-3" />
                                  Corregir monto
                                </button>
                              )}
                            </div>
                          )}
                          {renderPaymentDetails(payment)}
                          {driverPaymentLabel(payment) && (
                            <span className="mt-1 inline-flex rounded-full bg-[#C0DDDE] px-2 py-0.5 text-xs font-semibold text-[#027778]">
                              {driverPaymentLabel(payment)}
                            </span>
                          )}
                          {payment.paymentProofUrl ? (
                            <a
                              href={
                                safePaymentProof(payment.paymentProofUrl) ||
                                undefined
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-blue-600 hover:underline flex items-center gap-1"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Ver comprobante
                            </a>
                          ) : (
                            <span className="text-xs text-amber-600">
                              Sin comprobante adjunto
                            </span>
                          )}
                        </div>
                        {finalCanApprove &&
                          editingAmountForId !== payment.id && (
                            <div className="flex gap-1">
                              {repeatedPaymentIds.has(payment.id) ? (
                                <span role="alert" className="mr-2 self-center text-xs text-red-700">
                                  Comprobante repetido: no se puede aprobar.
                                </span>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="bg-green-50 hover:bg-green-100 text-green-600"
                                  disabled={processingPaymentId === payment.id}
                                  onClick={() => handleApprovePayment(payment.id)}
                                >
                                  <Check className="h-4 w-4 mr-1" />
                                  Aprobar
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                className="bg-red-50 hover:bg-red-100 text-red-600"
                                disabled={processingPaymentId === payment.id}
                                onClick={() =>
                                  handleRejectPayment(payment.id, repeatedPaymentIds.has(payment.id))
                                }
                              >
                                <X className="h-4 w-4 mr-1" />
                                {repeatedPaymentIds.has(payment.id) ? "Rechazar · Comprobante repetido" : "Rechazar"}
                              </Button>
                            </div>
                          )}
                      </div>

                      {/* Botón para subir comprobante si no tiene */}
                      {!payment.paymentProofUrl && renderProofUpload(payment)}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Lista de pagos aprobados */}
            {(orderData?.payments.filter((p) => p.status === "PAID").length ??
              0) > 0 && (
              <div className="border rounded-lg p-3">
                <h4 className="font-medium text-sm mb-2">Pagos Aprobados</h4>
                <div className="space-y-1">
                  {orderData?.payments
                    .filter((p) => p.status === "PAID")
                    .map((payment) => (
                      <div
                        key={payment.id}
                        className="flex items-center justify-between text-sm py-2 border-b last:border-0"
                      >
                        <div className="flex flex-col gap-0.5">
                          <span>
                            {formatCurrency(Number(payment.amount))} -{" "}
                            {orderMethodLabel(payment.paymentMethod)}
                          </span>
                          {renderPaymentDetails(payment)}
                          {driverPaymentLabel(payment) && (
                            <span className="mt-1 inline-flex rounded-full bg-[#C0DDDE] px-2 py-0.5 text-xs font-semibold text-[#027778]">
                              {driverPaymentLabel(payment)}
                            </span>
                          )}
                          {payment.paymentProofUrl ? (
                            <a
                              href={
                                safePaymentProof(payment.paymentProofUrl) ||
                                undefined
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-blue-600 hover:underline flex items-center gap-1"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Ver comprobante
                            </a>
                          ) : (
                            <>
                              <span className="text-xs text-muted-foreground italic">
                                Sin comprobante adjunto
                              </span>
                              {renderProofUpload(payment)}
                            </>
                          )}
                        </div>
                        <span className="text-green-600 text-xs font-medium">
                          ✓ Aprobado
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* Formulario para nuevo pago */}
            {pendingAmount > 0 && (
              <div className="border rounded-lg p-4 bg-muted/30">
                <h4 className="font-medium text-sm mb-3">
                  Registrar Nuevo Pago
                </h4>
                {orderData?.commercialStage === "LEAD" && leadPaymentCaps && !canRecord && <p role="status" className="mb-3 text-sm text-muted-foreground">La captura de anticipos no está habilitada para esta cuenta.</p>}
                <div className="space-y-3">
                  <div inert={captureFrozen}>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="amount">Monto *</Label>
                      <Input
                        id="amount"
                        type="number"
                        step="0.01"
                        placeholder={`Saldo: ${pendingAmount.toFixed(2)}`}
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="method">Método *</Label>
                      <Select
                        value={paymentMethod}
                        onValueChange={(value) => {
                          setPaymentMethod(value);
                          setCuentaDestinoId("");
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Seleccionar..." />
                        </SelectTrigger>
                        <SelectContent>
                          {PAYMENT_METHODS.map((m) => (
                            <SelectItem key={m.value} value={m.value}>
                              {m.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {cuentasDelMetodo.length > 0 && (
                    <div className="mt-3 space-y-1" data-testid="pago-cuenta-destino">
                      <Label htmlFor="cuenta-destino">Cuenta</Label>
                      <Select
                        value={cuentaElegida || CUENTA_NINGUNA}
                        onValueChange={setCuentaDestinoId}
                      >
                        <SelectTrigger id="cuenta-destino">
                          <SelectValue placeholder="Seleccionar..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={CUENTA_NINGUNA}>Sin indicar cuenta</SelectItem>
                          {cuentasDelMetodo.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {cuentaLabel(c)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {!needsLeadCapture && (
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="payment-date">Fecha de pago *</Label>
                        <Input
                          id="payment-date"
                          type="date"
                          max={todayInLima()}
                          value={paymentDateValue}
                          onChange={(e) => setPaymentDateValue(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="operation-code">Código de operación{requiereNroYCaptura(paymentMethod) ? " *" : ""}</Label>
                        <Input
                          id="operation-code"
                          placeholder="Nº de operación"
                          maxLength={150}
                          value={operationCode}
                          onChange={(e) => setOperationCode(e.target.value)}
                          aria-invalid={operationCheck.state === "duplicate"}
                        />
                        {operationCheck.state === "duplicate" && (
                          <p role="alert" className="text-xs text-red-700">
                            {operationCheck.message}
                          </p>
                        )}
                        {operationCheck.state === "warning" && (
                          <p role="status" className="text-xs text-amber-700" data-testid="pago-aviso-codigo-corto">
                            {operationCheck.message}
                          </p>
                        )}
                        {operationCheck.state === "ok" && (
                          <p role="status" className="text-xs text-green-700">
                            {operationCheck.message}
                          </p>
                        )}
                        {requiereNroYCaptura(paymentMethod) && !nroOperacionValido(operationCode) && (
                          <p className="text-xs text-red-700" data-testid="pago-falta-nro">
                            Falta el Nº de operación. Es obligatorio si no es efectivo.
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="mt-4 space-y-2">
                    <Label>{comprobanteObligatorio ? "Comprobante *" : "Comprobante (opcional)"}</Label>
                    <ProofDropzone
                      variant="full"
                      testId="pago-zona-comprobante"
                      inputLabel={comprobanteObligatorio ? "Comprobante *" : "Comprobante (opcional)"}
                      inputId="proof"
                      file={file}
                      onFile={setFile}
                      accept={PROOF_FILE_ACCEPT}
                      validate={validateProofFile}
                      disabled={!canRecord || captureFrozen}
                      globalPaste
                    />
                    {comprobanteObligatorio && !file && (
                      <p className="text-xs text-red-700" data-testid="pago-falta-comprobante">
                        Falta el comprobante. Es obligatorio si no es efectivo.
                      </p>
                    )}
                  </div>

                  </div>
                  {captureFrozen && <p role="status" className="text-xs">El reintento conserva el mismo anticipo. Si ya se guardó, sólo se adjunta su comprobante.</p>}
                  <Button
                    onClick={handleSubmitPayment}
                    disabled={!canRecord || isSubmitting || !amount || !paymentMethod || operationCheck.state === "duplicate" || ((nroObligatorio && !nroOperacionValido(operationCode)) || (comprobanteObligatorio && !file))}
                    className="w-full"
                  >
                    {isSubmitting ? (
                      "Registrando..."
                    ) : (
                      <>
                        <Upload className="h-4 w-4 mr-2" />
                        {captureFrozen ? leadProofRetry.current ? "Reintentar comprobante" : "Reintentar anticipo" : "Registrar Pago"}
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}

            {pendingAmount <= 0 && (
              <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-center">
                <p className="text-green-700 font-medium">
                  ✓ Esta orden está completamente pagada
                </p>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
