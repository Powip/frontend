"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { CalendarClock, ClipboardList, MessageSquareWarning, PackageCheck, Radar, Settings2, PackagePlus, ScanLine } from "lucide-react";
import GuiasKpiRow from "./_components/GuiasKpiRow";
import PlanificacionTab from "./_components/PlanificacionTab";
import GuiasActivasTab from "./_components/GuiasActivasTab";
import RastreoCourierTab from "./_components/RastreoCourierTab";
import CouriersTarifasTab from "./_components/CouriersTarifasTab";
import NuevaGuiaDialog from "./_components/NuevaGuiaDialog";
import { GlobalScanner } from "../_shared/GlobalScanner";
import { PowipPulseLoader } from "@/components/shared/PowipPulseLoader";
import { AvisosGuias } from "@/components/guides-v23/AvisosGuias";
import { PorRecogerTab, type VistaPorRecoger } from "@/components/guides-v23/PorRecogerTab";
import { SolicitudesTab } from "@/components/guides-v23/SolicitudesTab";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { ShalomDisconnectedBanner } from "@/components/shalom/ShalomDisconnectedBanner";

/* -----------------------------------------------------------------------
   Guías & Courier — pantalla del módulo Operaciones nuevo.
   4 pestañas (mockup v6 — "Armar Guía" dejó de ser pestaña propia): Planificación
   (confirma agendados hacia Preparados), Guías Activas (tabla + gestión),
   Rastreo Courier (Shalom/Aliclik/EVA/Todos) y Couriers & Tarifas (tarifario
   de transporte + integraciones fulfillment). Armar una guía ahora se hace
   únicamente desde Pedidos › Por Despachar, o desde el botón "+ Nueva guía"
   de este header (mismo picker, como diálogo en vez de pestaña).

   Contrato de query params (useSearchParams):
   - tab: agenda|activas|rastreo|config, y con la versión 2.3 (FEAT-43) por-recoger|solicitudes
   - qf: filtro rápido que manda el Tablero (ej. "sin-tracking" → Rastreo Courier)
------------------------------------------------------------------------ */

type GuiasTabKey = "agenda" | "activas" | "rastreo" | "por-recoger" | "solicitudes" | "config";

const TABS: { key: GuiasTabKey; label: string; icon: React.ReactNode; v23?: true }[] = [
  { key: "agenda", label: "Planificación", icon: <CalendarClock className="h-4 w-4" /> },
  { key: "activas", label: "Guías Activas", icon: <ClipboardList className="h-4 w-4" /> },
  { key: "rastreo", label: "Rastreo Courier", icon: <Radar className="h-4 w-4" /> },
  { key: "por-recoger", label: "Por recoger", icon: <PackageCheck className="h-4 w-4" />, v23: true },
  { key: "solicitudes", label: "Solicitudes", icon: <MessageSquareWarning className="h-4 w-4" />, v23: true },
  { key: "config", label: "Couriers & Tarifas", icon: <Settings2 className="h-4 w-4" /> },
];

function GuiasPageInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [nuevaGuiaOpen, setNuevaGuiaOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  const v23 = useGuiasV23();
  const tabs = TABS.filter((t) => v23 || !t.v23);
  const tabParam = searchParams.get("tab");
  const activeTab: GuiasTabKey = tabs.some((t) => t.key === tabParam)
    ? (tabParam as GuiasTabKey)
    : "agenda";
  const qf = searchParams.get("qf") || undefined;
  // El aviso de clave abierta manda el pedido (`pedido=ORD-...`) para que Rastreo lo muestre ya buscado.
  const pedido = searchParams.get("pedido") || undefined;

  const ver = searchParams.get("ver") === "devoluciones" ? "devoluciones" : "abiertas";

  const vistaParam = searchParams.get("vista");
  const vista: VistaPorRecoger = vistaParam === "retornos" || vistaParam === "resolver" || vistaParam === "cerrados" ? vistaParam : "agencia";

  const handleTabChange = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", value);
    // qf solo tiene sentido para la pestaña a la que apuntó el Tablero; al
    // cambiar de pestaña a mano lo limpiamos para no arrastrar un filtro fantasma.
    if (value !== activeTab) {
      params.delete("qf");
      params.delete("pedido");
      params.delete("ver");
      params.delete("vista");
      params.delete("q");
    }
    router.push(`${pathname}?${params.toString()}`);
  };

  return (
    <div className="space-y-4">
      <ShalomDisconnectedBanner />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Guías &amp; Courier</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Planifica lo que sale, controla las guías activas y su rastreo, y administra couriers y tarifas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            className="gap-1.5 bg-primary text-white hover:bg-primary/90"
            onClick={() => setScannerOpen(true)}
          >
            <ScanLine className="h-4 w-4" />
            Escanear
          </Button>
          <Button className="gap-1.5 bg-teal-600 text-white hover:bg-teal-700" onClick={() => setNuevaGuiaOpen(true)}>
            <PackagePlus className="h-4 w-4" />
            Nueva guía
          </Button>
        </div>
      </div>

      <AvisosGuias />
      <GuiasKpiRow />

      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
        <TabsList className="h-auto w-full flex-wrap gap-1.5 rounded-xl bg-muted p-1.5">
          {tabs.map((t) => (
            <TabsTrigger
              key={t.key}
              value={t.key}
              className="flex-1 gap-1.5 rounded-lg px-3 py-2.5 text-sm font-semibold text-muted-foreground transition-colors data-[state=active]:bg-primary data-[state=active]:text-primary-foreground dark:data-[state=active]:bg-primary dark:data-[state=active]:text-primary-foreground data-[state=active]:shadow-sm"
            >
              {t.icon}
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="agenda" className="mt-4">
          <PlanificacionTab />
        </TabsContent>
        <TabsContent value="activas" className="mt-4">
          <GuiasActivasTab />
        </TabsContent>
        <TabsContent value="rastreo" className="mt-4">
          <RastreoCourierTab qf={qf} pedido={pedido} />
        </TabsContent>
        {v23 && (
          <>
            <TabsContent value="por-recoger" className="mt-4">
              <PorRecogerTab key={`${vista}-${searchParams.get("q") ?? ""}`} vistaInicial={vista} buscar={searchParams.get("q") ?? undefined} />
            </TabsContent>
            <TabsContent value="solicitudes" className="mt-4">
              <SolicitudesTab key={ver} vistaInicial={ver} />
            </TabsContent>
          </>
        )}
        <TabsContent value="config" className="mt-4">
          <CouriersTarifasTab />
        </TabsContent>
      </Tabs>

      <NuevaGuiaDialog open={nuevaGuiaOpen} onOpenChange={setNuevaGuiaOpen} />
      <GlobalScanner open={scannerOpen} onOpenChange={setScannerOpen} />
    </div>
  );
}

export default function GuiasPage() {
  return (
    <Suspense fallback={<PowipPulseLoader label="Cargando guías..." />}>
      <GuiasPageInner />
    </Suspense>
  );
}
