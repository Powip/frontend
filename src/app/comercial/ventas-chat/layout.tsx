"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Bell, Maximize2, Minimize2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCrmMe } from "@/hooks/useCrmMe";
import { useCrmAccess } from "@/hooks/useCrmPlan";
import { CrmPaywall, PauPaywall } from "@/components/ventas-chat/CrmPaywall";
import WhatsAppCallOverlay from "@/components/ventas-chat/WhatsAppCallOverlay";
import { SoundsDialog } from "@/components/ventas-chat/SoundsControl";
import { VistaProvider, useVista } from "@/components/ventas-chat/VistaContext";
import { PAU_TAB_HREF, VENTAS_CHAT_TABS } from "./tabs";

const INBOX_HREF = "/comercial/ventas-chat/bandeja";

/** Control de la cabecera (mockup 152): Vista completa / Vista enfocada + campanita de sonidos. */
function ViewModeControl() {
  const { focused, setFocused } = useVista();
  const [sounds, setSounds] = useState(false);
  const btn = (on: boolean) =>
    cn(
      "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
      on ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
    );
  return (
    <div role="group" aria-label="Modo de vista" className="flex shrink-0 items-center gap-1 rounded-xl border bg-muted p-1">
      <button type="button" data-testid="setfull" aria-pressed={!focused} onClick={() => setFocused(false)} className={btn(!focused)}>
        <Maximize2 className="h-4 w-4" aria-hidden />
        Vista completa
      </button>
      <button type="button" data-testid="setfocus" aria-pressed={focused} onClick={() => setFocused(true)} className={btn(focused)}>
        <Minimize2 className="h-4 w-4" aria-hidden />
        Vista enfocada
      </button>
      <button
        type="button"
        aria-label="Sonidos y avisos"
        title="Sonidos y avisos"
        onClick={() => setSounds(true)}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-card/60 hover:text-foreground"
      >
        <Bell className="h-4 w-4" aria-hidden />
      </button>
      {sounds && <SoundsDialog onClose={() => setSounds(false)} />}
    </div>
  );
}

function VentasChatShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { isAdmin } = useCrmMe();
  const { focused } = useVista();
  const access = useCrmAccess();
  // Sin Pau pagado la pestaña de Pau no se muestra (y su ruta enseña cómo agregarlo).
  const pauPaid = access.data?.pau === true;
  const tabs = VENTAS_CHAT_TABS.filter((t) => (!t.adminOnly || isAdmin) && (t.href !== PAU_TAB_HREF || pauPaid));
  const onPau = pathname === PAU_TAB_HREF || pathname.startsWith(`${PAU_TAB_HREF}/`);
  // La bandeja se fija al alto de la ventana: la página no scrollea, solo lista, hilo y panel.
  const onInbox = pathname === INBOX_HREF || pathname.startsWith(`${INBOX_HREF}/`);
  // Sin respuesta «allowed» (error, sin pago, correo no permitido) el CRM queda cerrado.
  if (access.isLoading || access.data?.allowed !== true) {
    return <CrmPaywall access={access.data} loading={access.isLoading} />;
  }
  const nav = (
    // Control segmentado (mockup 152): pastillas con ícono dentro de una franja suave.
    // En escritorio las pestañas bajan a otra fila (sin scroll horizontal), como el mockup v8.
    <nav
      aria-label="Secciones de Ventas por chat"
      className={cn(
        "flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl border bg-muted p-1 md:flex-wrap md:gap-y-1 md:overflow-visible",
        // Vista completa: tope de 72rem para que en pantallas anchas (1920) también queden
        // 2 filas parejas, como el mockup, y no una franja larga de punta a punta.
        focused ? "min-w-0 flex-1 md:justify-start" : "mx-auto md:max-w-[min(100%,72rem)] md:justify-center",
      )}
      data-testid="crm-nav"
    >
      {tabs.map((t) => {
        const active = pathname === t.href || pathname.startsWith(`${t.href}/`);
        const Icon = t.icon;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
              active ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
  return (
    <div
      className={cn(
        focused ? "space-y-2 p-2 md:p-3" : "space-y-4 p-4 md:p-6",
        // «h-screen» lo toma el contenedor de la app como «el alto que queda» (sin sumar otro scroll).
        onInbox && "flex h-screen flex-col overflow-y-auto",
      )}
      data-crm-view={focused ? "focus" : "full"}
    >
      {focused ? (
        // Vista enfocada: sin título ni subtítulo; pestañas y control en una sola franja.
        <div className="flex items-start gap-2">
          {nav}
          <ViewModeControl />
        </div>
      ) : (
        <div className="flex flex-col items-center gap-1 text-center">
          <h1 className="text-2xl font-semibold">Ventas por chat</h1>
          <p className="text-sm text-muted-foreground">
            Vende más con tu mismo equipo · WhatsApp, Instagram y Messenger en una sola bandeja, con Pau
          </p>
          <div className="mt-1">
            <ViewModeControl />
          </div>
          <div className="mt-2 flex w-full justify-center">{nav}</div>
        </div>
      )}
      {onPau && !pauPaid ? <PauPaywall /> : onInbox ? <div className="flex min-h-0 flex-1 flex-col">{children}</div> : children}
      {/* Llamadas reales de WhatsApp: entrantes, salientes y resultado. */}
      <WhatsAppCallOverlay />
    </div>
  );
}

export default function VentasChatLayout({ children }: { children: ReactNode }) {
  return (
    <VistaProvider>
      <VentasChatShell>{children}</VentasChatShell>
    </VistaProvider>
  );
}
