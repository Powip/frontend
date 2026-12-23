"use client";

import * as Dialogo from "@radix-ui/react-dialog";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { toast } from "./toastCod";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAhora } from "@/hooks/useCod";
import { useFichaCod } from "@/hooks/useFichaCod";
import { apiErrorMessage } from "@/lib/orderStock";
import {
  asignarLeadsCod, confirmarVentaCod, type ContextoCod, type FichaCod, getAsesorasCod, guardarClienteCod, guardarEnvioCod, reabrirLeadCod, type SeccionFicha,
  tomarLeadCod, type VentaConfirmada,
} from "@/services/codService";
import { CodFichaDatos } from "./CodFichaDatos";
import { CodFichaEnvio } from "./CodFichaEnvio";
import { CodFichaGestion, CodHistorial } from "./CodFichaGestion";
import { CodFichaPago, errorCaptura } from "./CodFichaPago";
import { CodFichaProductos } from "./CodFichaProductos";
import { estadoPedido, antiguedad, iniciales, nombreCanal, soles } from "./codFormat";
import { EstadoPill } from "./CodTabla";

/** La ficha del lead: el cajón del mockup. Los datos se guardan solos; cada botón deja la ficha como quedó en el servidor. */
export function CodFicha({ contexto, id, onCerrar, onConfigurarPromos }: { contexto: ContextoCod; id: string; onCerrar: () => void; onConfigurarPromos?: () => void }) {
  const { ficha, error, isFetching, refetch, ocupado, guardar, accion, ejecutar } = useFichaCod(id);
  const client = useQueryClient();
  const ahora = useAhora();
  const [captura, setCaptura] = useState<File | null>(null);
  const [sinAdelanto, setSinAdelanto] = useState(false);
  const borradores = useRef(new Set<string>());
  const acciones = { ocupado, accion, ejecutar };
  // Se reasignó con la ficha abierta: lo que se ve quedó viejo y el servidor ya no acepta cambios.
  const perdida = !!ficha && (error as { response?: { status?: number } } | null)?.response?.status === 403;
  const editable = !!ficha?.abierto && ficha.puede.gestionar && !perdida;

  const onBorrador = useCallback((etiqueta: string, pendiente: boolean) => { if (pendiente) borradores.current.add(etiqueta); else borradores.current.delete(etiqueta); }, []);
  const guardarCampo = useCallback(async (etiqueta: string, tarea: () => Promise<FichaCod>) => {
    try {
      await guardar(async () => { const nueva = await tarea(); borradores.current.delete(etiqueta); return nueva; });
    } catch (e) { toast.error(apiErrorMessage(e, `No se pudo guardar: ${etiqueta}.`)); throw e; }
  }, [guardar]);
  const refrescarTodo = () => client.invalidateQueries({ queryKey: ["cod"] });

  const cerrar = () => {
    // Al salir del campo se guarda: cerrar no pierde lo que se estaba escribiendo.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    onCerrar();
  };
  const confirmar = async (motivo?: string) => {
    if (!ficha) return;
    let venta: VentaConfirmada | undefined;
    const bien = await ejecutar(async () => {
      if (borradores.current.size) throw { response: { data: { message: `Revisa: ${[...borradores.current].join(", ")}` } } };
      venta = await confirmarVentaCod(id, { totalEsperado: ficha.montos.total, ...(motivo ? { sinAdelantoMotivo: motivo } : {}) });
    }, "No se pudo confirmar la venta. Intenta de nuevo.");
    if (!bien || !venta) return;
    toast.success(`✓ ${venta.numero} pasó a Comercial › Ventas · venta de ${venta.vendedor}${venta.upsell > 0 ? ` · upsell ${soles(venta.upsell)}` : ""}`);
    onCerrar();
    void refrescarTodo();
  };
  const pegar = (e: React.ClipboardEvent) => {
    const archivo = e.clipboardData.files[0];
    if (!archivo || !editable) return;
    e.preventDefault();
    const mal = errorCaptura(archivo);
    if (mal) toast.error(mal); else setCaptura(archivo);
  };

  const completa = (seccion: SeccionFicha) => (editable && ficha ? !ficha.checklist.faltan.some((f) => f.seccion === seccion) : undefined);
  const campos = { editable, onBorrador };

  return (
    <Dialogo.Root open onOpenChange={(abierto) => { if (!abierto) cerrar(); }}>
      <Dialogo.Portal>
        <Dialogo.Overlay className="cod-velo" />
        <Dialogo.Content className="cod-v3 drawer" aria-describedby={undefined} onPaste={pegar} onOpenAutoFocus={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => { if (document.activeElement?.matches('[role="combobox"][aria-expanded="true"]')) e.preventDefault(); }}
          onInteractOutside={(e) => { if ((e.target as Element | null)?.closest?.("[data-sonner-toaster]")) e.preventDefault(); }}>
          {ficha ? (
            <>
              <Encabezado ficha={ficha} contexto={contexto} ahora={ahora} ocupado={ocupado}
                onAsignar={(asesora) => void ejecutar(async () => { await asignarLeadsCod([id], asesora); await refrescarTodo(); }, "No se pudo asignar.")}
                onTomar={() => void ejecutar(async () => { await tomarLeadCod(id); await refrescarTodo(); }, "No se pudo tomar el lead.")} />
              <div className="db">
                <div className="col">
                  {perdida ? <div className="note w" role="alert">Este lead ya no está contigo. {apiErrorMessage(error, "Pasó a otra asesora.")}</div> : null}
                  <Cierre ficha={ficha} ocupado={ocupado} onReabrir={() => void accion(() => reabrirLeadCod(id), "No se pudo reabrir.")} />
                  <CodFichaDatos {...campos} ficha={ficha} lista={completa("datos")} onGuardar={(etiqueta, datos) => guardarCampo(etiqueta, () => guardarClienteCod(id, datos))} />
                  <CodFichaProductos ficha={ficha} editable={editable} lista={completa("productos")} acciones={acciones} onConfigurarPromos={onConfigurarPromos} />
                  <CodFichaPago ficha={ficha} editable={editable} lista={completa("pago")} acciones={acciones} captura={captura} onCaptura={setCaptura} />
                  <CodFichaEnvio {...campos} ficha={ficha} lista={completa("envio")} acciones={acciones} onGuardar={(etiqueta, envio) => guardarCampo(etiqueta, () => guardarEnvioCod(id, envio))} />
                </div>
                <div className="col">
                  {editable ? <CodFichaGestion ficha={ficha} contexto={contexto} ahora={ahora} acciones={acciones} onEstado={refrescarTodo} /> : null}
                  <CodHistorial ficha={ficha} />
                </div>
              </div>
              {editable ? <Pie ficha={ficha} vendedor={contexto.nombre ?? "ti"} yo={contexto.usuarioId} ocupado={ocupado} onConfirmar={() => void confirmar()} onSinAdelanto={() => setSinAdelanto(true)} /> : null}
              {sinAdelanto ? <SinAdelanto ficha={ficha} ocupado={ocupado} onCerrar={() => setSinAdelanto(false)} onConfirmar={(motivo) => { setSinAdelanto(false); void confirmar(motivo); }} /> : null}
            </>
          ) : (
            <div className="empty">
              <Dialogo.Title className="sr-only">Ficha del lead</Dialogo.Title>
              {error && !isFetching
                ? <><p>{apiErrorMessage(error, "No se pudo cargar el lead.")}</p><button type="button" className="btn" onClick={() => void refetch()}>Reintentar</button></>
                : <p className="cargando">Cargando el lead…</p>}{" "}
              <button type="button" className="btn" onClick={cerrar}>Cerrar</button>
            </div>
          )}
        </Dialogo.Content>
      </Dialogo.Portal>
    </Dialogo.Root>
  );
}

function Encabezado({ ficha: f, contexto, ahora, ocupado, onAsignar, onTomar }: {
  ficha: FichaCod; contexto: ContextoCod; ahora: Date; ocupado: boolean; onAsignar: (asesora: string) => void; onTomar: () => void;
}) {
  const asigna = f.abierto && f.puede.asignar;
  const { data: asesoras = [] } = useQuery({ queryKey: ["cod-asesoras", contexto.usuarioId], queryFn: ({ signal }) => getAsesorasCod(signal), enabled: asigna, staleTime: 5 * 60_000, retry: false });
  const equipo = f.asesora && !asesoras.some((a) => a.id === f.asesora?.id) ? [f.asesora, ...asesoras] : asesoras;
  return (
    <header className="dh">
      <div className="crece">
        <div className="fila">
          <Dialogo.Title asChild><h2>{f.numero} · {f.cliente.nombre}</h2></Dialogo.Title>
          {f.estado ? <EstadoPill estado={f.estado} /> : null}
          <span className="tag t-gray">{f.tiendaNombre}</span>
          <span className="mut xs">{[f.externo, nombreCanal(f.canal), `llegó hace ${antiguedad(f.llegoAt, ahora)}`].filter(Boolean).join(" · ")}</span>
        </div>
        <p className="xs">
          {f.confirmadoPor ? <>Vendedor: <b>{f.confirmadoPor}</b> (confirmó la venta)</> : <span className="mut">Vendedor: sin vendedor · la venta es de quien la confirme</span>}
          {f.reasignaciones ? <> · <span className="tag t-warn">Reasignado {f.reasignaciones}×</span></> : null}
        </p>
        {f.recurrente ? <p className="xs azul">↺ Este cliente ya compró: <b>{f.recurrente.numero}</b> · {estadoPedido(f.recurrente.estado)}. Revisa que no sea duplicado.</p> : null}
      </div>
      <div className="fila">
        <span className="mut xs">Asesora</span>
        {asigna ? (
          <select className="sel" aria-label="Asesora" value={f.asesora?.id ?? ""} disabled={ocupado} onChange={(e) => { if (e.target.value) onAsignar(e.target.value); }}>
            {f.asesora ? null : <option value="">Sin asignar</option>}
            {equipo.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
          </select>
        ) : f.asesora ? <><span className="av sm">{iniciales(f.asesora.nombre)}</span><span className="b xs">{f.asesora.nombre}</span></>
          : f.abierto && f.puede.tomar ? null : <span>—</span>}
        {f.abierto && f.puede.tomar && !f.asesora ? <button type="button" className="btn sm o" disabled={ocupado} onClick={onTomar}>Tomar este lead</button> : null}
        <Dialogo.Close asChild><button type="button" className="icon-btn" aria-label="Cerrar la ficha">✕</button></Dialogo.Close>
      </div>
    </header>
  );
}

function Cierre({ ficha: f, ocupado, onReabrir }: { ficha: FichaCod; ocupado: boolean; onReabrir: () => void }) {
  if (f.abierto) return f.puede.gestionar ? null : <div className="note w">{f.puede.tomar ? "Toma este lead para gestionarlo." : `Lo está gestionando ${f.asesora?.nombre ?? "otra asesora"}. Solo puedes verlo.`}</div>;
  if (f.tipo === "ganado") {
    return <div className="note g"><span>✓ Venta confirmada{f.confirmadoPor ? <> por <b>{f.confirmadoPor}</b></> : null}. Ya está en Comercial › Ventas; los cambios se hacen desde allá.</span></div>;
  }
  return (
    <div className="note w">
      <span className="crece">Lead cerrado{f.estado ? ` como «${f.estado.nombre}»` : ""}.</span>
      {f.puede.reabrir ? <button type="button" className="btn xs" disabled={ocupado} onClick={onReabrir}>Reabrir</button> : null}
    </div>
  );
}

function Pie({ ficha: f, vendedor, yo, ocupado, onConfirmar, onSinAdelanto }: {
  ficha: FichaCod; vendedor: string; yo: string; ocupado: boolean; onConfirmar: () => void; onSinAdelanto: () => void;
}) {
  const { faltan } = f.checklist;
  const soloAdelanto = faltan.length > 0 && faltan.every((x) => x.seccion === "pago" && x.etiqueta.startsWith("Adelanto"));
  return (
    <footer className="df">
      <div className="crece">
        {faltan.length
          ? <><p className="xs mut">Para confirmar falta:</p><div className="miss">{faltan.map((x) => <span key={x.etiqueta} className="tag t-warn">{x.etiqueta}</span>)}</div></>
          : <p className="xs bueno"><b>Todo listo.</b> La venta se acreditará a <b>{vendedor}</b>{f.asesora && f.asesora.id !== yo ? ` (el lead estaba asignado a ${f.asesora.nombre})` : ""}.</p>}
      </div>
      {soloAdelanto && f.puede.sinAdelanto ? <button type="button" className="btn" disabled={ocupado} onClick={onSinAdelanto}>Confirmar sin adelanto…</button> : null}
      <button type="button" className="btn ok grande" disabled={ocupado || faltan.length > 0} onClick={onConfirmar}>✓ Confirmar venta · {soles(f.montos.total)}</button>
    </footer>
  );
}

const MOTIVOS = ["Cliente recurrente con buen historial", "Entrega en Lima con pago al recibir", "Otro"];
function SinAdelanto({ ficha, ocupado, onCerrar, onConfirmar }: { ficha: FichaCod; ocupado: boolean; onCerrar: () => void; onConfirmar: (motivo: string) => void }) {
  const [motivo, setMotivo] = useState(MOTIVOS[0]);
  const [otro, setOtro] = useState("");
  const final = motivo === "Otro" ? otro.trim() : motivo;
  return (
    <Dialog open onOpenChange={(abierto) => { if (!abierto) onCerrar(); }}>
      <DialogContent className="cod-v3 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>¿Confirmar sin adelanto?</DialogTitle>
          <DialogDescription>{`La tienda pide un adelanto de ${soles(ficha.checklist.adelantoRequerido)}. Solo supervisión y administración pueden saltarlo, y queda en el historial.`}</DialogDescription>
        </DialogHeader>
        <div className="f"><label htmlFor="cod-motivo">Motivo</label>
          <select id="cod-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)}>{MOTIVOS.map((m) => <option key={m}>{m}</option>)}</select></div>
        {motivo === "Otro" ? <div className="f"><label htmlFor="cod-otro">¿Cuál?</label><input id="cod-otro" maxLength={200} value={otro} onChange={(e) => setOtro(e.target.value)} /></div> : null}
        <DialogFooter>
          <button type="button" className="btn" onClick={onCerrar}>Cancelar</button>
          <button type="button" className="btn ok" disabled={!final || ocupado} onClick={() => onConfirmar(final)}>Confirmar venta</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
