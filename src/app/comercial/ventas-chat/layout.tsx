"use client";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Bell, Maximize2, Minimize2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCrmMe } from "@/hooks/useCrmMe";
import { useCrmOpen } from "@/hooks/useCrmOpen";
import { useCrmAccess } from "@/hooks/useCrmPlan";
import { CrmPaywall, PauPaywall } from "@/components/ventas-chat/CrmPaywall";
import WhatsAppCallOverlay from "@/components/ventas-chat/WhatsAppCallOverlay";
import { SoundsDialog } from "@/components/ventas-chat/SoundsControl";
import { CRM_TOP_STATUS_ID, VistaProvider, useCrmNarrowWindow, useVista } from "@/components/ventas-chat/VistaContext";
import { useSaleAccess } from "@/components/ventas-chat/salePermissions";
import { CrmSideMenu } from "@/components/ventas-chat/CrmSideMenu";
import { PAU_TAB_HREF, isCrmTabActive, visibleCrmTabs } from "./tabs";

const INBOX_HREF = "/comercial/ventas-chat/bandeja";

/** Control de la cabecera (mockup 152): Vista completa / Vista enfocada + campanita de sonidos. */
function ViewModeControl() {
  const { focused, setFocused } = useVista();
  const [sounds, setSounds] = useState(false);
  const btn = (on: boolean) =>
    cn(
      "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-sm font-medium transition-colors min-[420px]:px-3",
      on ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
    );
  return (
    <div role="group" aria-label="Modo de vista" className="flex max-w-full shrink-0 items-center gap-1 rounded-xl border bg-muted p-1">
      <button type="button" data-testid="setfull" aria-pressed={!focused} onClick={() => setFocused(false)} className={btn(!focused)}>
        <Maximize2 className="h-4 w-4" aria-hidden />
        {/* Revisión F6: en celular angosto dice «Completa» / «Enfocada» para no salirse del ancho. */}
        <span className="max-[419px]:sr-only">Vista </span>
        <span className="max-[419px]:capitalize">completa</span>
      </button>
      <button type="button" data-testid="setfocus" aria-pressed={focused} onClick={() => setFocused(true)} className={btn(focused)}>
        <Minimize2 className="h-4 w-4" aria-hidden />
        <span className="max-[419px]:sr-only">Vista </span>
        <span className="max-[419px]:capitalize">enfocada</span>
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
  const router = useRouter();
  const { isAdmin, level, fromServer } = useCrmMe();
  const { focused } = useVista();
  const narrowWindow = useCrmNarrowWindow();
  const access = useCrmAccess();
  // Sin Pau pagado la pantalla de Pau no se muestra (y su ruta enseña cómo agregarlo).
  const pauPaid = access.data?.pau === true;
  const exportAccess = useSaleAccess(access.data?.allowed === true && !isAdmin);
  // U.6: con acceso confirmado, la Asesora avisa una vez que abrió el CRM (ms-crm decide si la suma).
  useCrmOpen(access.data?.allowed === true && fromServer && level === "agent");
  const tabs = visibleCrmTabs({ isAdmin, pauPaid, canExport: exportAccess.can("crm.data.export") === true });
  const onPau = pathname === PAU_TAB_HREF || pathname.startsWith(`${PAU_TAB_HREF}/`);
  // La bandeja se fija al alto de la ventana: la página no scrollea, solo lista, hilo y panel.
  const onInbox = pathname === INBOX_HREF || pathname.startsWith(`${INBOX_HREF}/`);
  // Sin respuesta «allowed» (error, sin pago, correo no permitido) el CRM queda cerrado.
  if (access.isLoading || access.data?.allowed !== true) {
    return <CrmPaywall access={access.data} loading={access.isLoading} />;
  }
  const current = tabs.find((t) => isCrmTabActive(pathname, t.href));
  // En la bandeja el alto es del chat: sin título grande ni subtítulo, también en vista completa (v19).
  const compactTop = focused || onInbox;
  // CRM v19 (cap. 5): menú propio a la izquierda (212 px; en vista enfocada, íconos de 60 px).
  // Las pantallas siguen también en el menú lateral de Powip. Hasta 900 px manda el selector «Pantalla».
  const screenPicker = (
    <label className="flex min-w-0 flex-1 basis-full items-center gap-2 text-sm sm:basis-auto min-[901px]:hidden" data-testid="crm-screen-picker">
      <span className="shrink-0 font-medium text-muted-foreground">Pantalla</span>
      <select
        aria-label="Pantalla de Ventas por chat"
        value={current?.href ?? ""}
        onChange={(e) => {
          if (e.target.value) router.push(e.target.value);
        }}
        className="h-9 min-w-0 flex-1 rounded-lg border bg-card px-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
      >
        {!current && <option value="">Elige una pantalla</option>}
        {tabs.map((t) => (
          <option key={t.href} value={t.href}>
            {t.group} · {t.label}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div
      className={cn(
        "flex min-w-0",
        // «h-screen» lo toma el contenedor de la app como «el alto que queda» (sin sumar otro scroll).
        onInbox && "h-screen",
      )}
      data-crm-view={focused ? "focus" : "full"}
    >
      {/* Revisión 3: en la bandeja, bajo 1440 px, el menú va en íconos también en vista completa (el chat no queda angosto). */}
      <CrmSideMenu tabs={tabs} pathname={pathname} focused={focused || (onInbox && narrowWindow)} />
      <div
        className={cn(
          "min-w-0 flex-1",
          compactTop ? "space-y-2 p-2 md:p-3" : "space-y-4 p-4 md:p-6",
          onInbox && "flex min-h-0 flex-col overflow-y-auto",
        )}
      >
        {compactTop ? (
          // Vista enfocada y bandeja: sin título ni subtítulo a la vista; selector (celular) y control
          // en una sola franja. El título queda para lectores de pantalla.
          <div className="flex flex-wrap items-center justify-end gap-2">
            <h1 className="sr-only">Ventas por chat</h1>
            {/* La Bandeja pone aquí «En vivo / Reconectando…». */}
            <div id={CRM_TOP_STATUS_ID} className="flex items-center empty:hidden" />
            {screenPicker}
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
            <div className="mt-2 flex w-full max-w-md justify-center min-[901px]:hidden">{screenPicker}</div>
          </div>
        )}
        {onPau && !pauPaid ? <PauPaywall /> : onInbox ? <div className="flex min-h-0 flex-1 flex-col">{children}</div> : children}
        {/* Llamadas reales de WhatsApp: entrantes, salientes y resultado. */}
        <WhatsAppCallOverlay />
      </div>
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
