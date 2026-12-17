"use client";

import { Separator } from "@/components/ui/separator";
import { canSeeWhatsAppTab, hasAdminAccess } from "@/config/permissions.config";
import { useCrmAccess } from "@/hooks/useCrmPlan";
import { useAuth } from "@/contexts/AuthContext";
import { useLabelTemplates } from "@/hooks/useOrderLabels";
import { useSearchParams } from "next/navigation";
import { useRef } from "react";
import CourierCardsTable from "@/features/shipping/couriers/CourierCardsTable";
import ShippingRulesTab from "@/features/shipping/rules/ShippingRulesTab";
import ShippingZonesTab from "@/features/shipping/ShippingZonesTab";
import CourierStatusMappingTable from "./CourierStatusMappingTable";
import WhatsAppNotificationsSection from "./WhatsAppNotificationsSection";

export default function CouriersTarifasTab() {
  const { auth } = useAuth();
  // «WhatsApp y canales» va con el CRM: lo decide ms-crm, sin listas de correos.
  const crmAccess = useCrmAccess(!!auth?.company?.id);
  const searchParams = useSearchParams();
  const companyId = auth?.company?.id;
  const labelTemplates = useLabelTemplates().data;
  const zonesRef = useRef<HTMLElement>(null);
  return (
    <div className="space-y-6">
      {companyId && (
        <CourierCardsTable
          companyId={companyId}
          initialCourierId={searchParams.get("courier")}
          labelTemplates={labelTemplates}
          canEditLabels={hasAdminAccess(auth?.user?.role)}
          onGoToZones={() => zonesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
        />
      )}

      {/* FEAT-39: las zonas también acá. Operaciones las edita y no entra a Configuración › Tiendas (solo admin). */}
      {companyId && (
        <section ref={zonesRef} id="zonas-de-envio" aria-label="Zonas de envío" className="scroll-mt-4 rounded-xl border bg-card p-4 shadow-sm">
          <ShippingZonesTab companyId={companyId} />
        </section>
      )}

      {/* FEAT-39 T3: lo que cobra cada tienda por el envío (Operaciones no entra a Configuración › Tiendas). */}
      {companyId && (
        <section id="envios-por-canal" className="rounded-xl border bg-card p-4 shadow-sm">
          <ShippingRulesTab companyId={companyId} />
        </section>
      )}

      <Separator />

      <section className="rounded-xl border bg-card p-4 shadow-sm">
        <CourierStatusMappingTable />
      </section>

      {canSeeWhatsAppTab(crmAccess.data?.allowed) && (
        <section className="rounded-xl border bg-card p-4 shadow-sm">
          <WhatsAppNotificationsSection />
        </section>
      )}
    </div>
  );
}
