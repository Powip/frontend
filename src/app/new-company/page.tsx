"use client";
import axiosAuth from "@/lib/axiosAuth";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import Image from "next/image";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { Building2, Upload, Check, ArrowRight, ArrowLeft } from "lucide-react";
import { Currency, currencyOptions } from "@/enum/Currency";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { fetchUserCompany } from "@/services/companyService";
import { Label } from "@/components/ui/label";
import { BusinessQuestions } from "@/components/onboarding/BusinessQuestions";
import { businessQuestionErrors, type BusinessQuestionAnswers } from "@/lib/onboardingQuestions";
import { takeLinkCode } from "@/lib/shopifyLinkCode";

interface FormData extends BusinessQuestionAnswers {
  companyName: string;
  description: string;
  logo: File | null;
  cuit: string;
  billingAddress: string;
  phone: string;
  email: string;
  currency: Currency;
}

/** Límite de ms-company (ParseFilePipe maxSize 1000000). */
const LOGO_MAX_BYTES = 1_000_000;

function isValidTaxId(value: string): boolean {
  const taxId = value.trim();
  return !taxId || /^(?:\d{11}|\d{2}-\d{8}-\d)$/.test(taxId);
}

const STEPS = [
  { num: 1, name: "Tu empresa" },
  { num: 2, name: "Tu operación" },
  { num: 3, name: "Facturación" },
];

function CompanyProgress({ currentStep }: { currentStep: number }) {
  return (
    <div className="flex items-center gap-0 mb-8">
      {STEPS.map((step, idx) => {
        const isCompleted = step.num < currentStep;
        const isCurrent = step.num === currentStep;

        return (
          <div
            key={step.num}
            className="flex items-center flex-1 last:flex-none"
          >
            <div className="flex flex-col items-center gap-1.5">
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold transition duration-300"
                style={{
                  background: isCompleted
                    ? "#e9f5f3"
                    : isCurrent
                      ? "var(--primary)"
                      : "#f3f4f6",
                  color: isCompleted
                    ? "#008a7b"
                    : isCurrent
                      ? "white"
                      : "#9ca3af",
                  boxShadow: isCurrent
                    ? "0 0 0 4px color-mix(in srgb, var(--primary) 12%, transparent)"
                    : "none",
                }}
              >
                {isCompleted ? <Check className="w-4 h-4" /> : step.num}
              </div>
              <span
                className="text-xs font-medium whitespace-nowrap"
                style={{
                  color: isCompleted
                    ? "#008a7b"
                    : isCurrent
                      ? "var(--primary)"
                      : "#9ca3af",
                }}
              >
                {step.name}
              </span>
            </div>

            {idx < STEPS.length - 1 && (
              <div
                className="flex-1 h-0.5 mb-5 mx-1 transition duration-300"
                style={{
                  background:
                    step.num < currentStep
                      ? "linear-gradient(90deg, var(--brand-accent), var(--primary))"
                      : "#e5e7eb",
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function NewCompanyPage() {
  const { auth, updateCompany, setSelectedStore, refreshSession } = useAuth();
  const router = useRouter();

  const [step, setStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [formData, setFormData] = useState<FormData>({
    companyName: "",
    description: "",
    logo: null,
    cuit: "",
    billingAddress: "",
    phone: "",
    email: "",
    currency: Currency.PEN,
    salesChannels: [],
    monthlyOrderVolume: "",
  });

  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  const validationErrorsRef = useRef<Record<string, string>>({});

  // VALIDATION
  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = { ...businessQuestionErrors(formData) };

    const requiredFields: (keyof FormData)[] = [
      "companyName",
      "billingAddress",
      "phone",
      "email",
      "currency",
    ];

    requiredFields.forEach((field) => {
      const value = formData[field];
      if (typeof value === "string" && !value.trim()) {
        newErrors[field] = "Este campo es obligatorio.";
      }
    });

    // Email format
    if (formData.email && !/\S+@\S+\.\S+/.test(formData.email)) {
      newErrors.email = "El correo electrónico no es válido.";
    }

    // RUC / CUIT (optional)
    if (!isValidTaxId(formData.cuit)) {
      newErrors.cuit = "Ingresa un RUC de 11 dígitos o un CUIT con formato 20-12345678-9.";
    }

    // Logo size (optional). ms-company rechaza logos de más de 1MB.
    if (formData.logo && formData.logo.size > LOGO_MAX_BYTES) {
      newErrors.logo = "El logo no debe superar 1MB.";
    }

    validationErrorsRef.current = newErrors;
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleCuitChange = (value: string) => {
    setFormData((previous) => ({ ...previous, cuit: value }));
    if (isValidTaxId(value)) {
      setErrors((previous) => {
        if (!previous.cuit) return previous;
        const next = { ...previous };
        delete next.cuit;
        return next;
      });
    }
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setFormData((prev) => ({ ...prev, logo: file }));

    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => setLogoPreview(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  // SUBMIT
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) {
      toast.error("Por favor completa correctamente el formulario.");
      // Si el error está en un campo del paso 1, volver a ese paso.
      if (["companyName", "currency", "logo"].some((f) => validationErrorsRef.current[f])) {
        setStep(1);
      } else if (["salesChannels", "monthlyOrderVolume"].some((f) => validationErrorsRef.current[f])) {
        setStep(2);
      }
      return;
    }
    // Enter on an earlier step must not submit an incomplete company.
    if (step !== 3) return;
    if (!auth) return;

    setIsLoading(true);
    try {
      const body = new FormData();
      body.append("name", formData.companyName);
      body.append("description", formData.description);
      // ms-company exige el dueño: la empresa se crea para el usuario logueado.
      body.append("user_id", auth.user.id);
      body.append("cuit", formData.cuit.trim());
      body.append("billing_address", formData.billingAddress);
      body.append("phone", formData.phone);
      body.append("billing_email", formData.email);
      body.append("currency", formData.currency);
      formData.salesChannels.forEach((channel) => body.append("onboarding_sales_channels[]", channel));
      body.append("monthly_order_volume", formData.monthlyOrderVolume);
      if (formData.logo) {
        body.append("logo", formData.logo);
      }

      // Directo a ms-company, como antes (el repunteo al gateway es la Etapa 2
      // de FEAT-APIGATEWAY). ms-company verifica que el dueño tenga la
      // suscripción pagada (FEAT-11).
      await axiosAuth.post(`${process.env.NEXT_PUBLIC_API_COMPANY}/company`, body, {
        headers: { "Content-Type": "multipart/form-data", Authorization: `Bearer ${auth.accessToken}` },
      });

      toast.success("Compañía creada con éxito");

      const fullCompany = await fetchUserCompany(auth.user.id, auth.accessToken);
      if (fullCompany) {
        updateCompany(fullCompany);
        if (fullCompany.stores && fullCompany.stores.length > 0) {
          setSelectedStore(fullCompany.stores[0].id);
        }
      }

      // Token nuevo con el companyId (lo sincroniza ms-company en ms-auth) y el
      // rol ADMINISTRADOR que el dueño recibió al pagar. Best effort: si falla,
      // se actualiza en el próximo refresh de la página.
      await refreshSession().catch(() => false);

      // Quien llegó desde la app de Shopify sigue con la vinculación de su tienda (el código dura 10 minutos).
      router.push(takeLinkCode(window) ? "/shopify/vincular" : "/dashboard");
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { message?: string | string[] } } };
      const serverMsg = axiosErr?.response?.data?.message;
      toast.error(
        (Array.isArray(serverMsg) ? serverMsg[0] : serverMsg) || "Hubo un error al crear la empresa",
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen py-12 px-4" style={{ background: "#f7f5ff" }}>
      <div className={`mx-auto ${step === 2 ? "max-w-3xl" : "max-w-lg"}`}>
        {/* Header */}
        <div className="text-center mb-8">
          <div
            className="inline-flex items-center justify-center w-14 h-14 rounded-2xl mb-4"
            style={{ background: "var(--primary)" }}
          >
            <Building2 className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl font-black text-gray-900">
            Configura tu empresa
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {step === 1
              ? "Cuéntanos sobre tu negocio."
              : step === 2
                ? "Cuéntanos cómo vendes y cuántos pedidos despachas."
                : "Datos de contacto y facturación."}
          </p>
        </div>

        {/* Progress */}
        <CompanyProgress currentStep={step} />

        {/* Card */}
        <div
          className="bg-white rounded-2xl p-6 sm:p-8 shadow-sm border mb-4"
          style={{ borderColor: "color-mix(in srgb, var(--primary) 8%, transparent)" }}
        >
          <form onSubmit={handleSubmit}>
            {/* STEP 1 */}
            {step === 1 && (
              <div className="flex flex-col gap-5">
                {/* Nombre */}
                <div>
                  <Label htmlFor="companyName">
                    Nombre de la empresa <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="companyName"
                    value={formData.companyName}
                    onChange={(e) =>
                      setFormData((p) => ({
                        ...p,
                        companyName: e.target.value,
                      }))
                    }
                    placeholder="Ej: Mi Empresa SAC"
                    disabled={isLoading}
                    className={`mt-1.5 ${errors.companyName ? "border-red-400" : ""}`}
                  />
                  {errors.companyName && (
                    <p className="text-xs text-red-500 mt-1">
                      {errors.companyName}
                    </p>
                  )}
                </div>

                {/* Logo */}
                <div>
                  <Label>
                    Logo{" "}
                    <span className="text-xs text-gray-400 font-normal">
                      (opcional)
                    </span>
                  </Label>
                  <label
                    className="mt-1.5 flex items-center gap-4 p-4 rounded-xl border-2 border-dashed cursor-pointer transition-colors hover:border-primary/40"
                    style={{
                      borderColor: logoPreview ? "var(--primary)" : "#e5e7eb",
                    }}
                  >
                    {logoPreview ? (
                      <Image
                        src={logoPreview}
                        alt="Preview"
                        width={64}
                        height={64}
                        className="w-16 h-16 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-xl bg-gray-50 flex items-center justify-center">
                        <Upload className="w-6 h-6 text-gray-300" />
                      </div>
                    )}
                    <div>
                      <p className="text-sm font-medium text-gray-700">
                        {logoPreview ? "Cambiar logo" : "Subir logo"}
                      </p>
                      <p className="text-xs text-gray-400 mt-0.5">
                        PNG, JPG hasta 1MB
                      </p>
                    </div>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleLogoChange}
                      disabled={isLoading}
                    />
                  </label>
                  {errors.logo && (
                    <p className="text-xs text-red-500 mt-1">{errors.logo}</p>
                  )}
                </div>

                {/* Descripción */}
                <div>
                  <Label htmlFor="description">
                    Descripción{" "}
                    <span className="text-xs text-gray-400 font-normal">
                      (opcional)
                    </span>
                  </Label>
                  <Textarea
                    id="description"
                    value={formData.description}
                    onChange={(e) =>
                      setFormData((p) => ({
                        ...p,
                        description: e.target.value,
                      }))
                    }
                    placeholder="Breve descripción de tu negocio..."
                    rows={3}
                    maxLength={1000}
                    disabled={isLoading}
                    className="mt-1.5"
                  />
                  <p className="mt-1 text-right text-xs text-gray-400">
                    {formData.description.length}/1000
                  </p>
                </div>

                {/* Moneda */}
                <div>
                  <Label>
                    Moneda <span className="text-red-500">*</span>
                  </Label>
                  <Select
                    value={formData.currency}
                    onValueChange={(val) =>
                      setFormData((p) => ({ ...p, currency: val as Currency }))
                    }
                    disabled={isLoading}
                  >
                    <SelectTrigger className="mt-1.5">
                      <SelectValue placeholder="Selecciona una moneda" />
                    </SelectTrigger>
                    <SelectContent>
                      {currencyOptions.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.currency && (
                    <p className="text-xs text-red-500 mt-1">
                      {errors.currency}
                    </p>
                  )}
                </div>

                {/* Botón siguiente */}
                <Button
                  type="button"
                  size="lg"
                  className="w-full h-12 rounded-xl text-base font-semibold mt-2 flex items-center justify-center gap-2"
                  style={{ background: "var(--primary)" }}
                  onClick={() => {
                    const e: Record<string, string> = {};
                    if (!formData.companyName.trim())
                      e.companyName = "Este campo es obligatorio.";
                    if (!formData.currency)
                      e.currency = "Este campo es obligatorio.";
                    if (formData.logo && formData.logo.size > LOGO_MAX_BYTES)
                      e.logo = "El logo no debe superar 1MB.";
                    if (Object.keys(e).length > 0) {
                      setErrors(e);
                      return;
                    }
                    setErrors({});
                    setStep(2);
                  }}
                >
                  Continuar <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            )}

            {/* STEP 2 */}
            {step === 2 && (
              <div className="flex flex-col gap-5">
                <BusinessQuestions
                  salesChannels={formData.salesChannels}
                  monthlyOrderVolume={formData.monthlyOrderVolume}
                  onSalesChannelsChange={(salesChannels) => {
                    setFormData((previous) => ({ ...previous, salesChannels }));
                    if (salesChannels.length) {
                      setErrors((previous) => ({ ...previous, salesChannels: "" }));
                    }
                  }}
                  onMonthlyOrderVolumeChange={(monthlyOrderVolume) => {
                    setFormData((previous) => ({ ...previous, monthlyOrderVolume }));
                    setErrors((previous) => ({ ...previous, monthlyOrderVolume: "" }));
                  }}
                  errors={errors}
                  disabled={isLoading}
                />
                <Button
                  type="button"
                  size="lg"
                  className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl text-base font-semibold"
                  style={{ background: "var(--primary)" }}
                  onClick={() => {
                    const questionErrors = businessQuestionErrors(formData);
                    setErrors(questionErrors);
                    if (Object.keys(questionErrors).length === 0) setStep(3);
                  }}
                >
                  Continuar <ArrowRight className="h-4 w-4" />
                </Button>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="flex w-full items-center justify-center gap-1.5 py-2 text-sm text-gray-400 hover:text-gray-600"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Volver
                </button>
              </div>
            )}

            {/* STEP 3 */}
            {step === 3 && (
              <div className="flex flex-col gap-5">
                {/* Dirección de facturación */}
                <div>
                  <Label htmlFor="billingAddress">
                    Dirección de facturación{" "}
                    <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="billingAddress"
                    value={formData.billingAddress}
                    onChange={(e) =>
                      setFormData((p) => ({
                        ...p,
                        billingAddress: e.target.value,
                      }))
                    }
                    placeholder="Av. Siempre Viva 742, Lima"
                    disabled={isLoading}
                    className={`mt-1.5 ${errors.billingAddress ? "border-red-400" : ""}`}
                  />
                  {errors.billingAddress && (
                    <p className="text-xs text-red-500 mt-1">
                      {errors.billingAddress}
                    </p>
                  )}
                </div>

                {/* Teléfono + Email */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="phone">
                      Teléfono <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="phone"
                      value={formData.phone}
                      onChange={(e) =>
                        setFormData((p) => ({ ...p, phone: e.target.value }))
                      }
                      placeholder="+51 987 654 321"
                      disabled={isLoading}
                      className={`mt-1.5 ${errors.phone ? "border-red-400" : ""}`}
                    />
                    {errors.phone && (
                      <p className="text-xs text-red-500 mt-1">
                        {errors.phone}
                      </p>
                    )}
                  </div>

                  <div>
                    <Label htmlFor="email">
                      Email <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="email"
                      type="email"
                      value={formData.email}
                      onChange={(e) =>
                        setFormData((p) => ({ ...p, email: e.target.value }))
                      }
                      placeholder="empresa@correo.com"
                      disabled={isLoading}
                      className={`mt-1.5 ${errors.email ? "border-red-400" : ""}`}
                    />
                    {errors.email && (
                      <p className="text-xs text-red-500 mt-1">
                        {errors.email}
                      </p>
                    )}
                  </div>
                </div>

                {/* RUC / CUIT */}
                <div>
                  <Label htmlFor="cuit">
                    RUC / CUIT{" "}
                    <span className="text-xs text-gray-400 font-normal">
                      (opcional)
                    </span>
                  </Label>
                  <Input
                    id="cuit"
                    value={formData.cuit}
                    onChange={(e) => handleCuitChange(e.target.value)}
                    placeholder="20123456789 o 20-12345678-9"
                    disabled={isLoading}
                    className={`mt-1.5 ${errors.cuit ? "border-red-400" : ""}`}
                  />
                  {errors.cuit && (
                    <p className="text-xs text-red-500 mt-1">{errors.cuit}</p>
                  )}
                </div>

                {/* Nota informativa */}
                <div
                  className="flex items-center gap-2.5 p-3.5 rounded-xl text-sm"
                  style={{ background: "color-mix(in srgb, var(--primary) 6%, #fff)", color: "var(--primary)" }}
                >
                  <div
                    className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                    style={{ background: "color-mix(in srgb, var(--primary) 15%, transparent)" }}
                  >
                    <span className="text-xs font-bold">i</span>
                  </div>
                  <p>
                    Podés modificar esta información después en{" "}
                    <strong>Configuración</strong>.
                  </p>
                </div>

                {/* Submit */}
                <Button
                  type="submit"
                  size="lg"
                  className="w-full h-12 rounded-xl text-base font-semibold flex items-center justify-center gap-2"
                  style={{ background: "var(--primary)" }}
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Creando empresa...
                    </>
                  ) : (
                    <>
                      <Building2 className="w-4 h-4" />
                      Crear empresa y comenzar
                    </>
                  )}
                </Button>

                {/* Volver */}
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  disabled={isLoading}
                  className="flex items-center justify-center gap-1.5 text-sm text-gray-400 hover:text-gray-600 w-full py-2"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Volver
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
