"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLeads } from "@/hooks/useLeads";
import { useAdminInsights, useUsersSummary } from "@/hooks/useSuperadminData";
import { buscarEnPanel, type LeadBuscable, type ResultadoBusqueda } from "@/lib/superadmin/buscador";
import { AvatarInicial } from "../ui";

/**
 * FEAT-37 T6-1 — El buscador global de la barra superior (`.search` + `.dd-search` + `runSearch` del mockup): empresas (por
 * nombre o RUC), usuarios y leads en un solo desplegable de hasta 8 resultados. `⌘K` / `Ctrl+K` enfoca la caja desde
 * cualquier lado, `Escape` la limpia y cierra, y las flechas con Enter recorren y abren un resultado.
 *
 * Busca en lo que haya llegado: si Clientes o Usuarios están caídos (o todavía cargando) simplemente no aportan, y un
 * «Sin resultados» lo dice (qué fuentes no se pudieron leer y cuáles todavía cargan) para que no parezca que no existe. Los leads
 * se piden recién cuando la caja tuvo foco por primera vez (`useLeads(undefined)` no consulta nada), para no cargar el CRM
 * en cada pantalla del panel.
 */

type EstadoFuente = "ok" | "caida" | "cargando";

/** Una fuente sin dato: caída si su consulta falló o no se puede pedir, cargando si todavía no respondió. */
function estadoDeFuente(consulta: { data?: unknown; isError?: boolean } | undefined, pedible = true): EstadoFuente {
  if (consulta?.isError || !pedible) return "caida";
  return consulta?.data === undefined ? "cargando" : "ok";
}

const DESPLEGABLE =
  "absolute inset-x-0 top-[42px] z-[70] overflow-hidden rounded-xl border border-pc-border bg-pc-card text-pc-text shadow-[0_12px_40px_rgba(16,20,40,0.18)]";

export function BuscadorGlobal() {
  const router = useRouter();
  const { auth } = useAuth();
  const idBase = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLInputElement>(null);
  const [texto, setTexto] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [tuvoFoco, setTuvoFoco] = useState(false);
  const [activo, setActivo] = useState(-1);
  const [esMac, setEsMac] = useState(false);

  const insights = useAdminInsights();
  const usuarios = useUsersSummary();
  const leads = useLeads(tuvoFoco ? auth?.accessToken : undefined);

  const leadsBuscables = useMemo<LeadBuscable[] | undefined>(
    () =>
      leads.data?.map((l) => ({
        id: l.id,
        nombre: l.contact_name?.trim() || l.business_name?.trim() || l.email || "Sin nombre",
        empresa: l.business_name,
        email: l.email,
        etapa: l.pipeline_stage,
      })),
    [leads.data],
  );
  const consulta = texto.trim();
  const { total, resultados } = useMemo(
    () => buscarEnPanel(consulta, { filas: insights.data?.rows, usuarios: usuarios.data, leads: leadsBuscables }),
    [consulta, insights.data, usuarios.data, leadsBuscables],
  );
  const visible = abierto && consulta !== "";

  // Qué fuentes no aportan nada, para el «Sin resultados».
  const fuentes: [string, EstadoFuente][] = [
    ["Empresas", estadoDeFuente(insights)],
    ["Usuarios", estadoDeFuente(usuarios)],
    ["Leads", estadoDeFuente(leads, !!auth?.accessToken)],
  ];
  const sinLeer = fuentes.filter(([, estado]) => estado === "caida").map(([nombre]) => nombre);
  const cargando = fuentes.filter(([, estado]) => estado === "cargando").map(([nombre]) => nombre);

  const limpiar = () => {
    setTexto("");
    setAbierto(false);
    setActivo(-1);
  };
  const elegir = (resultado: ResultadoBusqueda) => {
    router.push(resultado.href);
    limpiar();
  };

  useEffect(() => {
    setEsMac(/Mac|iPhone|iPad/.test(navigator.userAgent));
  }, []);

  // ⌘K / Ctrl+K desde cualquier lado del panel.
  useEffect(() => {
    const atajo = (e: KeyboardEvent) => {
      // El autocompletado del navegador puede mandar un keydown sin `key`.
      if (e.key?.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      caja.current?.focus();
      caja.current?.select();
    };
    window.addEventListener("keydown", atajo);
    return () => window.removeEventListener("keydown", atajo);
  }, []);

  // Un clic afuera cierra el desplegable (lo escrito se queda).
  useEffect(() => {
    if (!abierto) return;
    const afuera = (e: MouseEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("mousedown", afuera);
    return () => document.removeEventListener("mousedown", afuera);
  }, [abierto]);

  const idOpcion = (i: number) => `${idBase}-opcion-${i}`;

  const alTeclear = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (resultados.length === 0) return;
      e.preventDefault();
      setAbierto(true);
      const paso = e.key === "ArrowDown" ? 1 : -1;
      setActivo((i) => (i < 0 ? (paso === 1 ? 0 : resultados.length - 1) : (i + paso + resultados.length) % resultados.length));
    } else if (e.key === "Enter" && visible && resultados.length > 0) {
      e.preventDefault();
      elegir(resultados[activo >= 0 ? activo : 0]);
    }
  };

  return (
    <div
      ref={raiz}
      className="relative mx-auto min-w-0 max-w-[440px] flex-1"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        limpiar();
        caja.current?.focus();
      }}
      onBlur={(e) => {
        // El foco se fue a otro lado (Tab): se cierra. Un clic en el desplegable no le quita el foco a la caja.
        const destino = e.relatedTarget as Node | null;
        if (destino && !e.currentTarget.contains(destino)) setAbierto(false);
      }}
    >
      <Search aria-hidden="true" className="pointer-events-none absolute left-[11px] top-1/2 size-4 -translate-y-1/2 text-pc-text-muted" />
      <input
        ref={caja}
        type="text"
        role="combobox"
        aria-label="Buscar en el panel"
        aria-expanded={visible}
        aria-controls={visible && total > 0 ? `${idBase}-lista` : undefined}
        aria-activedescendant={visible && activo >= 0 ? idOpcion(activo) : undefined}
        aria-autocomplete="list"
        placeholder="Buscar empresa, usuario, lead…"
        autoComplete="off"
        spellCheck={false}
        maxLength={100}
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          setAbierto(true);
          setActivo(-1);
        }}
        onFocus={() => {
          setTuvoFoco(true);
          setAbierto(true);
        }}
        onKeyDown={alTeclear}
        className="w-full rounded-[10px] border border-pc-border bg-pc-surface-muted py-[9px] pl-9 pr-14 text-[12.5px] text-pc-text outline-none placeholder:text-pc-text-muted focus:border-pc-primary focus:bg-pc-card focus-visible:ring-2 focus-visible:ring-pc-primary/25"
      />
      <kbd
        aria-hidden="true"
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-[5px] border border-pc-border px-1.5 py-px font-sans text-[11px] text-pc-text-muted"
      >
        {esMac ? "⌘K" : "Ctrl K"}
      </kbd>

      {visible && (
        // Un clic acá no le saca el foco a la caja (así `onBlur` no cierra antes de que llegue el clic a la opción).
        <div className={DESPLEGABLE} onMouseDown={(e) => e.preventDefault()}>
          {total === 0 ? (
            <div role="status" className="space-y-1 px-3.5 py-[11px] text-[12px] text-pc-text-muted">
              <p>Sin resultados para &quot;{consulta}&quot;</p>
              {sinLeer.length > 0 && <p className="text-pc-bad">No se pudieron leer: {sinLeer.join(", ")}</p>}
              {cargando.length > 0 && <p>Todavía cargando: {cargando.join(", ")}</p>}
            </div>
          ) : (
            <div id={`${idBase}-lista`} role="listbox" aria-label={`Resultados (${total})`}>
              <div role="presentation" className="border-b border-pc-border px-3.5 py-3 text-[13px] font-bold">
                Resultados ({total})
              </div>
              {resultados.map((r, i) => (
                <a
                  key={r.id}
                  id={idOpcion(i)}
                  role="option"
                  aria-selected={i === activo}
                  href={r.href}
                  tabIndex={-1}
                  onMouseEnter={() => setActivo(i)}
                  onClick={(e) => {
                    // Con Ctrl/⌘/Mayús o clic del medio, el navegador abre el enlace en otra pestaña.
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    elegir(r);
                  }}
                  className={`flex items-center gap-2.5 border-b border-pc-border-soft px-3.5 py-[11px] outline-none last:border-b-0 hover:bg-pc-surface-muted ${
                    i === activo ? "bg-pc-surface-muted" : ""
                  }`}
                >
                  <AvatarInicial nombre={r.titulo} id={`${r.tipo}:${r.titulo}`} />
                  <span className="min-w-0">
                    <span className="block truncate text-[12px] font-medium">
                      {r.titulo} <span className="text-pc-text-muted">· {r.tipo}</span>
                    </span>
                    <span className="block truncate text-[11px] text-pc-text-muted">{r.detalle}</span>
                  </span>
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
