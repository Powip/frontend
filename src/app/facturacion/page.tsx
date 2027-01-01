"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { InactiveIssuersAlert } from "@/app/facturacion/components/InactiveIssuersAlert";
import { IssuerAccessAlerts } from "@/app/facturacion/components/IssuerAccessAlerts";
import { ALL_ISSUERS, IssuerFilterSelect } from "@/app/facturacion/components/IssuerFilterSelect";
import { AddIssuerFlow } from "@/app/facturacion/components/modals/AddIssuerFlow";
import NotaCreditoModal from "@/app/facturacion/components/modals/NotaCreditoModal";
import { SolicitudesNotaCredito } from "@/app/facturacion/components/SolicitudesNotaCredito";
import { AyudaTab } from "@/app/facturacion/components/tabs/AyudaTab";
import { CertificadoTab } from "@/app/facturacion/components/tabs/CertificadoTab";
import { EmisoresTab } from "@/app/facturacion/components/tabs/EmisoresTab";
import { GuiasTab } from "@/app/facturacion/components/tabs/GuiasTab";
import { NotasTab } from "@/app/facturacion/components/tabs/NotasTab";
import { ReportesTab } from "@/app/facturacion/components/tabs/ReportesTab";
import { SeriesTab } from "@/app/facturacion/components/tabs/SeriesTab";
import { abrirPdfNota, toNotaReporte } from "@/app/facturacion/lib/notas-credito";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useCreditNoteApprovalSettings } from "@/features/sunat/credit-note-request/use-credit-note-requests";
import { useExtraRucSummary } from "@/features/sunat/extra-ruc/hooks/use-extra-ruc-summary";
import type { ExtraRucPurchase } from "@/features/sunat/extra-ruc/models/extra-ruc";
import { DEFAULT_EXTRA_RUC_PRICE } from "@/features/sunat/extra-ruc/utils/ruc-slots";
import { useSunatDocumentPdf } from "@/features/sunat/sunat-document/hooks/use-sunat-document-pdf";
import type { TaxDocumentRow } from "@/features/sunat/sunat-document/types/tax-document-row";
import { getCreditableBalance } from "@/features/sunat/sunat-document/utils/build-credit-note-request";
import { useSunatProfiles } from "@/features/sunat/sunat-profile/hooks/use-sunat-profiles";
import type { SunatProfile } from "@/features/sunat/sunat-profile/models/sunat-profile";
import { getCertificateStatus } from "@/features/sunat/sunat-profile/utils/get-certificate-status";
import { getDefaultIssuer } from "@/features/sunat/sunat-profile/utils/issuers";
import { useFacturacionMock } from "@/hooks/useFacturacionMock";
import { useTaxDocuments } from "@/hooks/useTaxDocuments";
import { cn } from "@/lib/utils";
import { isPaidNotRenewing } from "./components/ExtraRucSlotsCard";
import { TaxDocumentsTab } from "./components/tabs/TaxDocumentsTab";

const TABS_FROM_LINK = new Set(["comprobantes", "guias", "nc", "reportes", "emisores"]);

/**
 * Abre la pestaña de `?tab=` (p. ej. el aviso de la campanita «Solicitud de nota de
 * crédito» lleva a /facturacion?tab=nc). Reacciona también si ya estás en la página.
 */
function TabFromLink({ onTab }: { onTab: (tab: string) => void }) {
  const tab = useSearchParams().get("tab");
  useEffect(() => {
    if (tab && TABS_FROM_LINK.has(tab)) onTab(tab);
  }, [tab, onTab]);
  return null;
}

/** `?nota=<pedido>&queda=<monto>`: viene de un pedido anulado y abre su nota de crédito. */
function NotaFromLink({ ready, onNota }: { ready: boolean; onNota: (orderId: string, queda: number) => void }) {
  const params = useSearchParams();
  const router = useRouter();
  const nota = params.get("nota");
  const queda = Number(params.get("queda")) || 0;
  const atendida = useRef<string | null>(null);
  useEffect(() => {
    if (!nota) atendida.current = null;
    if (!nota || !ready || atendida.current === nota) return;
    atendida.current = nota;
    onNota(nota, Math.max(0, queda));
    router.replace("/facturacion");
  }, [nota, queda, ready, onNota, router]);
  return null;
}

export default function FacturacionPage() {
  const { auth, loading: authLoading } = useAuth();
  const router = useRouter();

  // Single source of truth for comprobantes: real sales + SUNAT documents.
  // Guías de remisión are real since FEAT-24 H12 (ms-sunat GRE); only the
  // notas still come from the in-memory useFacturacionMock.
  const taxDocuments = useTaxDocuments();

  const mock = useFacturacionMock();

  const { data: sunatProfiles = [], isLoading: profilesLoading } = useSunatProfiles();
  const { data: extraRucSummary } = useExtraRucSummary();

  // Agregar RUC (incluido o de pago). Al volver de la pasarela con el cupo pagado llegan nuevoRuc y razonSocial:
  // se abre directo la subida del certificado con esos datos.
  const [addIssuerOpen, setAddIssuerOpen] = useState(false);
  const [paidIdentity, setPaidIdentity] = useState<
    { ruc: string; razonSocial: string } | undefined
  >();
  const [reactivate, setReactivate] = useState<
    { ruc: string; razonSocial: string; profileId: string } | undefined
  >();
  const [repay, setRepay] = useState<
    { ruc: string; razonSocial: string; paidUntil?: string | null } | undefined
  >();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paidRuc = params.get("nuevoRuc");
    const paidRazonSocial = params.get("razonSocial");

    if (paidRuc && paidRazonSocial) {
      setPaidIdentity({ ruc: paidRuc, razonSocial: paidRazonSocial });
      setReactivate(undefined);
      setRepay(undefined);
      setAddIssuerOpen(true);
      setActiveTab("emisores");
      // Limpia la URL para que recargar la página no vuelva a abrir el modal.
      router.replace("/facturacion");
    }
  }, [router]);

  const openAddIssuer = () => {
    setPaidIdentity(undefined);
    setReactivate(undefined);
    setRepay(undefined);
    setAddIssuerOpen(true);
  };

  const openReactivate = (profile: SunatProfile) => {
    setPaidIdentity(undefined);
    setReactivate({ ruc: profile.ruc, razonSocial: profile.razonSocial, profileId: profile.id });
    setRepay(undefined);
    setAddIssuerOpen(true);
  };

  // Volver a pagar un cupo dado de baja o vencido (tarjeta de cupos).
  const openRepay = (purchase: ExtraRucPurchase) => {
    setPaidIdentity(undefined);
    setReactivate(undefined);
    // Si sigue pagado (dado de baja, aún vigente), el mes nuevo empieza al vencer: se avisa en el modal.
    setRepay({
      ruc: purchase.ruc,
      razonSocial: purchase.razonSocial,
      paidUntil: isPaidNotRenewing(purchase) ? purchase.activeUntil : null,
    });
    setAddIssuerOpen(true);
  };

  const activeProfiles = sunatProfiles.filter((profile) => profile.isActive);

  const hasCertificate = activeProfiles.length > 0;

  const expiringCertificates = activeProfiles
    .map((profile) => ({
      profile,
      ...getCertificateStatus(profile),
    }))
    .filter(({ status }) => status === "bad" || status === "warn");

  // Multi-RUC: RUC selected in the bar (ALL_ISSUERS = every RUC). A RUC that
  // was deleted or deactivated falls back to "all".
  const [issuerSelection, setIssuerSelection] = useState<string>(ALL_ISSUERS);
  const issuerFilter = activeProfiles.some((profile) => profile.id === issuerSelection)
    ? issuerSelection
    : ALL_ISSUERS;
  const [activeTab, setActiveTab] = useState("comprobantes");

  const [ncOpen, setNcOpen] = useState(false);
  const [ncPreselectId, setNcPreselectId] = useState<string | undefined>();
  /** Con un pedido anulado: lo que se quedó en el negocio, para proponer el monto. */
  const [ncQueda, setNcQueda] = useState<number | undefined>();

  const { mutateAsync: downloadSunatDocumentPdf } = useSunatDocumentPdf();

  // «Notas de crédito requieren aprobación» (opción por empresa en ms-sunat). Quien no
  // es la dueña solo envía solicitudes; el servidor lo vuelve a comprobar al emitir.
  const { data: creditNoteApproval } = useCreditNoteApprovalSettings();
  const approvalRequired = creditNoteApproval?.approvalRequired === true;
  const needsCreditNoteApproval = approvalRequired && creditNoteApproval?.isOwner !== true;

  useEffect(() => {
    if (!authLoading && !auth?.company) {
      toast.error("No tienes una empresa asociada.");
      router.push("/dashboard");
    }
  }, [auth, authLoading, router]);

  if (authLoading || !auth?.company) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
      </div>
    );
  }

  const openNotaCredito = (row?: TaxDocumentRow) => {
    setNcPreselectId(row?.sale.id);
    setNcQueda(undefined);
    setNcOpen(true);
  };

  // Facturas/boletas accepted by SUNAT that still have an amount to credit.
  const aceptados = taxDocuments.creditRows.filter((row) => {
    const document = row.taxDocument;
    return (
      (document?.taxDocumentType === "01" || document?.taxDocumentType === "03") &&
      (document.cdrStatus === "ACCEPTED" || document.cdrStatus === "ACCEPTED_WITH_OBSERVATION") &&
      getCreditableBalance(document, taxDocuments.documents) > 0
    );
  });

  const openNotaFromLink = (orderId: string, queda: number) => {
    if (!aceptados.some((row) => row.sale.id === orderId)) {
      toast.info(
        taxDocuments.error
          ? "No se pudieron cargar los comprobantes. Actualiza la página e intenta otra vez."
          : "Ese pedido no tiene una boleta o factura aceptada por SUNAT con saldo por acreditar. Si la acabas de emitir, espera a que SUNAT la acepte; si es de otra tienda, cambia el filtro de tiendas.",
      );
      return;
    }
    setNcPreselectId(orderId);
    setNcQueda(queda);
    setNcOpen(true);
  };

  // Credit notes of the RUC chosen in the filter ("Todos" = every RUC).
  const issuerRuc = activeProfiles.find((profile) => profile.id === issuerFilter)?.ruc;
  const notasCredito = issuerRuc
    ? taxDocuments.creditNotes.filter((nota) => nota.rucIssuer === issuerRuc)
    : taxDocuments.creditNotes;

  const refreshAll = () => {
    taxDocuments.refreshSales();
    taxDocuments.refreshListDocuments();
  };

  const isRefreshing = taxDocuments.loading;

  // Rejected documents per RUC, for the badge on each RUC chip.
  const failuresByRuc: Record<string, number> = {};
  for (const row of taxDocuments.rows) {
    if (row.taxDocument?.cdrStatus === "REJECTED") {
      failuresByRuc[row.taxDocument.rucIssuer] =
        (failuresByRuc[row.taxDocument.rucIssuer] ?? 0) + 1;
    }
  }

  return (
    <div className="facturacion-theme mx-auto max-w-7xl space-y-6 p-6">
      <Suspense fallback={null}>
        <TabFromLink onTab={setActiveTab} />
        <NotaFromLink ready={!taxDocuments.loading} onNota={openNotaFromLink} />
      </Suspense>

      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Facturación SUNAT</h1>

          <p className="mt-1 text-muted-foreground">
            Comprobantes, guías de remisión y notas de crédito/débito — con reportes listos para tu
            contador.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Button onClick={refreshAll} variant="outline" className="gap-2" disabled={isRefreshing}>
            <RefreshCw className={cn("h-4 w-4", isRefreshing && "animate-spin")} />
            Actualizar Lista
          </Button>
        </div>
      </div>

      {taxDocuments.error && (
        <div role="alert" className="rounded border border-red-200 p-4 space-y-2">
          <p>No se pudieron cargar las ventas o sus comprobantes. Reintenta antes de emitir.</p>
          <Button onClick={refreshAll}>Reintentar</Button>
        </div>
      )}
      {/* SUNAT profile / certificate warning */}
      {!profilesLoading && !hasCertificate && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />

          <div>
            <span className="font-semibold">Aún no configuraste tu certificado digital. </span>
            Configúralo en la pestaña &quot;Certificado Digital&quot; para poder firmar tus
            comprobantes.
          </div>
        </div>
      )}

      {/* SUNAT refusing a RUC for a document type (SOL credentials / permissions) */}
      <IssuerAccessAlerts rows={taxDocuments.rows} />

      {/* Expiring certificates */}
      {expiringCertificates.map(({ profile, daysToExpire, status }) => (
        <div
          key={profile.id}
          className={cn(
            "flex items-start gap-3 rounded-xl border px-4 py-3 text-sm",
            status === "bad"
              ? "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40"
              : "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40",
          )}
        >
          <AlertTriangle
            className={cn(
              "mt-0.5 h-4 w-4 shrink-0",
              status === "bad" ? "text-red-600" : "text-amber-600",
            )}
          />

          <div>
            <span className="font-semibold">
              {status === "bad"
                ? `El certificado de ${profile.razonSocial} ha expirado. `
                : `El certificado de ${profile.razonSocial} vence en ${daysToExpire} días. `}
            </span>
            RUC {profile.ruc}. Renuévalo antes de que expire para no interrumpir la emisión de
            comprobantes.
          </div>
        </div>
      ))}

      {/* RUC desactivados: para usarlos hay que pagar su cupo (S/ 30/mes cada uno) */}
      <InactiveIssuersAlert
        profiles={sunatProfiles}
        pricePerRuc={extraRucSummary?.pricePerRuc ?? DEFAULT_EXTRA_RUC_PRICE}
        summary={extraRucSummary}
        onManage={() => setActiveTab("emisores")}
        onPay={openReactivate}
      />

      {/* RUC emisor (multi-RUC): chips between the alerts and the tabs */}
      <IssuerFilterSelect
        profiles={sunatProfiles}
        value={issuerFilter}
        onChange={setIssuerSelection}
        failuresByRuc={failuresByRuc}
        onAddIssuer={openAddIssuer}
        summary={extraRucSummary}
      />

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="h-auto w-full max-w-full justify-start gap-1 overflow-x-auto overflow-y-hidden bg-transparent p-0 pb-1 lg:flex-wrap lg:overflow-visible">
          <TabsTrigger
            value="comprobantes"
            className="flex-none data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            Comprobantes
          </TabsTrigger>

          <TabsTrigger
            value="guias"
            className="flex-none data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            Guías de Remisión
          </TabsTrigger>

          <TabsTrigger
            value="nc"
            className="flex-none data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            Notas de Crédito / Débito
          </TabsTrigger>

          <TabsTrigger
            value="reportes"
            className="flex-none data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            Reportes
          </TabsTrigger>

          <TabsTrigger
            value="emisores"
            className="flex-none data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            Emisores (RUC)
          </TabsTrigger>

          <TabsTrigger
            value="cert"
            className="flex-none data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            Certificado Digital
          </TabsTrigger>

          <TabsTrigger
            value="series"
            className="flex-none data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            Series y Correlativos
          </TabsTrigger>

          <TabsTrigger
            value="ayuda"
            className="flex-none data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            Ayuda
          </TabsTrigger>
        </TabsList>

        {/* NEW Tax Documents implementation */}
        <TabsContent value="comprobantes" className="pt-4">
          <TaxDocumentsTab
            comprobantes={taxDocuments}
            onGenerarNota={openNotaCredito}
            issuerFilter={issuerFilter}
          />
        </TabsContent>

        {/* FEAT-24 H12: real GRE remitente (ms-sunat). The order picker reuses the real sales. */}
        <TabsContent value="guias" className="pt-4">
          <GuiasTab
            comprobanteRows={taxDocuments.rows}
            issuer={(() => {
              // With "Todos los RUC" selected, print with the default RUC so the
              // user is never blocked; a specific RUC in the filter wins. A GRE of
              // another RUC is still refused in GuiasTab (it names the RUC to pick).
              const profile =
                activeProfiles.find((item) => item.id === issuerFilter) ??
                getDefaultIssuer(sunatProfiles);
              return profile
                ? { ruc: profile.ruc, razonSocial: profile.razonSocial, direccion: profile.address }
                : undefined;
            })()}
          />
        </TabsContent>

        {/* Legacy tab: no backend yet for notas emission (mock only). */}

        <TabsContent value="nc" className="pt-4">
          <NotasTab
            notas={notasCredito}
            documents={taxDocuments.documents}
            hasAceptados={aceptados.length > 0}
            onNuevaNota={() => openNotaCredito()}
            onImprimir={(nota) => abrirPdfNota(() => downloadSunatDocumentPdf(nota.id))}
            nuevaNotaLabel={
              needsCreditNoteApproval ? "Solicitar Nota de Crédito" : "Nueva Nota de Crédito"
            }
            solicitudes={
              approvalRequired ? (
                <SolicitudesNotaCredito
                  isOwner={creditNoteApproval?.isOwner === true}
                  documents={taxDocuments.documents}
                />
              ) : null
            }
          />
        </TabsContent>

        <TabsContent value="reportes" className="pt-4">
          <ReportesTab
            comprobanteRows={taxDocuments.rows}
            notas={notasCredito.map((nota) => toNotaReporte(nota, taxDocuments.documents))}
            issuer={activeProfiles.find((profile) => profile.id === issuerFilter)}
            showIssuerColumn={activeProfiles.length > 1}
          />
        </TabsContent>

        <TabsContent value="emisores" className="pt-4">
          <EmisoresTab
            comprobanteRows={taxDocuments.rows}
            onOpenIssuer={(profileId, tab) => {
              setIssuerSelection(profileId);
              setActiveTab(tab);
            }}
            onAddIssuer={openAddIssuer}
            onReactivate={openReactivate}
            onRepay={openRepay}
          />
        </TabsContent>

        <TabsContent value="cert" className="pt-4">
          <CertificadoTab onAddIssuer={openAddIssuer} />
        </TabsContent>

        <TabsContent value="series" className="pt-4">
          <SeriesTab issuerFilter={issuerFilter} />
        </TabsContent>

        <TabsContent value="ayuda" className="pt-4">
          <AyudaTab />
        </TabsContent>
      </Tabs>

      <AddIssuerFlow
        // Al volver de la pasarela se espera a tener los RUC: si el pagado ya existe se activa, no se pide certificado.
        isOpen={addIssuerOpen && !(paidIdentity && profilesLoading)}
        onClose={() => setAddIssuerOpen(false)}
        profiles={sunatProfiles}
        paidIdentity={paidIdentity}
        reactivate={reactivate}
        repay={repay}
      />

      <NotaCreditoModal
        isOpen={ncOpen}
        onClose={() => setNcOpen(false)}
        aceptados={aceptados}
        documents={taxDocuments.documents}
        profiles={activeProfiles}
        preselectId={ncPreselectId}
        quedaEnNegocio={ncQueda}
        needsApproval={needsCreditNoteApproval}
        onSolicitada={() => setActiveTab("nc")}
        onEmitida={() => {
          // The list query is not under `sunatDocumentKeys.all`: refresh it so the credited
          // balance (and a fully credited sale back to «Sin emitir») shows right away.
          taxDocuments.refreshListDocuments();
          setActiveTab("nc");
        }}
      />
    </div>
  );
}
