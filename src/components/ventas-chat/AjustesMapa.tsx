"use client";
import { useEffect, useState, type RefObject } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Secciones de Ajustes en el orden del mockup 152. El `id` es el ancla de cada bloque. */
export const AJUSTES_SECCIONES = [
  { id: "aj-plan", label: "Tu plan", text: "Precio, vendedoras incluidas y Pau." },
  { id: "aj-canales", label: "Canales y cuentas", text: "WhatsApp, Instagram, Messenger y TikTok por tienda." },
  { id: "aj-atencion", label: "Atención", text: "SLA, horario, bienvenida y reparto de chats." },
  { id: "aj-equipo", label: "Equipo y tiendas", text: "Qué tiendas atiende cada persona, contra entrega y a quién se cuenta la venta." },
  { id: "aj-pagos", label: "Pagos y cobros", text: "Política de pago por tienda, métodos de cobro y agencias." },
  { id: "aj-privacidad", label: "Privacidad y comentarios", text: "Teléfono oculto y respuestas a comentarios." },
  { id: "aj-llamadas", label: "Llamadas", text: "Horario y reglas para llamar por WhatsApp." },
  { id: "aj-datos", label: "Datos y anuncios", text: "Descargar base, Conversions API, públicos y resultados." },
] as const;

/** Mapa de configuración arriba de Ajustes (J1): «Ir» a cada sección y «Ver todo». */
export function AjustesMapa() {
  const [all, setAll] = useState(false);
  const list = all ? AJUSTES_SECCIONES : AJUSTES_SECCIONES.slice(0, 3);
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <section aria-labelledby="aj-mapa-title" className="space-y-3 rounded-lg border bg-card p-4" data-testid="ajustes-mapa">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 id="aj-mapa-title" className="text-sm font-semibold">
            Mapa de configuración
          </h2>
          <p className="text-xs text-muted-foreground">Todo lo que se configura del CRM, en un solo lugar.</p>
        </div>
        <Button type="button" size="sm" variant="outline" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? "Ver menos" : "Ver todo"}
        </Button>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((s) => (
          <li key={s.id} className="flex items-center gap-2 rounded-md border p-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{s.label}</p>
              <p className="text-xs text-muted-foreground">{s.text}</p>
            </div>
            <Button
              type="button"
              size="sm"
              className="bg-[#4C2FB5] text-white hover:bg-[#4C2FB5]/90"
              aria-label={`Ir a ${s.label}`}
              onClick={() => go(s.id)}
            >
              Ir
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

interface IrA {
  id: string;
  label: string;
}

/** Contador de anclas: nunca repite un id, aunque las tarjetas aparezcan en otro orden al cargar. */
let anchorSeq = 0;

/**
 * Títulos de las tarjetas de Ajustes, en el orden en que se ven. Cada tarjeta recibe un ancla si no tiene.
 * Un botón por tarjeta (su primer título) y por nombre: si una tarjeta tiene dos títulos no se repite
 * (Validación final: dos `h2` en la misma tarjeta daban la misma clave y React avisaba).
 */
export function ajustesIndice(root: HTMLElement): IrA[] {
  const labels = new Set<string>();
  const cards = new Set<HTMLElement>();
  const ids = new Set<string>();
  return [...root.querySelectorAll<HTMLElement>("section h2")].flatMap((h) => {
    const card = h.closest("section");
    const label = h.textContent?.trim() ?? "";
    if (!card || !label || card.dataset.testid === "ajustes-ir-a" || cards.has(card) || labels.has(label)) return [];
    cards.add(card);
    labels.add(label);
    // Sin ancla, o con una que ya usa otra tarjeta: se le da una nueva que no exista en la página.
    if (!card.id || ids.has(card.id)) {
      let id = "";
      do id = `aj-card-${++anchorSeq}`;
      while (root.ownerDocument.getElementById(id));
      card.id = id;
    }
    ids.add(card.id);
    // Que el «Ir a:» fijo no tape el título al llegar.
    card.style.scrollMarginTop = "3.5rem";
    return [{ id: card.id, label }];
  });
}

/**
 * «Ir a:» fijo arriba de Ajustes (CRM v19, cap. 48): un botón por tarjeta. No oculta ni mueve ninguna sección.
 * Se rehace cuando cambian las tarjetas (las de datos aparecen al cargar los ajustes).
 */
export function AjustesIrA({ rootRef }: { rootRef: RefObject<HTMLElement | null> }) {
  const [items, setItems] = useState<IrA[]>([]);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const refresh = () =>
      setItems((prev) => {
        const next = ajustesIndice(root);
        return JSON.stringify(next) === JSON.stringify(prev) ? prev : next;
      });
    refresh();
    const observer = new MutationObserver(refresh);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [rootRef]);
  if (items.length === 0) return null;
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <nav
      aria-label="Ir a una sección de Ajustes"
      className="sticky top-0 z-10 -mx-1 flex gap-1.5 overflow-x-auto border-b bg-background/95 px-1 py-2 backdrop-blur"
      data-testid="ajustes-ir-a"
    >
      <span className="shrink-0 self-center text-xs text-muted-foreground">Ir a:</span>
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          onClick={() => go(it.id)}
          className="shrink-0 rounded-full border bg-card px-2.5 py-1 text-xs hover:border-[#4C2FB5] hover:text-[#4C2FB5]"
        >
          {it.label}
        </button>
      ))}
    </nav>
  );
}

/** Aviso arriba de las tiendas y cuentas (CRM v19, U.5 y cap. 48): los números se conectan solo en Core. */
export function NumerosEnCoreAviso() {
  return (
    <div
      role="note"
      className="flex flex-wrap items-center gap-2 rounded-md border border-[#4C2FB5]/30 bg-[#4C2FB5]/5 p-3 text-xs"
      data-testid="numeros-en-core"
    >
      <p className="min-w-0 flex-1">
        <b>Los números y cuentas se conectan una sola vez en Configuración › WhatsApp y canales.</b> Aquí se ven las
        mismas conexiones; si una no aparece allá, no funciona aquí.
      </p>
      <Button asChild size="sm" variant="outline">
        <Link href="/configuracion/whatsapp">Ir a WhatsApp y canales</Link>
      </Button>
    </div>
  );
}

/** «Por qué POWIP y no un bot» (J12). */
export function PorQuePowip() {
  return (
    <section aria-labelledby="aj-porque-title" className="space-y-2 rounded-lg border bg-[#4C2FB5]/5 p-4">
      <h2 id="aj-porque-title" className="text-sm font-semibold">
        Por qué POWIP y no un bot
      </h2>
      <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
        <li>Las vendedoras siguen al mando: Pau sugiere y responde lo simple, la venta la cierra una persona.</li>
        <li>El chat está unido a tu tienda: stock, precios, pedidos, pagos y envíos salen de POWIP Core.</li>
        <li>Cada venta queda atribuida al chat, la vendedora, la difusión o el anuncio que la trajo.</li>
        <li>Seguimientos con límites y horario: nadie recibe mensajes de más ni fuera de hora.</li>
      </ul>
    </section>
  );
}
