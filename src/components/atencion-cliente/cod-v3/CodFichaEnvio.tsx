"use client";

import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import type { AccionesFicha } from "@/hooks/useFichaCod";
import { type CambioEnvio, type CourierCod, type FichaCod, getAgenciasCod, getCouriersCod, guardarEnvioCod } from "@/services/codService";
import { CodCampo, Seccion } from "./CodCampo";
import { fechaLimaISO, valorFechaLima } from "./codFormat";

type Metodo = "agencia" | "domicilio";
const DIA = 24 * 60 * 60_000;
/** Shalom solo entrega en agencia; Olva, de las dos formas; los demás, a domicilio. */
const sirve = (courier: CourierCod, metodo: Metodo) => (metodo === "agencia" ? courier.tipo !== "otro" : courier.tipo !== "shalom");
export function courierPorDefecto(couriers: CourierCod[], metodo: Metodo): string | null {
  const orden = metodo === "agencia" ? ["shalom", "olva"] : ["otro", "olva"];
  return orden.flatMap((tipo) => couriers.filter((c) => c.tipo === tipo))[0]?.id ?? null;
}

export function CodFichaEnvio({ ficha, editable, lista, acciones, onBorrador, onGuardar }: {
  ficha: FichaCod; editable: boolean; lista?: boolean; acciones: AccionesFicha;
  onBorrador: (etiqueta: string, pendiente: boolean) => void; onGuardar: (etiqueta: string, envio: CambioEnvio) => Promise<void>;
}) {
  const id = useId();
  const { envio, cliente } = ficha;
  const { data: couriers = [] } = useQuery({ queryKey: ["cod-couriers"], queryFn: ({ signal }) => getCouriersCod(signal), enabled: editable, staleTime: 5 * 60_000, retry: false });
  const enAgencia = envio.metodo === "agencia";
  /** Sin courier ni agencia se propone el de siempre; se guarda junto con la agencia. */
  const sugerido = editable && enAgencia && !envio.courierId && !envio.courier && !envio.agencia ? courierPorDefecto(couriers, "agencia") : null;
  const courierId = envio.courierId ?? sugerido;
  const courier = couriers.find((c) => c.id === courierId);
  const conSugerido = (cambio: CambioEnvio): CambioEnvio => (sugerido && (cambio.agencia || cambio.agenciaId) ? { courierId: sugerido, ...cambio } : cambio);
  const conCatalogo = enAgencia && courier?.tipo === "shalom";
  const lugar = { departamento: cliente.departamento ?? undefined, provincia: cliente.provincia ?? undefined };
  const agencias = useQuery({
    queryKey: ["cod-agencias", lugar], queryFn: ({ signal }) => getAgenciasCod(lugar, signal), enabled: editable && conCatalogo && !!lugar.departamento,
    staleTime: 5 * 60_000, retry: false,
  });
  const cambiar = (cambio: CambioEnvio) => void acciones.accion(() => guardarEnvioCod(ficha.id, cambio), "No se pudo cambiar el envío.");
  const disabled = !editable || acciones.ocupado;
  const nombreCourier = envio.courier ?? courier?.nombre ?? "el courier";
  const opciones = envio.metodo === "tienda" ? [] : couriers.filter((c) => sirve(c, envio.metodo as Metodo) || c.id === envio.courierId);
  const campo = (etiqueta: string, clave: "agencia" | "registro", valor: string | null) => ({
    etiqueta, valor: valor ?? "", disabled: !editable, autoComplete: "off", onBorrador, onGuardar: (texto: string) => onGuardar(etiqueta, conSugerido({ [clave]: texto || null })),
  });
  const actualFuera = !!envio.agencia && !agencias.data?.some((a) => a.id === envio.agenciaId);

  return (
    <Seccion titulo="4 · Envío y courier" lista={lista} grilla ayuda="Deja el envío listo para Operaciones">
      <div className="f">
        <label htmlFor={`${id}m`}>Método de envío</label>
        <select id={`${id}m`} value={envio.metodo} disabled={disabled}
          onChange={(e) => { const metodo = e.target.value as Metodo; cambiar({ metodo, courierId: courierPorDefecto(couriers, metodo) }); }}>
          <option value="agencia">Recojo en agencia</option>
          <option value="domicilio">A domicilio</option>
          {envio.metodo === "tienda" ? <option value="tienda">Recojo en tienda</option> : null}
        </select>
      </div>
      {envio.metodo === "tienda" ? null : (
        <div className="f">
          <label htmlFor={`${id}c`}>Courier</label>
          <select id={`${id}c`} value={courierId ?? ""} disabled={disabled} className={editable && enAgencia && !courierId ? "err" : undefined}
            onChange={(e) => cambiar({ courierId: e.target.value || null })}>
            {courierId ? null : <option value="">{envio.courier ? `${envio.courier} (elige la ficha)` : enAgencia ? "Elegir…" : "Lo elige Operaciones"}</option>}
            {envio.courierId && !opciones.some((c) => c.id === envio.courierId) ? <option value={envio.courierId}>{envio.courier ?? "Courier actual"}</option> : null}
            {opciones.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </div>
      )}
      {enAgencia && conCatalogo ? (
        <div className="f">
          <label htmlFor={`${id}a`}>Agencia de destino</label>
          <select id={`${id}a`} value={envio.agenciaId ?? (envio.agencia ? "__actual" : "")} disabled={disabled} className={editable && !envio.agencia ? "err" : undefined}
            onChange={(e) => cambiar(conSugerido({ agenciaId: e.target.value || null }))}>
            {envio.agencia ? null : <option value="">{agencias.data ? `Elegir (${agencias.data.length} en ${cliente.departamento})…` : "Elegir…"}</option>}
            {actualFuera ? <option value={envio.agenciaId ?? "__actual"}>{envio.agencia}</option> : null}
            {agencias.data?.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
          </select>
          {!cliente.departamento ? <p className="h">Primero completa el departamento.</p>
            : agencias.isError ? <p className="e">No se pudieron cargar las agencias. <button type="button" className="enlace" onClick={() => void agencias.refetch()}>Reintentar</button></p>
            : envio.agencia ? null : <p className="h">Primero salen las de su provincia.</p>}
        </div>
      ) : enAgencia ? (
        <CodCampo {...campo("Agencia de destino", "agencia", envio.agencia)} maxLength={150} placeholder="Nombre de la agencia" error={(t) => (t ? null : "Falta la agencia")} />
      ) : (
        <div className="f">
          <label htmlFor={`${id}f`}>Fecha de entrega</label>
          <input id={`${id}f`} type="date" disabled={disabled} min={valorFechaLima(new Date()).slice(0, 10)}
            max={valorFechaLima(new Date(Date.now() + 365 * DIA)).slice(0, 10)}
            value={envio.fechaEntrega ? valorFechaLima(new Date(envio.fechaEntrega)).slice(0, 10) : ""}
            onChange={(e) => { const fecha = e.target.value; if (!fecha || e.target.validity.valid) cambiar({ fechaEntrega: fecha ? fechaLimaISO(`${fecha}T12:00`) : null }); }} />
        </div>
      )}
      {enAgencia ? (
        <CodCampo {...campo(`Registro en ${nombreCourier}`, "registro", envio.registro)} opcional={!ficha.checklist.faltan.some((f) => f.etiqueta.startsWith("Registro"))} ancho="span3" maxLength={60} placeholder="Pega el N° de orden"
          ayuda={`Si ya lo registraste en la web de ${nombreCourier}, pega el número. Si no, Operaciones lo registra con estos datos.`} />
      ) : null}
    </Seccion>
  );
}
