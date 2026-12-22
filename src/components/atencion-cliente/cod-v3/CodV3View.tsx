"use client";

import { useState } from "react";
import { usePresenciaCod } from "@/hooks/useCod";
import type { ContextoCod } from "@/services/codService";
import { CodBandeja } from "./CodBandeja";
import { CodFicha } from "./CodFicha";

/** Gestión COD v3 (FEAT-42), igual a `GestionCOD.html`. Los estilos están en `src/styles/cod-v3.css`. */
export function CodV3View({ contexto, onOtrasColas }: {
  contexto: ContextoCod;
  /** Lo que no es COD (Entrega Lima, carritos, Pre-Ventas) sigue en la pantalla de siempre. */
  onOtrasColas?: () => void;
}) {
  const [tienda, setTienda] = useState("");
  const [lead, setLead] = useState<string | null>(null);
  usePresenciaCod();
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
      <main className="view">
        {contexto.tiendas.length
          ? <CodBandeja contexto={contexto} tienda={tienda} onAbrirLead={setLead} />
          : <div className="card empty">Ninguna tienda tiene una integración de pedidos activa. Conecta Shopify en Configuración › Integraciones.</div>}
      </main>
      {lead ? <CodFicha key={lead} contexto={contexto} id={lead} onCerrar={() => setLead(null)} /> : null}
    </div>
  );
}
