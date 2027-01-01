"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { soles } from "@/components/liquidaciones-courier/liquidationFormat";
import { isCompleteQuotationLocation, quotationLocation } from "@/components/quotations/quotationLocations";
import { useCompanyCouriers } from "@/hooks/useCompanyCouriers";
import { useAccionRetorno } from "@/hooks/useRetornos";
import { acordarNuevoEnvio, anularRetorno, type ConfigRetornos, cotizarNuevoEnvio, type MomentoPago, type PermisosRetorno, type Retorno } from "@/services/retornosService";
import { type AgenciaElegida, AgenciaShalomCorrecta, SIN_AGENCIA } from "../AgenciaShalomCorrecta";
import { AgenciaOlvaField } from "../AgenciaOlvaField";
import { Aviso, Opcion } from "../piezas";
import { courierDeAgencias } from "../solicitudes";
import { ZonaSelects } from "../ZonaSelects";
import { type DatosDinero, DineroRetorno, useDineroRetorno } from "./DineroRetorno";
import { acuerdoCerrado, cuentaEnvio, saldoSinEnvio } from "./textos";
import { campoSelect, leerMonto, Ventana } from "./Ventana";

interface Props { retorno: Retorno; permisos: PermisosRetorno; config: ConfigRetornos; onClose: () => void; onListo?: (r: Retorno) => void }

/** §7 y §8 — se envía otra vez con otra guía, o se anula. */
export function DecidirRetornoDialog(props: Props) {
  const { retorno: r, permisos, onClose } = props;
  /** Con el pago en marcha ya no se cambia el envío: solo se puede anular. */
  const cerrado = acuerdoCerrado(r);
  const [que, setQue] = useState<"nuevo_envio" | "anulado" | null>(cerrado ? (permisos.anular ? "anulado" : null) : r.nuevo ? "nuevo_envio" : null);
  const [ocupado, setOcupado] = useState(false);
  const aMano = r.stock === "manual";
  const Paso = que === "nuevo_envio" ? NuevoEnvio : que === "anulado" ? Anular : null;
  return (
    <Ventana titulo="¿Qué se hace con el pedido?" pedido={[r.orderNumber, r.cliente, r.dinero.saldo > 0 ? `debe ${soles(r.dinero.saldo)}` : "pagado completo"].filter(Boolean).join(" · ")} ocupado={ocupado} onClose={onClose}>
      <div className="grid gap-2 sm:grid-cols-2">
        {!aMano && !cerrado && <Opcion activa={que === "nuevo_envio"} titulo="Nuevo envío" nota="El cliente sí lo quiere. Sale con un nuevo tracking." onClick={() => setQue("nuevo_envio")} />}
        <Opcion activa={que === "anulado"} titulo="Anular" nota={permisos.anular ? "El cliente ya no lo quiere o no responde." : "Solo el administrador puede anular."} onClick={() => { if (permisos.anular) setQue("anulado"); }} />
      </div>
      {aMano && <p className="text-xs text-muted-foreground">Los pedidos con IMEI, series o de Live solo se pueden anular. Para enviarlo otra vez, registra una venta nueva.</p>}
      {Paso ? <Paso {...props} onOcupado={setOcupado} /> : <div className="flex justify-end"><Button variant="outline" onClick={onClose}>Cancelar</Button></div>}
    </Ventana>
  );
}

function NuevoEnvio({ retorno: r, onClose, onListo, onOcupado }: Props & { onOcupado: (v: boolean) => void }) {
  const { couriers, loading } = useCompanyCouriers();
  const activos = couriers.filter((c) => c.isActive !== false);
  const [courierElegido, setCourier] = useState(r.nuevo?.courierId ?? r.courierId ?? "");
  const courier = activos.find((c) => c.id === courierElegido) ?? null;
  const red = courierDeAgencias(courier?.name);
  const [aAgencia, setAAgencia] = useState(r.nuevo ? !!r.nuevo.agencia : !!r.agencia);
  const agencia = red === "shalom" || aAgencia;
  const [zona, setZona] = useState(() => quotationLocation(r.nuevo?.destino ?? (r.destinoAnterior && { department: r.destinoAnterior.department ?? "", province: r.destinoAnterior.province ?? "", district: r.destinoAnterior.district ?? "" })));
  const [destino, setDestino] = useState<AgenciaElegida>(r.nuevo ? { nombre: r.nuevo.agencia ?? "", id: r.nuevo.agenciaId ?? "" } : { nombre: r.destinoAnterior?.agencia ?? "", id: r.destinoAnterior?.agenciaId ?? "" });
  const [direccion, setDireccion] = useState(r.nuevo?.destino?.address ?? "");
  const [referencia, setReferencia] = useState(r.nuevo?.destino?.reference ?? "");
  const [sinCatalogo, setSinCatalogo] = useState(false);
  const [escrito, setEscrito] = useState<string | null>(r.nuevo ? r.nuevo.monto.toFixed(2) : null);
  const [momento, setMomento] = useState<MomentoPago>(r.nuevo?.momento ?? "antes");
  const { ocupado, hacer } = useAccionRetorno();

  const zonaLista = isCompleteQuotationLocation(zona);
  const conCatalogo = red === "shalom" || (red === "olva" && !sinCatalogo);
  const destinoListo = agencia ? !!destino.nombre.trim() && (!conCatalogo || !!destino.id) : direccion.trim().length >= 5;
  const pregunta = {
    pedido_id: r.orderId, courier_id: courier?.id ?? "", department: zona.department, province: zona.province, district: zona.district,
    ...(agencia && destino.id ? { agencia_id: destino.id } : {}), ...(agencia && destino.nombre.trim() ? { agencia: destino.nombre.trim() } : {}),
  };
  const cotizable = !!courier && zonaLista && destinoListo;
  const cotizacion = useQuery({
    queryKey: ["retorno-cotizar", pregunta], queryFn: ({ signal }) => cotizarNuevoEnvio(pregunta, signal), enabled: cotizable, retry: false, staleTime: 5 * 60_000,
  });
  const costo = cotizable ? cotizacion.data ?? null : null;
  const gastado = r.costos.gastado;
  const texto = escrito ?? (costo !== null ? costo.toFixed(2) : "");
  const monto = leerMonto(texto);
  const falta = !courier ? "Elige el courier" : agencia && conCatalogo && !destino.id ? "Falta elegir la agencia" : !zonaLista ? "Completa la ciudad" : !destinoListo ? (agencia ? "Falta elegir la agencia" : "Escribe la dirección")
    : cotizacion.isFetching ? "Buscando cuánto cuesta..." : monto === null ? "Escribe cuánto paga el cliente" : null;
  const atajo = (n: number) => setEscrito((Math.round(n * 100) / 100).toFixed(2));
  const cambiarCourier = (id: string) => { setCourier(id); setDestino(SIN_AGENCIA); setSinCatalogo(false); if (!r.nuevo) setEscrito(null); };

  const guardar = async () => {
    if (falta || monto === null || !courier) return;
    onOcupado(true);
    const hecho = await hacer(() => acordarNuevoEnvio(r.id, {
      courier_id: courier.id,
      destino: { department: zona.department, province: zona.province, district: zona.district, ...(!agencia ? { address: direccion.trim(), ...(referencia.trim() ? { reference: referencia.trim() } : {}) } : {}) },
      ...(agencia ? { agencia_id: destino.id || null, agencia: destino.nombre.trim() } : {}),
      monto, momento, ...(costo !== null ? { costo } : {}),
    }), `${r.orderNumber}: nuevo envío acordado`);
    onOcupado(false);
    if (hecho) { onListo?.(hecho); onClose(); }
  };

  return (
    <>
      <div className="space-y-1">
        <Label htmlFor="dec-courier">Courier</Label>
        <select id="dec-courier" className={campoSelect} value={courier?.id ?? ""} disabled={loading} onChange={(e) => cambiarCourier(e.target.value)}>
          <option value="">{loading ? "Cargando..." : "Elegir"}</option>
          {activos.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      {courier && red !== "shalom" && (
        <div className="grid grid-cols-2 gap-2">
          <Opcion activa={agencia} titulo="A una agencia" nota="El cliente lo recoge ahí." onClick={() => { setAAgencia(true); setDestino(SIN_AGENCIA); }} />
          <Opcion activa={!agencia} titulo="A domicilio" nota="El courier lo lleva." onClick={() => { setAAgencia(false); setDestino(SIN_AGENCIA); }} />
        </div>
      )}
      {courier && red === "shalom" && (
        <AgenciaShalomCorrecta zona={zona} elegida={destino} onZona={setZona} onElegir={(a, z) => { setDestino(a); setZona(z); }} etiqueta="Agencia donde recoge" distrito="Distrito" />
      )}
      {courier && red !== "shalom" && (
        <>
          <ZonaSelects id="dec" zona={zona} distrito="Distrito" onCambio={(z) => { setZona(z); if (red === "olva") setDestino(SIN_AGENCIA); }} />
          {agencia && red === "olva" && !sinCatalogo && (
            <AgenciaOlvaField key={`${zona.department}|${zona.province}|${zona.district}`} zona={zona} elegida={destino.id} etiqueta="Agencia donde recoge"
              onElegir={(a) => setDestino({ nombre: a.nombre, id: a.codigo })} onSinCatalogo={() => setSinCatalogo(true)} />
          )}
          {agencia && !conCatalogo && (
            <div className="space-y-1"><Label htmlFor="dec-agencia">Agencia donde recoge</Label><Input id="dec-agencia" maxLength={150} value={destino.nombre} onChange={(e) => setDestino({ nombre: e.target.value, id: "" })} /></div>
          )}
          {!agencia && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1"><Label htmlFor="dec-direccion">Dirección</Label><Input id="dec-direccion" maxLength={200} value={direccion} onChange={(e) => setDireccion(e.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="dec-referencia">Referencia</Label><Input id="dec-referencia" maxLength={200} placeholder="Opcional" value={referencia} onChange={(e) => setReferencia(e.target.value)} /></div>
            </div>
          )}
        </>
      )}
      <div className="space-y-2">
        <Label htmlFor="dec-monto">¿Cuánto paga el cliente por el nuevo envío?</Label>
        <Input id="dec-monto" inputMode="decimal" className="max-w-40" placeholder="S/ 0.00" value={texto} onChange={(e) => setEscrito(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          {costo !== null && <Button size="sm" variant="outline" onClick={() => atajo(costo)}>Solo el envío {soles(costo)}</Button>}
          {costo !== null && gastado > 0 && <Button size="sm" variant="outline" onClick={() => atajo(costo + gastado)}>Más lo ya gastado {soles(costo + gastado)}</Button>}
          <Button size="sm" variant="outline" onClick={() => atajo(0)}>Nada</Button>
        </div>
        {costo !== null && monto !== null && <p className="text-sm text-muted-foreground">{cuentaEnvio(costo, monto, gastado)}</p>}
        {cotizable && !cotizacion.isFetching && costo === null && (
          <p className="text-xs text-[#8a3f05] dark:text-amber-300">{cotizacion.isError ? "No se pudo consultar la tarifa de este envío." : "Este courier no tiene tarifa para ese destino."} El costo se completará con la nueva guía.</p>
        )}
      </div>
      {(monto ?? 0) > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-semibold">¿Cuándo lo paga?</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Opcion activa={momento === "antes"} titulo="Antes de despachar" nota="No sale hasta que Finanzas valide el pago." onClick={() => setMomento("antes")} />
            <Opcion activa={momento === "con_saldo"} titulo="Junto con su saldo" nota={`Deberá ${soles(saldoSinEnvio(r) + (monto ?? 0))} antes de recibir la clave.`} onClick={() => setMomento("con_saldo")} />
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {falta && <span role="status" className="text-sm text-amber-700 dark:text-amber-300">{falta}</span>}
        <Button variant="outline" disabled={ocupado} onClick={onClose}>Cancelar</Button>
        <Button disabled={!!falta || ocupado} onClick={() => void guardar()}>{ocupado ? "Guardando..." : "Guardar"}</Button>
      </div>
    </>
  );
}

function Anular({ retorno: r, config, onClose, onListo, onOcupado }: Props & { onOcupado: (v: boolean) => void }) {
  const [motivo, setMotivo] = useState("");
  const datos: DatosDinero = { orderId: r.orderId, pagado: r.dinero.pagado, porValidar: r.dinero.porValidar, gastado: r.costos.gastado, config };
  const dinero = useDineroRetorno(datos);
  const { ocupado, hacer } = useAccionRetorno();
  const falta = dinero.falta ?? (motivo.trim().length < 3 ? "Escribe el motivo." : null);
  const enCamino = r.estado !== "recibido";
  const merma = r.lineas.some((l) => l.recepcion === "danado");
  const guardar = async () => {
    onOcupado(true);
    const hecho = await hacer(() => anularRetorno(r.id, { motivo: motivo.trim(), ...dinero.cuerpo() }), `${r.orderNumber} anulado${merma ? ". El producto pasó a Merma" : ""}`);
    onOcupado(false);
    if (hecho) { onListo?.(hecho); onClose(); }
  };
  return (
    <>
      {enCamino && <Aviso icono="🚚" titulo="El paquete todavía viene en camino.">El pedido se anula ahora y el retorno se sigue hasta que llegue.</Aviso>}
      <DineroRetorno datos={datos} estado={dinero} />
      <div className="space-y-1">
        <Label htmlFor="anu-motivo">Motivo *</Label>
        <Input id="anu-motivo" maxLength={500} placeholder="Ej.: no responde" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </div>
      {dinero.falta && <p role="alert" className="text-sm text-destructive">{dinero.falta}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={ocupado} onClick={onClose}>Cancelar</Button>
        <Button variant="destructive" disabled={!!falta || ocupado} onClick={() => void guardar()}>{ocupado ? "Guardando..." : "Anular pedido"}</Button>
      </div>
    </>
  );
}
