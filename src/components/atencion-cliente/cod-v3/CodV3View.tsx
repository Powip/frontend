"use client";

import { useState } from "react";
import { useLlamadasOps, useLlamadasOpsActiva, usePresenciaCod } from "@/hooks/useCod";
import type { ContextoCod } from "@/services/codService";
import { CodBandeja } from "./CodBandeja";
import { CodCierre } from "./CodCierre";
import { CodConfiguracion, type SeccionConfig } from "./CodConfiguracion";
import { CodCorrecciones } from "./CodCorrecciones";
import { CodFicha } from "./CodFicha";
import { CodLlamadas } from "./CodLlamadas";
import { CodMovimientos } from "./CodMovimientos";
import { CodUpsell } from "./CodUpsell";

/** Gestión COD v3 (FEAT-42), igual a `GestionCOD.html`. Los estilos están en `src/styles/cod-v3.css`. */
export function CodV3View({ contexto, onOtrasColas }: {
  contexto: ContextoCod;
  /** Lo que no es COD (Entrega Lima, carritos, Pre-Ventas) sigue en la pantalla de siempre. */
  onOtrasColas?: () => void;
}) {
  const [tienda, setTienda] = useState("");
  const [lead, setLead] = useState<string | null>(null);
  const [pestana, setPestana] = useState<"bandeja" | "movimientos" | "cierre" | "upsell" | "correcciones" | "llamadas" | "configuracion">("bandeja");
  const [seccion, setSeccion] = useState<SeccionConfig>("estados");
  const [porCorregir, setPorCorregir] = useState(0);
  /** Cada pedido de «Verlos en la bandeja» suma uno. */
  const [criticos, setCriticos] = useState(0);
  usePresenciaCod();
  const llamadasActivas = useLlamadasOpsActiva();
  const llamadas = useLlamadasOps({ estado: "por_coordinar", ...(tienda ? { tienda } : {}) }, llamadasActivas, 60_000);
  const gestor = contexto.rol === "gestor";
  const configurar = (cual: SeccionConfig) => { setLead(null); setSeccion(cual); setPestana("configuracion"); };
  const pestanas = [
    { id: "bandeja", nombre: "Bandeja" }, { id: "movimientos", nombre: "Movimientos" }, { id: "cierre", nombre: "Cierre del día" }, { id: "upsell", nombre: "Upsell" },
    { id: "correcciones", nombre: "Correcciones", n: porCorregir },
    ...(llamadasActivas ? [{ id: "llamadas", nombre: "Llamadas de Operaciones", n: llamadas.data?.conteos.por_coordinar }] : []),
    ...(gestor ? [{ id: "configuracion", nombre: "Configuración" }] : []),
  ] as { id: typeof pestana; nombre: string; n?: number }[];
  return (
    <div className="cod-v3 pagina">
      <header className="head">
        <div>
          <h1>Gestión COD</h1>
          <p>Pedidos contraentrega de Shopify e integraciones. Son leads hasta que una asesora los confirma; al confirmar pasan a Comercial › Ventas y cuentan para ella.</p>
        </div>
        <div className="head-a">
          {onOtrasColas ? <button type="button" className="btn" onClick={onOtrasColas}>Lima, carritos y Pre-Ventas</button> : null}
          <select className="sel" aria-label="Tienda" value={tienda} onChange={(e) => setTienda(e.target.value)} title="Solo aparecen tiendas con Shopify u otra integración de pedidos conectada">
            <option value="">{`Tiendas con Shopify COD (${contexto.tiendas.length})`}</option>
            {contexto.tiendas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
          </select>
        </div>
      </header>
      {contexto.tiendas.length ? (
        <nav className="mtabs" aria-label="Gestión COD">
          {pestanas.map((p) => (
            <button type="button" key={p.id} className={`mtab ${p.id === pestana ? "on" : ""}`} aria-current={p.id === pestana ? "page" : undefined} onClick={() => setPestana(p.id)}>
              {p.nombre}{p.n ? <>{" "}<span className="tag t-bad">{p.n}</span></> : null}
            </button>
          ))}
        </nav>
      ) : null}
      <main className="view">
        {contexto.tiendas.length
          ? (
            <>
              {/* Sigue montada: no pierde los filtros y avisa con sonido desde cualquier pestaña. */}
              <div hidden={pestana !== "bandeja"}><CodBandeja visible={pestana === "bandeja"} contexto={contexto} tienda={tienda} onAbrirLead={setLead} onConfigurarReparto={() => configurar("reparto")} onCorrecciones={setPorCorregir} criticos={criticos} /></div>
              {pestana === "movimientos" ? <CodMovimientos contexto={contexto} tienda={tienda} onCriticos={() => { setCriticos((n) => n + 1); setPestana("bandeja"); }} /> : null}
              {pestana === "cierre" ? <CodCierre contexto={contexto} tienda={tienda} /> : null}
              {pestana === "upsell" ? <CodUpsell contexto={contexto} tienda={tienda} onAbrir={setLead} /> : null}
              {pestana === "correcciones" ? <CodCorrecciones key={tienda} contexto={contexto} tienda={tienda} onAbrir={setLead} /> : null}
              {pestana === "llamadas" ? (llamadasActivas
                ? <CodLlamadas key={tienda} contexto={contexto} tienda={tienda} />
                : <div className="card empty">Las llamadas de Operaciones están apagadas en Configuración.</div>) : null}
              {pestana === "configuracion" && gestor ? <CodConfiguracion contexto={contexto} seccion={seccion} onSeccion={setSeccion} /> : null}
            </>
          )
          : <div className="card empty">Ninguna tienda tiene una integración de pedidos activa. Conecta Shopify en Configuración › Integraciones.</div>}
      </main>
      {lead ? <CodFicha key={lead} contexto={contexto} id={lead} onCerrar={() => setLead(null)} onConfigurarPromos={gestor ? () => configurar("promos") : undefined} /> : null}
    </div>
  );
}
