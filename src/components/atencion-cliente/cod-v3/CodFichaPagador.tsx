"use client";

import { useState } from "react";
import { EnvioOpciones } from "@/components/guides-v23/EnvioOpciones";
import { type EnvioModo, fletePagaDe, modoGuardado } from "@/components/guides-v23/envioVenta";
import type { CambioEnvio, FichaCod } from "@/services/codService";
import { CodCampo } from "./CodCampo";
import { soles } from "./codFormat";

const TEXTO: Record<EnvioModo, string> = { gratis: "envío gratis", cobrar: "cobrar envío", cliente: "cliente paga al recibir" };
const aMonto = (texto: string) => Number(texto.replace(",", "."));

/** FEAT-43 T2 (§10): «¿Quién paga el envío?» en el paso 4. Muestra cómo llegó el pedido y permite volver. */
export function CodFichaPagador({ ficha, disabled, onBorrador, onCambiar, onGuardar }: {
  ficha: FichaCod; disabled: boolean; onBorrador: (etiqueta: string, pendiente: boolean) => void;
  onCambiar: (cambio: CambioEnvio) => void; onGuardar: (etiqueta: string, cambio: CambioEnvio) => Promise<void>;
}) {
  const { envio, montos } = ficha;
  const enAgencia = envio.metodo === "agencia";
  const guardado = modoGuardado(envio.fletePaga, montos.envio);
  /** Elegido, pero todavía sin monto: recién se guarda al escribirlo. */
  const [sinMonto, setSinMonto] = useState<EnvioModo | null>(null);
  const modo = sinMonto ?? guardado;
  const llego = envio.llego;
  const modoLlego = llego ? modoGuardado(llego.paga, llego.monto) : null;
  const cambiado = !!llego && ((llego.paga ?? null) !== (envio.fletePaga ?? null) || llego.monto !== montos.envio);
  const conMonto = modo === "cobrar" || (modo === "cliente" && !enAgencia);

  const elegir = (nuevo: EnvioModo) => {
    if (nuevo === "gratis" || (nuevo === "cliente" && (enAgencia || !(montos.envio > 0)))) {
      setSinMonto(null);
      onCambiar({ fletePaga: fletePagaDe(nuevo), envioCobrado: 0 });
    } else if (montos.envio > 0) {
      setSinMonto(null);
      onCambiar({ fletePaga: fletePagaDe(nuevo), envioCobrado: montos.envio });
    } else setSinMonto(nuevo);
  };

  return (
    <div className="f span3">
      <p><b>¿Quién paga el envío?</b></p>
      <EnvioOpciones value={modo} columnas={3} disabled={disabled} onChange={elegir} />
      {conMonto ? (
        <CodCampo key={modo} etiqueta="Envío cobrado (S/)" opcional={modo === "cliente"} valor={montos.envio > 0 ? montos.envio.toFixed(2) : ""} disabled={disabled} inputMode="decimal" maxLength={8} autoComplete="off"
          onBorrador={onBorrador} error={(t) => ((modo === "cliente" && t === "") || (/^\d+([.,]\d{1,2})?$/.test(t) && (modo === "cliente" || aMonto(t) > 0)) ? null : "Escribe cuánto se cobra")}
          onGuardar={async (t) => { await onGuardar("Envío cobrado (S/)", { fletePaga: fletePagaDe(modo as EnvioModo), envioCobrado: aMonto(t) }); setSinMonto(null); }} />
      ) : null}
      <p className={modo ? "h" : "e"}>
        {cambiado ? "Cambiado en la ficha. " : null}
        {modoLlego ? `Así llegó el pedido: ${TEXTO[modoLlego]}${llego && llego.monto > 0 ? ` ${soles(llego.monto)}` : ""}.` : "El pedido llegó sin cobro de envío. Elige quién lo paga."}
        {cambiado && llego && !disabled ? (
          <> <button type="button" className="enlace" onClick={() => { setSinMonto(null); onCambiar({ fletePaga: llego.paga, envioCobrado: llego.monto }); }}>Volver a como llegó</button></>
        ) : null}
      </p>
      {guardado === "cliente" && modoLlego !== "cliente" ? (
        <div className="note w" role="status"><span><b>Avisa al cliente.</b> {modoLlego === "cobrar" ? "Compró con el envío ya incluido" : "Compró sin cobro de envío"} y ahora lo pagará {enAgencia ? "aparte, al recoger" : "al recibir"}.</span></div>
      ) : null}
    </div>
  );
}
