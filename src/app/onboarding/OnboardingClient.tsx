"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CreditCard,
  Loader2,
  Shield,
  Smartphone,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import AuthLayout from "@/components/auth/AuthLayout";
import AuthPanel from "@/components/auth/AuthPanel";
import RegisterForm from "@/components/forms/RegisterForm";
import EnterpriseContactModal from "@/components/modals/EnterpriseContactModal";
import ExistingSubscriptionNotice from "@/components/onboarding/ExistingSubscriptionNotice";
import FlowWidgetStep from "@/components/onboarding/FlowWidgetStep";
import MigrationScheduledSuccess from "@/components/onboarding/MigrationScheduledSuccess";
import PlanPicker from "@/components/onboarding/PlanPicker";
import ShopifyBillingClaimNotice from "@/components/onboarding/ShopifyBillingClaimNotice";
import { useAuth } from "@/contexts/AuthContext";
import {
  type CardRegistrationVia,
  type RegisterData,
  useOnboardingFlow,
} from "@/hooks/useOnboardingFlow";
import { useShopifyBillingClaim } from "@/hooks/useShopifyBillingClaim";
import { firstChargePreview, formatLimaDate, limaToday } from "@/lib/flowMigration";
import { counterpartPlan, isAnnualPlanName } from "@/lib/onboardingPlan";
import { planDisplayName } from "@/lib/planCatalog";
import { takeLinkCode } from "@/lib/shopifyLinkCode";
import { fetchAddOns, fetchPlans } from "@/services/onboardingService";
import {
  addOnPrice,
  type BackendAddOn,
  type BackendPlan,
  type OnboardingStep,
  type SubscriptionMe,
  type SubscriptionSummary,
  summarizeSubscription,
} from "@/types/onboarding";
import styles from "../../components/onboarding/onboarding-layout.module.css";
import {
  DEMO_ADD_ONS,
  DEMO_PLANS,
  demoSubscription,
  OnboardingDevPanel,
} from "./_components/OnboardingDevPanel";

interface OnboardingClientProps {
  /** Plan preseleccionado (desde la landing o /sin-plan); se cambia en el paso 2. */
  planId?: string;
  planName?: string;
  price?: number;
  /** Usuario ya logueado (viene de /sin-plan): se saltea el registro. */
  initialAuth?: { userId: string };
  onGoToDashboard?: () => void;
  /**
   * "migration" = pantalla "Pasate a Flow" (FEAT-25): sin registro, checkout con migrate, primer
   * cobro al vencer lo ya pagado y éxito programado. Por defecto, el onboarding de siempre.
   */
  mode?: "signup" | "migration";
  /** Add-ons contratados hoy (por code): vienen marcados en el paso del plan. */
  initialAddOnCodes?: string[];
  /** Último día pagado del plan actual (yyyy-MM-dd), si sigue vigente. */
  paidUntil?: string | null;
  /** La empresa ya está bloqueada: el encabezado lo explica. */
  blocked?: boolean;
}

interface AddOnCopy {
  name: string;
  /** Línea destacada bajo el nombre. */
  headline: string;
  desc: string;
  icon: string;
  benefits: string[];
}

const ADDON_MODAL_CONFIG: Record<string, AddOnCopy> = {
  courier: {
    name: "Integración Courier",
    headline: "Conecta con Shalom y Eva Courier",
    desc: "Genera guías, rastrea envíos y registra pagos contraentrega sin salir de la plataforma.",
    icon: "🚚",
    benefits: [
      "Menos tiempo en procesos",
      "Mayor control de tus envíos",
      "Cobros contraentrega sin complicaciones",
    ],
  },
  sunat: {
    name: "Integración SUNAT",
    headline: "Emite Boletas, Facturas y más",
    desc: "Genera guías, boletas, facturas y envía a tu cliente de forma automática.",
    icon: "🧾",
    benefits: [
      "Cumple con SUNAT sin esfuerzo",
      "Envío automático a tu cliente",
      "Ahorra tiempo, gana confianza",
    ],
  },
  marketplace: {
    name: "Integración Marketplace",
    headline: "Conecta con Falabella, Ripley",
    desc: "Centraliza tus pedidos de marketplaces, genera guías y controla todo desde Powip.",
    icon: "🏪",
    benefits: [
      "Todos tus canales en un solo lugar",
      "Inventario y pedidos siempre al día",
      "Más ventas, menos errores",
    ],
  },
};

/** Add-ons que se muestran pero todavía no existen en el catálogo: no se pueden elegir ni cobrar. */
const COMING_SOON_ADDONS: (AddOnCopy & { key: string; priceLabel: string })[] = [
  {
    key: "partners-wp-ia",
    name: "Integración con Partners WP IA u otras plataformas",
    headline: "Vende por WhatsApp con IA",
    desc: "Conéctate con las mejores plataformas del ecosistema.",
    icon: "🤖",
    benefits: [
      "IA que vende por ti",
      "Integraciones sin fricción",
      "Una sola plataforma, todo el control",
    ],
    priceLabel: "Único pago",
  },
];

const STEPS = [
  { num: 1, name: "Cuenta" },
  { num: 2, name: "Plan" },
  { num: 3, name: "Pago" },
  { num: 4, name: "¡Listo!" },
];

/** "Pasate a Flow" (FEAT-25): ya tienen cuenta, así que no hay paso de registro. */
const MIGRATION_STEPS = [
  { num: 2, name: "Plan" },
  { num: 3, name: "Pago" },
  { num: 4, name: "¡Listo!" },
];

const BRAND_PANEL_CONTENT: Record<
  number,
  { headline: string; sub: string; mascot: string; viewBox: string }
> = {
  1: {
    headline: "Bienvenido a Powip",
    sub: "Crea tu cuenta en segundos y accede inmediatamente a todas las herramientas de tu plan.",
    mascot: "/mascota-saludando.svg",
    viewBox: "426 240 592 970",
  },
  2: {
    headline: "Elige tu plan",
    sub: "Selecciona tu plan y las integraciones que necesitas para gestionar tu negocio.",
    mascot: "/mascota-idea.svg",
    viewBox: "467 234 515 962",
  },
  3: {
    headline: "¡Casi listo!",
    sub: "Revisa el total de tu suscripción y registra tu tarjeta o Yape con Flow.",
    mascot: "/mascota-pc-2.svg",
    viewBox: "413 267 701 931",
  },
  4: {
    headline: "¡Todo listo!",
    sub: "Configura tu empresa para empezar a gestionar tus pedidos.",
    mascot: "/mascota-silla.svg",
    viewBox: "425 263 646 964",
  },
};

// ---------------------------------------------------------------------------
// BrandPanel
// ---------------------------------------------------------------------------

function planLabel(planName: string, price: number, isAnnual: boolean): string {
  if (!planName) return "Elige tu plan";
  return `Plan ${planDisplayName(planName)} — S/ ${price}/${isAnnual ? "año" : "mes"}`;
}

/** Igual que planLabel, pero con el total cuando hay add-ons (encabezado mobile del paso Pago). */
function summaryLabel(planName: string, summary: SubscriptionSummary, isAnnual: boolean): string {
  const count = summary.addOns.length;
  if (!planName || count === 0) return planLabel(planName, summary.total, isAnnual);
  return `Plan ${planDisplayName(planName)} + ${count} add-on${count > 1 ? "s" : ""} — S/ ${summary.total}/${isAnnual ? "año" : "mes"}`;
}

function addOnDisplay(addOn: BackendAddOn): { name: string; icon: string } {
  const config = ADDON_MODAL_CONFIG[addOn.code];
  return { name: config?.name ?? addOn.name, icon: config?.icon ?? "➕" };
}

interface BrandPanelProps {
  currentStep: number;
  planName: string;
  price: number;
  isAnnual: boolean;
  summary: SubscriptionSummary;
  /** Falso mientras el paso del plan muestra el aviso de Shopify: el plan de Flow en soles no aplica. */
  showPlan?: boolean;
}

function BrandPanel({ currentStep, planName, price, isAnnual, summary, showPlan = true }: BrandPanelProps) {
  const content = BRAND_PANEL_CONTENT[currentStep] ?? BRAND_PANEL_CONTENT[1];
  const period = isAnnual ? "año" : "mes";
  const showSummary = currentStep === 3 && planName !== "";

  return (
    <aside className={styles.brand} aria-label="Tu suscripción en Powip">
      <Image
        src="/logo-powip-text.svg"
        alt="Powip"
        width={160}
        height={52}
        priority
        className={styles.brandLogo}
      />
      <div>
        <h2 className={styles.brandTitle}>{content.headline}</h2>
        <p className={styles.brandDescription}>{content.sub}</p>
      </div>
      <div>
        {showSummary ? (
          <section aria-label="Resumen de tu suscripción" className={styles.brandSummary}>
            <dl>
              <div>
                <dt>Plan {planDisplayName(planName)}</dt>
                <dd>
                  S/ {price}/{period}
                </dd>
              </div>
              {summary.addOns.map(({ addOn, price: addOnAmount }) => {
                const { name, icon } = addOnDisplay(addOn);
                return (
                  <div key={addOn.id}>
                    <dt>
                      <span aria-hidden="true">{icon}</span> {name}
                    </dt>
                    <dd>
                      +S/ {addOnAmount}/{period}
                    </dd>
                  </div>
                );
              })}
              <div className={styles.brandTotal}>
                <dt>Total {period === "año" ? "anual" : "mensual"}</dt>
                <dd>
                  S/ {summary.total}/{period}
                </dd>
              </div>
            </dl>
          </section>
        ) : planName && showPlan ? (
          <p className={styles.brandPlan}>{planLabel(planName, price, isAnnual)}</p>
        ) : null}
      </div>
      <div className={styles.brandArt} aria-hidden="true">
        <svg
          viewBox={content.viewBox}
          className={styles.mascot}
          focusable="false"
          aria-hidden="true"
        >
          <image href={content.mascot} width={1500} height={1500} />
        </svg>
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// OnboardingProgress
// ---------------------------------------------------------------------------

function OnboardingProgress({
  currentStep,
  steps = STEPS,
}: {
  currentStep: number;
  steps?: { num: number; name: string }[];
}) {
  return (
    <nav aria-label="Progreso de la suscripción">
      <ol className={styles.progress}>
        {steps.map((step) => {
          const isCompleted = step.num < currentStep;
          const isCurrent = step.num === currentStep;
          return (
            <li
              key={step.num}
              className={`${styles.progressStep} ${isCurrent ? styles.progressCurrent : ""} ${isCompleted ? styles.progressComplete : ""}`}
              aria-current={isCurrent ? "step" : undefined}
            >
              <span className={styles.progressIndex} aria-hidden="true">
                {isCompleted ? <Check size={15} aria-hidden="true" /> : step.num}
              </span>
              <span>
                {step.name}
                <span className="sr-only">{isCompleted ? ", completado" : ""}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Step2
// ---------------------------------------------------------------------------

interface Step2Props {
  plans: BackendPlan[];
  planId: string;
  onSelectPlan: (plan: BackendPlan) => void;
  onCycleChange: (isAnnual: boolean) => void;
  onEnterprise: () => void;
  price: number;
  isAnnual: boolean;
  selectedAddons: string[];
  onToggleAddon: (id: string) => void;
  onNext: () => void;
  onSkipAddOns: () => void;
  plansLoading: boolean;
  plansError: string | null;
  onRetryPlans: () => void;
  addOnsLoading: boolean;
  addOnsError: string | null;
  onRetryAddOns: () => void;
  addOns: BackendAddOn[];
  summary: SubscriptionSummary;
}

function Step2({
  plans,
  planId,
  onSelectPlan,
  onCycleChange,
  onEnterprise,
  price,
  isAnnual,
  selectedAddons,
  onToggleAddon,
  onNext,
  onSkipAddOns,
  plansLoading,
  plansError,
  onRetryPlans,
  addOnsLoading,
  addOnsError,
  onRetryAddOns,
  addOns,
  summary,
}: Step2Props) {
  const hasPlan = !plansLoading && !plansError && plans.some((plan) => plan.id === planId);
  const canContinue =
    hasPlan &&
    !addOnsLoading &&
    !selectedAddons.some((id) => !addOns.some((addOn) => addOn.id === id));
  const period = isAnnual ? "año" : "mes";
  const addOnPrices = addOns.map((a) => addOnPrice(a, isAnnual));
  const minAddOnPrice = Math.min(...addOnPrices);
  const samePrice = addOnPrices.every((p) => p === minAddOnPrice);

  return (
    <div className="flex flex-col gap-4">
      <PlanPicker
        plans={plans}
        selectedPlanId={planId}
        isAnnual={isAnnual}
        onSelect={onSelectPlan}
        onCycleChange={onCycleChange}
        onEnterprise={onEnterprise}
        isLoading={plansLoading}
        error={plansError}
        onRetry={onRetryPlans}
      />

      {/* Header */}
      <div className="mb-1 mt-2">
        <h3 className="font-bold text-xl text-gray-900">Add Ons</h3>
        <p className="text-sm text-gray-700 mt-1">
          Potencia tu operación. Integra, automatiza y escala sin límites.
        </p>
        <p className="text-xs font-semibold mt-1" style={{ color: "var(--primary)" }}>
          ⭐ Todos los add ons disponibles para todos los planes
        </p>
        <p className="text-sm text-gray-500 mt-1">
          {addOns.length > 0
            ? `${samePrice ? "" : "Desde "}S/ ${minAddOnPrice}/${period} cada uno`
            : "Opcionales"}{" "}
          — actívalos ahora o después desde <strong className="text-gray-700">Configuración</strong>
          .
        </p>
      </div>

      {/* Add-on grid */}
      {addOnsLoading && (
        <p role="status" className="text-sm text-gray-500">
          Cargando add-ons...
        </p>
      )}
      {addOnsError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p>{addOnsError} Puedes omitirlos y activarlos después.</p>
          <button type="button" onClick={onRetryAddOns} className="mt-2 font-semibold underline">
            Reintentar carga de add-ons
          </button>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {addOns.map((addon) => {
          const config: AddOnCopy = ADDON_MODAL_CONFIG[addon.code] ?? {
            name: addon.name,
            headline: "",
            desc: addon.description ?? "",
            icon: "➕",
            benefits: [],
          };
          const isSelected = selectedAddons.includes(addon.id);
          const isPopular = addon.code === "courier";

          return (
            <button
              key={addon.id}
              type="button"
              onClick={() => onToggleAddon(addon.id)}
              className="relative text-left rounded-2xl border-2 p-4 transition duration-200 cursor-pointer"
              style={{
                borderColor: isSelected ? "var(--primary)" : "#e5e7eb",
                background: isSelected ? "color-mix(in srgb, var(--primary) 6%, #fff)" : "white",
                boxShadow: isSelected
                  ? "0 0 0 4px color-mix(in srgb, var(--primary) 8%, transparent), 0 1px 3px rgba(0,0,0,0.04)"
                  : "0 1px 3px rgba(0,0,0,0.04)",
              }}
            >
              {/* Badge "Más popular" */}
              {isPopular && (
                <div
                  className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap"
                  style={{ background: "var(--primary)", color: "white" }}
                >
                  Más popular
                </div>
              )}

              {/* Check icon */}
              {isSelected && (
                <div
                  className="absolute top-3 right-3 w-5 h-5 rounded-full flex items-center justify-center"
                  style={{ background: "var(--primary)" }}
                >
                  <Check className="w-3 h-3 text-white" />
                </div>
              )}

              {/* Icon */}
              <div className="text-2xl mb-2">{config.icon}</div>

              {/* Name & desc */}
              <h4 className="font-bold text-gray-900 text-sm leading-tight">{config.name}</h4>
              {config.headline && (
                <p className="text-xs font-semibold text-gray-700 mt-1 leading-snug">
                  {config.headline}
                </p>
              )}
              <p className="text-xs text-gray-500 mt-1 leading-relaxed">{config.desc}</p>

              {/* Benefits */}
              <ul className="mt-2 flex flex-col gap-1">
                {config.benefits.map((benefit) => (
                  <li key={benefit} className="flex items-start gap-1.5 text-[11px] text-gray-600">
                    <Check
                      className="w-3 h-3 mt-0.5 shrink-0"
                      style={{ color: "var(--primary)" }}
                    />
                    {benefit}
                  </li>
                ))}
              </ul>

              {/* Price */}
              <div className="font-bold text-sm mt-3" style={{ color: "var(--primary)" }}>
                + S/ {addOnPrice(addon, isAnnual)}/{period}
              </div>
            </button>
          );
        })}
        {COMING_SOON_ADDONS.map((soon) => (
          <div
            key={soon.key}
            aria-disabled="true"
            className="relative text-left rounded-2xl border-2 border-dashed p-4 opacity-70 cursor-not-allowed"
            style={{ borderColor: "#e5e7eb", background: "#fafafa" }}
          >
            <div
              className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap"
              style={{ background: "#6b7280", color: "white" }}
            >
              Próximamente
            </div>
            <div className="text-2xl mb-2">{soon.icon}</div>
            <h4 className="font-bold text-gray-900 text-sm leading-tight">{soon.name}</h4>
            <p className="text-xs font-semibold text-gray-700 mt-1 leading-snug">{soon.headline}</p>
            <p className="text-xs text-gray-500 mt-1 leading-relaxed">{soon.desc}</p>
            <ul className="mt-2 flex flex-col gap-1">
              {soon.benefits.map((benefit) => (
                <li key={benefit} className="flex items-start gap-1.5 text-[11px] text-gray-600">
                  <Check className="w-3 h-3 mt-0.5 shrink-0" style={{ color: "#9ca3af" }} />
                  {benefit}
                </li>
              ))}
            </ul>
            <div className="font-bold text-sm mt-3 text-gray-500">{soon.priceLabel}</div>
          </div>
        ))}
      </div>

      <p className="text-xs text-gray-500 leading-relaxed">
        🚀 Más integraciones, más automatización, más crecimiento. Powip se adapta a tu negocio para
        que tú te enfoques en crecer.
      </p>

      {/* Total summary */}
      <div
        className="rounded-xl p-4 flex items-center justify-between mt-1"
        style={{
          background: "color-mix(in srgb, var(--primary) 3%, #fff)",
          border: "1px solid color-mix(in srgb, var(--primary) 18%, #fff)",
        }}
      >
        <div className="text-gray-500 text-sm">
          Total {isAnnual ? "anual" : "mensual"}
          <br />
          <span className="text-xs">
            {hasPlan ? `Plan S/${price}` : "Sin plan elegido"}
            {summary.addOns.length > 0 && ` + Add-ons S/${summary.addOnsTotal}`}
          </span>
        </div>
        <div className="font-bold text-xl" style={{ color: "var(--primary)" }}>
          S/ {summary.total}/{period}
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-col gap-2 mt-1">
        <button
          type="button"
          onClick={onNext}
          disabled={!canContinue}
          className="w-full h-12 text-base rounded-xl font-semibold text-white flex items-center justify-center gap-2 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
          style={{ background: "var(--primary)" }}
        >
          <ArrowRight className="w-4 h-4" />
          {!hasPlan
            ? "Elige un plan para continuar"
            : selectedAddons.length > 0
              ? `Continuar con ${selectedAddons.length} add-on${selectedAddons.length > 1 ? "s" : ""}`
              : "Continuar al pago"}
        </button>
        <button
          type="button"
          onClick={onSkipAddOns}
          disabled={!hasPlan}
          className="text-sm text-gray-400 hover:text-gray-600 font-medium py-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Omitir por ahora — activo después desde Configuración
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step3
// ---------------------------------------------------------------------------

const EMAIL_FORMAT = /\S+@\S+\.\S+/;

/**
 * Flow rechazó el email (FIX-flow-email-invalido): el cliente escribe otro en el mismo paso y
 * reintenta. Solo cambia el email que recibe Flow, no el de la cuenta de Powip.
 */
function InvalidEmailStep({
  rejectedEmail,
  isLoading,
  onSubmit,
}: {
  rejectedEmail: string;
  isLoading: boolean;
  onSubmit: (email: string) => void;
}) {
  const [email, setEmail] = useState(rejectedEmail);
  const canSubmit = !isLoading && EMAIL_FORMAT.test(email.trim());

  return (
    <form
      className="flex flex-col items-center gap-4 py-8 text-center"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) onSubmit(email.trim());
      }}
    >
      <div className="text-4xl">⚠️</div>
      <p className="text-sm text-gray-700">
        {`Flow, nuestra pasarela de pago, no aceptó el email "${rejectedEmail}". Ingresa otro email para el pago. Te recomendamos uno de Gmail (@gmail.com).`}
      </p>
      <div className="flex w-full max-w-sm flex-col gap-1 text-left">
        <label htmlFor="billing-email" className="text-xs font-semibold text-gray-700">
          Email para el pago
        </label>
        <input
          id="billing-email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="rounded-xl border border-gray-300 px-3 py-2 text-sm text-gray-900"
        />
      </div>
      <button
        type="submit"
        disabled={!canSubmit}
        className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white flex items-center gap-2 disabled:opacity-70"
        style={{ background: "var(--primary)" }}
      >
        {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
        Continuar con el pago
      </button>
    </form>
  );
}

interface Step3Props {
  planName: string;
  price: number;
  isAnnual: boolean;
  summary: SubscriptionSummary;
  isLoading: boolean;
  step: string;
  error: string | null;
  cardToken: string | null;
  redirectUrl: string | null;
  onBack: () => void;
  onInitiate: (via?: CardRegistrationVia) => Promise<void>;
  onSubscribe: () => Promise<void>;
  onCheckAgain: () => Promise<void>;
  /** «Usar otra tarjeta»: nuevo registro de tarjeta sobre la misma suscripción. */
  onUseAnotherCard: () => Promise<void>;
  onRetry: () => void;
  onError: (msg: string) => void;
  /** Migración a Flow (FEAT-25): cuándo se cobra, en lugar de "Acceso inmediato al activar". */
  firstChargeNotice?: string | null;
  /** Email de la cuenta: el que Flow rechazó si todavía no se corrigió (FIX-flow-email-invalido). */
  accountEmail?: string | null;
  /** El email que Flow rechazó por última vez (null = el de la cuenta). */
  rejectedEmail?: string | null;
  onSubmitBillingEmail: (email: string) => void;
}

function Step3({
  planName,
  price,
  isAnnual,
  summary,
  isLoading,
  step,
  error,
  cardToken,
  redirectUrl,
  onBack,
  onInitiate,
  onSubscribe,
  onCheckAgain,
  onUseAnotherCard,
  onRetry,
  onError,
  firstChargeNotice,
  accountEmail,
  rejectedEmail: lastRejectedEmail,
  onSubmitBillingEmail,
}: Step3Props) {
  const period = isAnnual ? "año" : "mes";

  if (step === "CONFIRMING") {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <Loader2 className="h-10 w-10 animate-spin" style={{ color: "var(--primary)" }} />
        <p className="font-semibold text-gray-900">Tu pago se está confirmando...</p>
        <p className="text-sm text-gray-500">
          Estamos registrando tu medio de pago y procesando el primer cobro. Puede tardar unos
          minutos: no cierres esta página.
        </p>
      </div>
    );
  }

  if (step === "CARD_REJECTED") {
    return (
      <div className="flex flex-col items-center gap-4 py-8 text-center" role="alert">
        <div className="text-4xl">❌</div>
        <div>
          <p className="font-semibold text-gray-900">Tu tarjeta fue rechazada</p>
          <p className="text-sm text-gray-500 mt-1">
            Tu banco no aprobó el cobro y no se te cobró nada. Prueba con otra tarjeta: seguimos con
            la misma suscripción, sin cobros dobles.
          </p>
        </div>
        <button
          type="button"
          onClick={onUseAnotherCard}
          disabled={isLoading}
          className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white flex items-center gap-2 disabled:opacity-70"
          style={{ background: "var(--primary)" }}
        >
          {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
          Usar otra tarjeta
        </button>
      </div>
    );
  }

  if (step === "PAYMENT_PENDING") {
    return (
      <div className="flex flex-col items-center gap-4 py-8 text-center">
        <div className="text-4xl">⏳</div>
        <div>
          <p className="font-semibold text-gray-900">Tu pago está en proceso</p>
          <p className="text-sm text-gray-500 mt-1">
            Flow todavía no confirmó el primer cobro. No pasa nada: apenas se confirme te llegará un
            correo y podrás entrar a tu cuenta de Powip. Si quieres, verifica de nuevo.
          </p>
        </div>
        <button
          type="button"
          onClick={onCheckAgain}
          disabled={isLoading}
          className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white flex items-center gap-2 disabled:opacity-70"
          style={{ background: "var(--primary)" }}
        >
          {isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
          Volver a verificar
        </button>
        <button
          type="button"
          onClick={onUseAnotherCard}
          disabled={isLoading}
          className="text-sm font-medium underline text-gray-500 hover:text-gray-700 disabled:opacity-70"
        >
          ¿Tarda mucho? Usar otra tarjeta
        </button>
      </div>
    );
  }

  if (step === "INVALID_EMAIL") {
    const rejectedEmail = lastRejectedEmail ?? accountEmail ?? "";
    return (
      <InvalidEmailStep
        key={rejectedEmail}
        rejectedEmail={rejectedEmail}
        isLoading={isLoading}
        onSubmit={onSubmitBillingEmail}
      />
    );
  }

  if (step === "ERROR") {
    return (
      <div className="flex flex-col items-center gap-4 py-8 text-center">
        <div className="text-4xl">❌</div>
        <p className="text-sm text-gray-700">{error ?? "Ocurrió un error inesperado."}</p>
        <button
          type="button"
          onClick={onRetry}
          className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white"
          style={{ background: "var(--primary)" }}
        >
          Volver a intentar
        </button>
      </div>
    );
  }

  if (step === "CARD_WIDGET" && cardToken) {
    return (
      <div className="flex flex-col gap-3">
        <FlowWidgetStep token={cardToken} onSuccess={onSubscribe} onError={onError} />
        {redirectUrl && (
          <a
            href={redirectUrl}
            className="text-xs text-center text-gray-400 hover:text-gray-600 underline"
          >
            ¿Prefieres pagar con Yape o no carga el formulario? Continúa en la página de Flow
          </a>
        )}
        <button
          type="button"
          onClick={onBack}
          className="flex items-center justify-center gap-1.5 text-sm text-gray-400 hover:text-gray-600 font-medium py-1 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver a add-ons
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="mb-1">
        <h3 className="font-bold text-xl text-gray-900">Resumen de tu suscripción</h3>
        <p className="text-sm text-gray-500 mt-1">
          Revisa los detalles antes de registrar tu medio de pago.
        </p>
      </div>

      {/* Plan summary card */}
      <div
        className="rounded-xl p-4"
        style={{
          background: "color-mix(in srgb, var(--primary) 6%, #fff)",
          border: "1px solid color-mix(in srgb, var(--primary) 14%, #fff)",
        }}
      >
        {/* Plan row */}
        <div className="flex items-center justify-between mb-2">
          <span className="font-semibold text-gray-800 text-sm">
            Plan {planDisplayName(planName)}
          </span>
          <span className="font-bold text-sm" style={{ color: "var(--primary)" }}>
            S/ {price}/{period}
          </span>
        </div>

        {/* Add-on rows */}
        {summary.addOns.map(({ addOn: addon, price: addOnAmount }) => {
          const { name, icon } = addOnDisplay(addon);
          return (
            <div key={addon.id} className="flex items-center justify-between mb-2">
              <span className="text-gray-600 text-sm flex items-center gap-1.5">
                {icon} {name}
              </span>
              <span className="font-medium text-sm text-gray-800">
                +S/ {addOnAmount}/{period}
              </span>
            </div>
          );
        })}

        {/* Total */}
        <div
          className="flex items-center justify-between pt-3 mt-1"
          style={{
            borderTop: "1px solid color-mix(in srgb, var(--primary) 14%, #fff)",
            background: "transparent",
          }}
        >
          <span className="font-bold text-gray-900">Total</span>
          <span className="font-black text-xl" style={{ color: "var(--primary)" }}>
            S/ {summary.total}/{period}
          </span>
        </div>
      </div>

      {/* What's included */}
      <div
        className="rounded-xl p-4 flex items-start gap-3"
        style={{ background: "#f0fdf9", border: "1px solid #a7f3d0" }}
      >
        <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" style={{ color: "#008a7b" }} />
        <div className="text-sm" style={{ color: "#065f46" }}>
          {firstChargeNotice ? (
            <>
              <p className="font-semibold">Cuándo te cobramos</p>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: "#047857" }}>
                {firstChargeNotice}
              </p>
            </>
          ) : (
            <>
              <p className="font-semibold">Qué incluye tu plan</p>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: "#047857" }}>
                Acceso inmediato al activar — todas las herramientas del plan{" "}
                {planDisplayName(planName)} disponibles desde el primer día.
              </p>
            </>
          )}
        </div>
      </div>

      {/* Payment info */}
      <div
        className="rounded-xl p-4 flex items-start gap-3"
        style={{ background: "#f0f4ff", border: "1px solid #c7d2fe" }}
      >
        <Shield className="w-5 h-5 shrink-0 mt-0.5 text-indigo-500" />
        <div className="text-sm text-indigo-900">
          <p className="font-semibold">Pago seguro con Flow</p>
          <p className="mt-1 text-xs leading-relaxed text-indigo-700">
            Registra tu tarjeta de débito o crédito, o tu Yape, directamente en Flow. El cobro se
            renueva solo cada período. Powip no almacena tus datos de pago.
          </p>
        </div>
      </div>

      {/* Register card button */}
      <button
        type="button"
        onClick={() => void onInitiate("widget")}
        disabled={isLoading}
        className="w-full h-12 rounded-xl font-semibold text-white flex items-center justify-center gap-2 mt-1 transition-opacity disabled:opacity-70"
        style={{ background: "var(--primary)" }}
      >
        {isLoading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Preparando registro...
          </>
        ) : (
          <>
            <CreditCard className="w-4 h-4" />
            Registrar tarjeta
          </>
        )}
      </button>

      {/* Yape recurrente: solo lo ofrece la página de Flow, no el widget embebido */}
      <button
        type="button"
        onClick={() => void onInitiate("redirect")}
        disabled={isLoading}
        className="w-full h-12 rounded-xl font-semibold flex items-center justify-center gap-2 transition-opacity disabled:opacity-70"
        style={{
          color: "var(--primary)",
          border: "1.5px solid var(--primary)",
          background: "white",
        }}
      >
        <Smartphone className="w-4 h-4" />
        Pagar con Yape
      </button>

      {/* Back button */}
      <button
        type="button"
        onClick={onBack}
        className="flex items-center justify-center gap-1.5 text-sm text-gray-400 hover:text-gray-600 font-medium py-1 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Volver a add-ons
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// StepSuccess
// ---------------------------------------------------------------------------

interface StepSuccessProps {
  planName: string;
  price: number;
  isAnnual: boolean;
  subscription: SubscriptionMe | null;
  onGoToDashboard: () => void;
}

function StepSuccess({
  planName,
  price,
  isAnnual,
  subscription,
  onGoToDashboard,
}: StepSuccessProps) {
  const calendarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Load CSS once
    if (!document.getElementById("gcal-css")) {
      const link = document.createElement("link");
      link.id = "gcal-css";
      link.rel = "stylesheet";
      link.href = "https://calendar.google.com/calendar/scheduling-button-script.css";
      document.head.appendChild(link);
    }

    const mountButton = () => {
      const w = window as typeof window & {
        calendar?: {
          schedulingButton: { load: (opts: Record<string, unknown>) => void };
        };
      };
      if (w.calendar?.schedulingButton && calendarRef.current) {
        calendarRef.current.innerHTML = ""; // Clear previously rendered buttons
        w.calendar.schedulingButton.load({
          url: "https://calendar.google.com/calendar/appointments/schedules/AcZssZ2iNRS7HzAPMxW6Q0K5ZVJWvujdZCCc1VNocEStpp5filq3ug2I523N8OzpfVqyMAb6o2M4IL93?gv=true",
          color: "#4C2FB5", // Widget externo de Google: necesita HEX (primary del brandbook)
          label: "Agendar reunión de onboarding",
          target: calendarRef.current,
        });
      }
    };

    if (!document.getElementById("gcal-script")) {
      const script = document.createElement("script");
      script.id = "gcal-script";
      script.src = "https://calendar.google.com/calendar/scheduling-button-script.js";
      script.async = true;
      script.onload = mountButton;
      document.head.appendChild(script);
    } else {
      mountButton();
      // Retry por si window.calendar aún no está listo
      const retryId = setTimeout(mountButton, 400);
      return () => clearTimeout(retryId);
    }
  }, []);

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString("es-PE", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

  const isPaid = subscription?.status === "ACTIVE";
  const receiptPlanName = subscription?.plan.name ?? planName;
  const receiptPrice = subscription?.plan.price ?? price;
  const receiptIsAnnual = subscription ? subscription.plan.durationInDays >= 300 : isAnnual;

  return (
    <div className="flex flex-col gap-6">
      {/* Hero */}
      <div className="flex flex-col items-center text-center gap-3 pt-2">
        <div
          className="w-16 h-16 rounded-full flex items-center justify-center"
          style={{ background: "#dcfce7" }}
        >
          <Check className="w-8 h-8" style={{ color: "#16a34a" }} />
        </div>
        <div>
          <h3 className="font-bold text-xl text-gray-900">¡Cuenta activada!</h3>
          <p className="text-sm text-gray-500 mt-1">Tu plan está activo. Bienvenido a Powip.</p>
        </div>
      </div>

      {/* Receipt ticket */}
      <div className="rounded-2xl border border-dashed border-gray-200 bg-gray-50 overflow-hidden">
        {/* Ticket header */}
        <div
          className="px-5 py-3 flex items-center gap-2"
          style={{ background: "color-mix(in srgb, var(--primary) 6%, #fff)" }}
        >
          <span className="text-base">🎫</span>
          <span className="text-sm font-semibold" style={{ color: "var(--primary)" }}>
            Comprobante de suscripción
          </span>
        </div>

        <div className="px-5 py-4 flex flex-col gap-3">
          {subscription ? (
            <>
              {/* Plan & price */}
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Plan {receiptPlanName}</span>
                <span className="text-sm font-bold" style={{ color: "var(--primary)" }}>
                  S/ {receiptPrice}/{receiptIsAnnual ? "año" : "mes"}
                </span>
              </div>

              {/* Period */}
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-500">Período</span>
                <span className="text-sm text-gray-700">
                  {subscription.startDate ? formatDate(subscription.startDate) : "—"} →{" "}
                  {subscription.endDate ? formatDate(subscription.endDate) : "—"}
                </span>
              </div>

              {/* Add-ons contratados */}
              {subscription.addOns.map((addOn) => (
                <div key={addOn.code} className="flex items-center justify-between">
                  <span className="text-sm text-gray-500">{addOn.name}</span>
                  <span className="text-sm text-gray-700">+S/ {addOn.amount}</span>
                </div>
              ))}

              {/* Status badge */}
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-500">Estado</span>
                <span
                  className="text-xs font-semibold px-2.5 py-1 rounded-full"
                  style={{
                    background: isPaid ? "#dcfce7" : "#fef9c3",
                    color: isPaid ? "#166534" : "#854d0e",
                  }}
                >
                  {isPaid
                    ? "Pagado"
                    : subscription.status === "PENDING_RENEWAL"
                      ? "Renovación pendiente"
                      : "Pendiente"}
                </span>
              </div>
            </>
          ) : (
            <p className="text-sm text-gray-500 text-center py-2">
              Tu suscripción está siendo procesada, recibirás confirmación.
            </p>
          )}
        </div>
      </div>

      {/* What's included */}
      <div className="flex flex-col gap-2.5">
        {[
          "Acceso inmediato a tu panel",
          "Onboarding guiado por Powip",
          "Soporte por WhatsApp",
          "Cancela cuando quieras",
        ].map((item) => (
          <div key={item} className="flex items-center gap-2.5">
            <div
              className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
              style={{ background: "#dcfce7" }}
            >
              <Check className="w-3 h-3" style={{ color: "#16a34a" }} />
            </div>
            <span className="text-sm text-gray-600">{item}</span>
          </div>
        ))}
      </div>

      {/* Onboarding meeting CTA */}
      <div
        className="rounded-xl border p-4 flex flex-col gap-3"
        style={{
          background: "color-mix(in srgb, var(--primary) 3%, #fff)",
          borderColor: "color-mix(in srgb, var(--primary) 18%, #fff)",
        }}
      >
        <div className="flex items-start gap-3">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-base"
            style={{ background: "color-mix(in srgb, var(--primary) 10%, #fff)" }}
          >
            📅
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-900">
              ¿Quieres sacarle el máximo a Powip?
            </p>
            <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">
              Agenda una reunión de onboarding gratuita — un especialista te guiará por las
              funciones clave de tu plan.
            </p>
          </div>
        </div>
        {/* Google Calendar button se monta aquí */}
        <div ref={calendarRef} />
      </div>

      {/* CTA */}
      <button
        type="button"
        onClick={onGoToDashboard}
        className="w-full h-12 rounded-xl font-semibold text-white flex items-center justify-center gap-2 transition-opacity"
        style={{ background: "var(--primary)" }}
      >
        Configurar mi empresa
        <ArrowRight className="w-4 h-4" />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// OnboardingClient
// ---------------------------------------------------------------------------

export default function OnboardingClient({
  planId = "",
  planName = "",
  price = 0,
  initialAuth,
  onGoToDashboard,
  mode = "signup",
  initialAddOnCodes,
  paidUntil = null,
  blocked = false,
}: OnboardingClientProps) {
  const isMigration = mode === "migration";
  const { auth, login, refreshSession } = useAuth();
  const router = useRouter();
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [addOns, setAddOns] = useState<BackendAddOn[]>([]);
  const [plans, setPlans] = useState<BackendPlan[]>([]);
  const [plansLoading, setPlansLoading] = useState(false);
  const [plansError, setPlansError] = useState<string | null>(null);
  const [plansRevision, setPlansRevision] = useState(0);
  const [addOnsLoading, setAddOnsLoading] = useState(false);
  const [addOnsError, setAddOnsError] = useState<string | null>(null);
  const [addOnsRevision, setAddOnsRevision] = useState(0);
  const [enterpriseOpen, setEnterpriseOpen] = useState(false);

  const {
    state: flowState,
    setPlan,
    register,
    selectAddOns,
    initiateCardRegistration,
    submitBillingEmail,
    confirmPayment,
    verifyPayment,
    retryWithAnotherCard,
    retry,
    goBack,
    setError,
    resumeSession,
  } = useOnboardingFlow(
    {
      planId,
      planName,
      price,
      initialUserId: initialAuth?.userId ?? auth?.user?.id ?? null,
      migrate: isMigration,
    },
    login,
    // Al pagar, ms-subscription pasa al usuario a ADMINISTRADOR en ms-auth: hace
    // falta un token nuevo con ese rol (y la suscripción ACTIVE en el contexto).
    () => refreshSession(),
  );

  // Refresh can finish after this public page mounts. An existing account
  // continues with its plan instead of being asked to register again.
  const sessionUserId = auth?.user?.id;
  useEffect(() => {
    if (sessionUserId) resumeSession(sessionUserId);
  }, [sessionUserId, resumeSession]);

  // El plan elegido manda; sin plan, el ciclo lo marca el toggle del paso 2.
  const [annualView, setAnnualView] = useState(isAnnualPlanName(planName));
  const isAnnual = flowState.planName ? isAnnualPlanName(flowState.planName) : annualView;

  // Modo desarrollo: forzar paso y estado del pago, y cargar datos demo sin sesión.
  const isDev = process.env.NODE_ENV === "development";
  const [devStepOverride, setDevStepOverride] = useState<number | null>(null);
  const [devPaymentStep, setDevPaymentStep] = useState<OnboardingStep | null>(null);
  const [devDemoLoaded, setDevDemoLoaded] = useState(false);

  const currentStep =
    devStepOverride !== null
      ? devStepOverride
      : flowState.step === "REGISTRATION"
        ? 1
        : flowState.step === "ADDONS"
          ? 2
          : flowState.step === "DONE" || flowState.step === "MIGRATION_SCHEDULED"
            ? 4
            : 3;

  // Código con el que la app de Shopify abrió el alta (guardado al llegar o al iniciar sesión).
  const [linkCode, setLinkCode] = useState<string | null>(null);
  useEffect(() => {
    setLinkCode(takeLinkCode(window));
  }, []);
  // El plan que se contrató en Shopify se asocia a la cuenta antes de elegir uno aquí. La sesión se renueva al
  // activarlo y no cambia el paso ni el código, así que el aviso se mantiene.
  const { state: shopifyClaim, retry: retryShopifyClaim } = useShopifyBillingClaim({
    code: linkCode,
    enabled: !isMigration && currentStep === 2 && !!linkCode,
    onActivated: refreshSession,
  });
  const showShopifyClaim =
    shopifyClaim.kind === "checking" ||
    shopifyClaim.kind === "needs_plan" ||
    shopifyClaim.kind === "activated" ||
    (shopifyClaim.kind === "error" && !shopifyClaim.expired);

  // Ya en el pago: lo que se va a cobrar (guardado en el flujo). Antes: la selección en curso.
  const isBeforePayment = flowState.step === "REGISTRATION" || flowState.step === "ADDONS";
  const summary = summarizeSubscription(
    flowState.price,
    addOns,
    isBeforePayment ? selectedAddons : flowState.addOnIds,
    isAnnual,
  );

  const paymentStep = devPaymentStep ?? (isBeforePayment ? "CARD_REDIRECT" : flowState.step);
  const subscription =
    flowState.subscription ??
    (devDemoLoaded && flowState.planId
      ? demoSubscription(
          { id: flowState.planId, name: flowState.planName, price: flowState.price },
          summary.addOns,
          isAnnual,
        )
      : null);
  const completedPlan = flowState.step === "DONE" ? subscription?.plan : null;
  const displayPlanName = completedPlan?.name ?? flowState.planName;
  const displayPrice = completedPlan?.price ?? flowState.price;
  const displayAnnual = completedPlan ? completedPlan.durationInDays >= 300 : isAnnual;

  const loadDevDemo = () => {
    setPlans(DEMO_PLANS);
    setAddOns(DEMO_ADD_ONS);
    setPlansLoading(false);
    setPlansError(null);
    setAddOnsLoading(false);
    setAddOnsError(null);
    if (!flowState.planId) setPlan(DEMO_PLANS.find((p) => p.name === "Medium") ?? DEMO_PLANS[0]);
    setDevDemoLoaded(true);
  };

  const resetDev = () => {
    setDevStepOverride(null);
    setDevPaymentStep(null);
  };

  const handleGoToDashboard = onGoToDashboard ?? (() => router.push("/new-company"));

  // Catálogo y plan se leen con el JWT (el gateway lo exige): recién hay sesión
  // después del registro, o de entrada si viene de /sin-plan.
  const accessToken = auth?.accessToken;
  // biome-ignore lint/correctness/useExhaustiveDependencies: The revision reloads the same catalog after an explicit retry.
  useEffect(() => {
    if (!accessToken) return;
    const controller = new AbortController();
    setAddOnsLoading(true);
    setAddOnsError(null);
    fetchAddOns(controller.signal)
      .then((catalog) => {
        if (!controller.signal.aborted) setAddOns(catalog);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setAddOns([]);
        setAddOnsError("No pudimos cargar los add-ons.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setAddOnsLoading(false);
      });
    return () => controller.abort();
  }, [accessToken, addOnsRevision]);

  // Catálogo de planes para el paso 2. Si la landing mandó un plan (?plan=Basic),
  // queda preseleccionado con su id y precio reales; si no existe, no se elige nada.
  const hintAppliedRef = useRef(false);
  const latestFlow = useRef(flowState);
  latestFlow.current = flowState;
  // biome-ignore lint/correctness/useExhaustiveDependencies: The revision reloads the same catalog after an explicit retry.
  useEffect(() => {
    if (!accessToken) return;
    const controller = new AbortController();
    setPlansLoading(true);
    setPlansError(null);
    fetchPlans(controller.signal)
      .then((catalog) => {
        if (controller.signal.aborted) return;
        setPlans(catalog);
        if (hintAppliedRef.current) return;
        hintAppliedRef.current = true;
        const current = latestFlow.current;
        if (current.planId || (current.step !== "ADDONS" && current.step !== "REGISTRATION"))
          return;
        const hint = planName.toLowerCase();
        const match = hint && catalog.find((p) => p.name.toLowerCase() === hint);
        if (match) setPlan(match);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setPlansError("No pudimos cargar los planes. Intenta nuevamente.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setPlansLoading(false);
      });
    return () => controller.abort();
  }, [accessToken, planName, setPlan, plansRevision]);

  // Migración (FEAT-25): sus add-ons de hoy vienen marcados, una sola vez y si no eligió otros.
  const addOnHintAppliedRef = useRef(false);
  useEffect(() => {
    if (
      !isMigration ||
      addOnHintAppliedRef.current ||
      addOns.length === 0 ||
      !initialAddOnCodes?.length
    )
      return;
    addOnHintAppliedRef.current = true;
    if (latestFlow.current.step !== "ADDONS") return;
    const ids = addOns.filter((a) => initialAddOnCodes.includes(a.code)).map((a) => a.id);
    setSelectedAddons((prev) => (prev.length > 0 ? prev : ids));
  }, [addOns, initialAddOnCodes, isMigration]);

  const firstChargeNotice = isMigration
    ? (() => {
        const period = isAnnual ? "año" : "mes";
        const date = firstChargePreview(paidUntil, limaToday());
        return date
          ? `Hoy no te cobramos nada. Tu primer cobro será el ${formatLimaDate(date)}: S/ ${summary.total}/${period}. Hasta entonces sigues con tu plan actual.`
          : `Se cobra hoy al registrar tu medio de pago: S/ ${summary.total}/${period}.`;
      })()
    : null;

  const handleCycleChange = (annual: boolean) => {
    setAnnualView(annual);
    if (!flowState.planName || isAnnualPlanName(flowState.planName) === annual) return;
    setPlan(counterpartPlan(plans, flowState.planName, annual) ?? { id: "", name: "", price: 0 });
  };

  const handleStep1Next = async (data: RegisterData) => {
    await register(data);
  };
  const handleStep2Next = () => {
    if (!flowState.planId) return;
    resetDev();
    selectAddOns(selectedAddons);
  };
  const handleSkipAddOns = () => {
    if (!flowState.planId) return;
    resetDev();
    setSelectedAddons([]);
    selectAddOns([]);
  };

  const handleGoBack = () => {
    resetDev();
    setSelectedAddons(flowState.addOnIds);
    goBack();
  };

  const toggleAddon = (id: string) => {
    setSelectedAddons((prev) => (prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]));
  };

  const devPanel = isDev ? (
    <OnboardingDevPanel
      currentStep={currentStep}
      isOverriding={devStepOverride !== null || devPaymentStep !== null}
      paymentStep={paymentStep}
      demoLoaded={devDemoLoaded}
      onStep={(step) => {
        setDevStepOverride(step);
        setDevPaymentStep(null);
      }}
      onPaymentStep={(step) => {
        setDevStepOverride(3);
        setDevPaymentStep(step);
      }}
      onLoadDemo={loadDevDemo}
      onReset={resetDev}
    />
  ) : null;

  const pageRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const screenKey = `${currentStep}:${paymentStep}`;
  const previousScreenRef = useRef<string | null>(null);
  useEffect(() => {
    const page = pageRef.current;
    if (!page || previousScreenRef.current === screenKey) return;
    previousScreenRef.current = screenKey;
    const scroller = page.closest("main");
    if (typeof scroller?.scrollTo === "function") scroller.scrollTo({ top: 0, left: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [screenKey]);

  if (isMigration && flowState.step === "EXISTING_SUBSCRIPTION") {
    // Con migrate solo da ALREADY_SUBSCRIBED quien ya tiene Flow vigente.
    return (
      <AuthLayout>
        <div className={`${styles.stepCard} space-y-4 text-center`}>
          <p className="text-lg font-semibold text-gray-900">Ya estás en Flow.</p>
          <button
            type="button"
            onClick={handleGoToDashboard}
            className="text-sm font-medium text-primary underline"
          >
            Ir a Powip
          </button>
        </div>
      </AuthLayout>
    );
  }

  if (flowState.step === "EXISTING_SUBSCRIPTION" && flowState.subscription) {
    return (
      <AuthLayout>
        <div className={styles.stepCard}>
          <ExistingSubscriptionNotice
            subscription={flowState.subscription}
            continueHref={auth?.company || auth?.user?.companyId ? "/" : "/new-company"}
            refreshSession={refreshSession}
          />
        </div>
      </AuthLayout>
    );
  }

  if (currentStep === 1 && !initialAuth) {
    return (
      <>
        <AuthLayout>
          <AuthPanel
            registration={
              <RegisterForm
                isLoading={flowState.isLoading}
                error={flowState.error}
                onNext={handleStep1Next}
              />
            }
          />
        </AuthLayout>
        {devPanel}
      </>
    );
  }

  return (
    <div ref={pageRef} className={styles.page} data-onboarding-layout="subscription">
      <header className={styles.mobileHeader}>
        <Link
          href={isMigration ? "/" : "https://powip.lat"}
          className={styles.back}
          aria-label="Volver a la página principal"
        >
          <ArrowLeft size={18} aria-hidden="true" />
        </Link>
        <Image
          src="/logo-powip-text.svg"
          alt="Powip"
          width={150}
          height={48}
          className={styles.mobileLogo}
        />
      </header>
      <div className={styles.layout}>
        <BrandPanel
          currentStep={currentStep}
          planName={displayPlanName}
          price={displayPrice}
          isAnnual={displayAnnual}
          summary={summary}
          showPlan={!showShopifyClaim}
        />
        <div className={styles.content}>
          <header className={styles.flowHeader}>
            <h1 ref={headingRef} tabIndex={-1} className={styles.heading}>
              {isMigration ? "Pasate a Flow" : "Configura tu cuenta"}
            </h1>
            {blocked && (
              <p role="alert" className="text-sm font-medium text-red-700">
                Tu acceso a Powip está suspendido. Registra tu tarjeta o Yape para volver a usarlo.
              </p>
            )}
            {/* Con el aviso de Shopify no se pide elegir un plan de Flow ni se muestra su precio en soles. */}
            {!showShopifyClaim && (
              <p className={styles.stepCaption}>
                {currentStep === 3
                  ? summaryLabel(flowState.planName, summary, isAnnual)
                  : planLabel(displayPlanName, displayPrice, displayAnnual)}
              </p>
            )}
            <OnboardingProgress
              currentStep={currentStep}
              steps={isMigration ? MIGRATION_STEPS : STEPS}
            />
          </header>
          <div className={styles.stepCard}>
            {currentStep === 2 && showShopifyClaim && (
              <ShopifyBillingClaimNotice state={shopifyClaim} onRetry={retryShopifyClaim} />
            )}

            {currentStep === 2 && !showShopifyClaim && (
              <Step2
                plans={plans}
                planId={flowState.planId}
                onSelectPlan={setPlan}
                onCycleChange={handleCycleChange}
                onEnterprise={() => setEnterpriseOpen(true)}
                price={flowState.price}
                isAnnual={isAnnual}
                selectedAddons={selectedAddons}
                onToggleAddon={toggleAddon}
                onNext={handleStep2Next}
                onSkipAddOns={handleSkipAddOns}
                plansLoading={plansLoading}
                plansError={plansError}
                onRetryPlans={() => setPlansRevision((revision) => revision + 1)}
                addOnsLoading={addOnsLoading}
                addOnsError={addOnsError}
                onRetryAddOns={() => setAddOnsRevision((revision) => revision + 1)}
                addOns={addOns}
                summary={summary}
              />
            )}

            {currentStep === 3 && (
              <Step3
                planName={flowState.planName}
                price={flowState.price}
                isAnnual={isAnnual}
                summary={summary}
                isLoading={flowState.isLoading}
                step={paymentStep}
                error={flowState.error}
                cardToken={flowState.cardToken}
                redirectUrl={flowState.redirectUrl}
                onBack={handleGoBack}
                onInitiate={initiateCardRegistration}
                onSubscribe={confirmPayment}
                onCheckAgain={verifyPayment}
                onUseAnotherCard={retryWithAnotherCard}
                onRetry={retry}
                onError={setError}
                firstChargeNotice={firstChargeNotice}
                accountEmail={auth?.user?.email}
                rejectedEmail={flowState.rejectedEmail}
                onSubmitBillingEmail={(email) => void submitBillingEmail(email)}
              />
            )}

            {isMigration && currentStep === 4 && (
              <MigrationScheduledSuccess
                firstChargeDate={
                  flowState.step === "MIGRATION_SCHEDULED"
                    ? (flowState.firstChargeDate ?? null)
                    : null
                }
                onGoToDashboard={handleGoToDashboard}
              />
            )}

            {!isMigration && (currentStep === 4 || flowState.step === "DONE") && (
              <StepSuccess
                planName={flowState.planName}
                price={flowState.price}
                isAnnual={isAnnual}
                subscription={subscription}
                onGoToDashboard={handleGoToDashboard}
              />
            )}
          </div>
        </div>
      </div>
      <EnterpriseContactModal open={enterpriseOpen} onClose={() => setEnterpriseOpen(false)} />
      {devPanel}
    </div>
  );
}
