"use client";

import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import type { AccionesFicha } from "@/hooks/useFichaCod";
import { type AgenciaCod, type CambioEnvio, type CourierCod, type FichaCod, getAgenciasCod, getCouriersCod, guardarEnvioCod } from "@/services/codService";
import { useGuiasV23 } from "@/hooks/useGuiasV23";
import { CodCampo, Seccion } from "./CodCampo";
import { CodElegir, plano } from "./CodElegir";
import { CodFichaPagador } from "./CodFichaPagador";
import { isChosicaName } from "@/features/shipping/district-names";
import { ubicacion } from "./CodUbicacion";
import { fechaLimaISO, valorFechaLima } from "./codFormat";

type Metodo = "agencia" | "domicilio";
const DIA = 24 * 60 * 60_000;
/** Los habituales de cada método, que salen primero: Shalom solo entrega en agencia; Olva, de las dos formas. */
const sirve = (courier: CourierCod, metodo: Metodo) => (metodo === "agencia" ? courier.tipo !== "otro" : courier.tipo !== "shalom");
export function courierPorDefecto(couriers: CourierCod[], metodo: Metodo): string | null {
  const orden = metodo === "agencia" ? ["shalom", "olva"] : ["otro", "olva"];
  return orden.flatMap((tipo) => couriers.filter((c) => c.tipo === tipo))[0]?.id ?? null;
}

/** Primero las de su distrito, después las de su provincia y al final las demás del departamento. */
export function agenciasCercanas(agencias: AgenciaCod[], lugar: { departamento: string; provincia: string; distrito: string }) {
  const igual = (a: string, b: string) => !!b && plano(a) === plano(b);
  const mismoDistrito = (a: string, b: string) => igual(a, b) || (isChosicaName(a) && isChosicaName(b));
  const cerca = (a: AgenciaCod) => (igual(a.provincia, lugar.provincia) ? (mismoDistrito(a.distrito, lugar.distrito) ? 0 : 1) : 2);
  const grupos = [`En ${lugar.distrito}`, `En la provincia de ${lugar.provincia}`, lugar.provincia ? `En otras provincias de ${lugar.departamento}` : `En ${lugar.departamento}`];
  return agencias.map((a) => ({ a, n: cerca(a) })).sort((x, y) => x.n - y.n).map(({ a, n }) => ({ valor: a.id, texto: a.nombre, detalle: a.direccion || undefined, grupo: grupos[n] }));
}

export function CodFichaEnvio({ ficha, editable, lista, acciones, onBorrador, onGuardar }: {
  ficha: FichaCod; editable: boolean; lista?: boolean; acciones: AccionesFicha;
  onBorrador: (etiqueta: string, pendiente: boolean) => void; onGuardar: (etiqueta: string, envio: CambioEnvio) => Promise<void>;
}) {
  const id = useId();
  const guiasV23 = useGuiasV23(editable);
  const { envio, cliente } = ficha;
  const { data: couriers = [] } = useQuery({ queryKey: ["cod-couriers"], queryFn: ({ signal }) => getCouriersCod(signal), enabled: editable, staleTime: 5 * 60_000, retry: false });
  const enAgencia = envio.metodo === "agencia";
  /** Sin courier ni agencia se propone el de siempre; se guarda junto con la agencia. */
  const sugerido = editable && enAgencia && !envio.courierId && !envio.courier && !envio.agencia ? courierPorDefecto(couriers, "agencia") : null;
  const courierId = envio.courierId ?? sugerido;
  const courier = couriers.find((c) => c.id === courierId);
  const conSugerido = (cambio: CambioEnvio): CambioEnvio => (sugerido && (cambio.agencia || cambio.agenciaId) ? { courierId: sugerido, ...cambio } : cambio);
  const conCatalogo = enAgencia && (courier ? courier.tipo === "shalom" : /shalom/i.test(envio.courier ?? ""));
  const donde = ubicacion(cliente);
  const lugar = { departamento: donde.departamento, provincia: donde.provincia };
  const agencias = useQuery({
    queryKey: ["cod-agencias", lugar], queryFn: ({ signal }) => getAgenciasCod(lugar, signal), enabled: editable && conCatalogo && !!donde.provincias,
    staleTime: 5 * 60_000, retry: false,
  });
  const cambiar = (cambio: CambioEnvio) => void acciones.accion(() => guardarEnvioCod(ficha.id, cambio), "No se pudo cambiar el envío.");
  const disabled = !editable || acciones.ocupado;
  const nombreCourier = envio.courier ?? courier?.nombre ?? "el courier";
  const metodo = envio.metodo as Metodo;
  const opciones = [...couriers.filter((c) => sirve(c, metodo)), ...couriers.filter((c) => !sirve(c, metodo))].map((c) => ({
    valor: c.id, texto: c.nombre, grupo: sirve(c, metodo) ? "Habituales para este envío" : "Otros couriers",
    detalle: c.tipo === "shalom" && metodo === "domicilio" ? "Solo entrega en agencia: cambia el método" : undefined,
  }));
  /** Shalom no va a domicilio: elegirlo pasa el envío a agencia. */
  const elegirCourier = (nuevo: string) => cambiar({ ...(metodo === "domicilio" && couriers.find((c) => c.id === nuevo)?.tipo === "shalom" ? { metodo: "agencia" as const } : {}), courierId: nuevo });
  const campo = (etiqueta: string, clave: "agencia" | "registro", valor: string | null) => ({
    etiqueta, valor: valor ?? "", disabled: !editable, autoComplete: "off", onBorrador, onGuardar: (texto: string) => onGuardar(etiqueta, conSugerido({ [clave]: texto || null })),
  });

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
        <CodElegir etiqueta="Courier" opciones={opciones} valor={courierId} texto={courier?.nombre ?? envio.courier ?? ""} disabled={disabled} onElegir={elegirCourier}
          placeholder={enAgencia ? "Elige o busca…" : "Lo elige Operaciones"}
          error={!editable || courierId ? null : envio.courier ? "Elige su ficha de la lista" : enAgencia ? "Falta el courier" : null} />
      )}
      {enAgencia && conCatalogo ? (
        <CodElegir etiqueta="Agencia de destino" ancha opciones={agenciasCercanas(agencias.data ?? [], donde)} valor={envio.agenciaId} texto={envio.agencia ?? ""} disabled={disabled}
          onElegir={(agenciaId) => cambiar(conSugerido({ agenciaId }))} placeholder="Busca por nombre o dirección…"
          error={!editable || envio.agencia ? null : "Falta la agencia"}
          vacio={!donde.provincias ? "Primero elige el departamento en «Cliente y entrega»." : agencias.isPending ? "Cargando agencias…" : agencias.isError ? "No se pudieron cargar las agencias."
            : agencias.data.length ? "Ninguna agencia coincide." : `No hay agencias en ${donde.departamento}.`}
          ayuda={agencias.isError ? <>No se pudieron cargar las agencias. <button type="button" className="enlace" onClick={() => void agencias.refetch()}>Reintentar</button></> : null} />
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
      {guiasV23 && envio.metodo !== "tienda" ? (
        <CodFichaPagador ficha={ficha} disabled={disabled} onBorrador={onBorrador} onCambiar={cambiar} onGuardar={onGuardar} />
      ) : null}
      {enAgencia ? (
        <CodCampo {...campo(`Registro en ${nombreCourier}`, "registro", envio.registro)} opcional={!ficha.checklist.faltan.some((f) => f.etiqueta.startsWith("Registro"))} ancho="span3" maxLength={60} placeholder="Pega el N° de orden"
          ayuda={`Si ya lo registraste en la web de ${nombreCourier}, pega el número. Si no, Operaciones lo registra con estos datos.`} />
      ) : null}
    </Seccion>
  );
}
