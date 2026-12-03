"use client";

import { Separator } from "@/components/ui/separator";
import { canSeeWhatsAppTab } from "@/config/permissions.config";
import { useAuth } from "@/contexts/AuthContext";
import { useSearchParams } from "next/navigation";
import CourierCardsTable from "@/features/shipping/couriers/CourierCardsTable";
import ShippingRulesTab from "@/features/shipping/rules/ShippingRulesTab";
import CourierStatusMappingTable from "./CourierStatusMappingTable";
import WhatsAppNotificationsSection from "./WhatsAppNotificationsSection";

export default function CouriersTarifasTab() {
  const { auth } = useAuth();
  const searchParams = useSearchParams();
  const companyId = auth?.company?.id;
  return (
    <div className="space-y-6">
      {companyId && <CourierCardsTable companyId={companyId} initialCourierId={searchParams.get("courier")} />}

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

      {canSeeWhatsAppTab(auth?.user?.email) && (
        <section className="rounded-xl border bg-card p-4 shadow-sm">
          <WhatsAppNotificationsSection />
        </section>
      )}
    </div>
  );
}
