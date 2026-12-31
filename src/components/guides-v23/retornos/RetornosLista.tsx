"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addDays, limaToday } from "@/components/liquidaciones-courier/liquidationFormat";
import { WhatsAppMessageModal, type WhatsAppRecipient } from "@/components/liquidaciones-courier/WhatsAppMessageModal";
import { PowipPulseLoader } from "@/components/shared/PowipPulseLoader";
import { useAccionRetorno, useRetornos } from "@/hooks/useRetornos";
import { useOrderCreditStatus } from "@/features/sunat/sunat-document/hooks/use-order-credit-status";
import { fullNumber, type OrderCreditStatus } from "@/features/sunat/sunat-document/utils/order-credit-status";
import { cn } from "@/lib/utils";
import {
  avanzarRetorno, cancelarRetorno, enviarAOperaciones, type PermisosRetorno, type PestanaRetornos, type Retorno, separarReemplazo,
} from "@/services/retornosService";
import { Aviso, Chip, Pildora } from "../piezas";
import { plural } from "../pickupKeys";
import { DecidirRetornoDialog } from "./DecidirRetornoDialog";
import { PagoRetornoDialog } from "./PagoRetornoDialog";
import { PerdidoRetornoDialog } from "./PerdidoRetornoDialog";
import { RecibirRetornoDialog } from "./RecibirRetornoDialog";
import {
  acuerdoCerrado, dineroCerrado, dineroCliente, enlaceNota, fechaCorta, haceDias, mensajeCobrarle, mensajeEscribirle, PASOS, pasoActual, pideNota, queSeHara, requisitos, RESULTADOS,
} from "./textos";
import { campoSelect } from "./Ventana";

const TEXTOS: Record<PestanaRetornos, { intro: string; vacio: string; columnas: string[] }> = {
  ret: {
    intro: "Retornos que ya pediste. Marca cada paso hasta que el paquete llegue. Mientras viene, puedes acordar con el cliente qué se hace.",
    vacio: "No hay retornos en camino.", columnas: ["Pedido", "Solicitud", "Seguimiento", "Pagó el cliente", "Qué se hará", "Acción"],
  },
  res: {
    intro: "Ya están en tu almacén. Se envían otra vez con un nuevo tracking o se anulan.",
    vacio: "Nada por resolver. Aquí llegan los paquetes que marcas como recibidos.", columnas: ["Pedido", "Producto", "Pagó el cliente", "Qué se hará", "Para despachar", "Acción"],
  },
  cer: {
    intro: "Cómo terminó cada pedido. Los reenviados muestran dónde están ahora.",
    vacio: "Todavía no se cierra ninguno.", columnas: ["Pedido", "Resultado", "Dinero del cliente", "Dónde está ahora", "Fecha"],
  },
};
type Accion = { tipo: "recibir" | "decidir" | "perdido" | "pago" | "cancelar"; retorno: Retorno };
const enlace = "h-auto p-0 text-xs";

function Pedido({ r, onVer }: { r: Retorno; onVer: (orderId: string) => void }) {
  return (
    <>
      <p className="font-bold">{r.orderNumber}</p>
      <p className="text-xs text-muted-foreground">{[r.cliente, r.ciudad ?? r.agencia].filter(Boolean).join(" · ")}</p>
      <Button size="sm" variant="outline" className="mt-1 h-7" aria-label={`Ver ${r.orderNumber}`} onClick={() => onVer(r.orderId)}>Ver</Button>
    </>
  );
}
function Dinero({ r }: { r: Retorno }) {
  const { principal, nota } = dineroCliente(r);
  return (
    <>
      <b>{principal}</b>
      {nota && <p className="text-xs text-muted-foreground">{nota}</p>}
      {r.dinero.porValidar > 0 && <p className="text-xs text-[#8a3f05] dark:text-amber-300">S/ {r.dinero.porValidar.toFixed(2)} por validar</p>}
    </>
  );
}
function QueSeHara({ r }: { r: Retorno }) {
  const q = queSeHara(r);
  return <><Pildora tono={q.tono}>{q.texto}</Pildora>{q.nota && <p className="mt-1 text-xs text-muted-foreground">{q.nota}</p>}</>;
}

/** FEAT-48 — «Retornos pedidos», «De vuelta, por resolver» y «Cerrados». */
export function RetornosLista({ tab, courier, buscar, resaltado, onVer, onCambio }: {
  tab: PestanaRetornos; courier: string; buscar?: string; resaltado?: readonly string[]; onVer: (orderId: string) => void;
  /** Un pedido pasó a otra pestaña. */
  onCambio: (r: Retorno) => void;
}) {
  const [pagina, setPagina] = useState(1);
  const [escrito, setEscrito] = useState(buscar ?? "");
  const [q, setQ] = useState(buscar ?? "");
  const [desde, setDesde] = useState(() => (buscar ? "" : addDays(limaToday(), -29)));
  const [hasta, setHasta] = useState(() => limaToday());
  const [resultado, setResultado] = useState("");
  const [accion, setAccion] = useState<Accion | null>(null);
  const [mensaje, setMensaje] = useState<{ titulo: string; para: WhatsAppRecipient[] } | null>(null);
  const { ocupado, hacer } = useAccionRetorno();
  useEffect(() => {
    const espera = setTimeout(() => { setQ(escrito.trim()); setPagina(1); }, 350);
    return () => clearTimeout(espera);
  }, [escrito]);
  useEffect(() => setPagina(1), [courier]);
  const cerrados = tab === "cer";
  const { data, isError, isFetching, refetch } = useRetornos({
    tab, page: pagina, ...(q ? { q } : {}), ...(courier ? { courier } : {}),
    ...(cerrados ? { ...(desde ? { desde } : {}), ...(hasta ? { hasta } : {}), ...(resultado ? { resultado } : {}) } : {}),
  });
  const comprobantes = useOrderCreditStatus(cerrados && !!data?.items.some(pideNota));
  if (isError && !data)
    return (
      <div role="alert" className="flex flex-col items-center gap-3 py-10 text-sm text-muted-foreground">
        No se pudieron cargar los retornos.
        <Button variant="outline" size="sm" onClick={() => void refetch()}>Reintentar</Button>
      </div>
    );
  if (!data) return <PowipPulseLoader label="Cargando retornos..." />;

  const { permisos, config } = data;
  const textos = TEXTOS[tab];
  const paginas = Math.max(1, Math.ceil(data.total / data.porPagina));
  const abrir = (tipo: Accion["tipo"], retorno: Retorno) => setAccion({ tipo, retorno });
  const escribir = (r: Retorno, cobrar: boolean) =>
    setMensaje({ titulo: cobrar ? "Cobrar el nuevo envío" : "Escribirle al cliente", para: [{ key: r.orderId, label: `${r.orderNumber} · ${r.cliente ?? "Cliente"}`, phone: r.telefono, message: cobrar ? mensajeCobrarle(r) : mensajeEscribirle(r) }] });
  const props = { permisos, ocupado, abrir, escribir };

  return (
    <div>
      <p className="mb-3 text-sm text-muted-foreground">{textos.intro}</p>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-[1_1_220px] space-y-1">
          <Label htmlFor="retornos-buscar">Buscar</Label>
          <Input id="retornos-buscar" type="search" placeholder="Pedido, cliente, celular o guía" value={escrito} onChange={(e) => setEscrito(e.target.value)} />
        </div>
        {cerrados && (
          <>
            <div className="space-y-1"><Label htmlFor="retornos-desde">Desde</Label><Input id="retornos-desde" type="date" max={hasta || undefined} value={desde} onChange={(e) => { setDesde(e.target.value); setPagina(1); }} /></div>
            <div className="space-y-1"><Label htmlFor="retornos-hasta">Hasta</Label><Input id="retornos-hasta" type="date" min={desde || undefined} value={hasta} onChange={(e) => { setHasta(e.target.value); setPagina(1); }} /></div>
            <div className="space-y-1">
              <Label htmlFor="retornos-resultado">Resultado</Label>
              <select id="retornos-resultado" className={campoSelect} value={resultado} onChange={(e) => { setResultado(e.target.value); setPagina(1); }}>
                <option value="">Todos</option>
                {Object.entries(RESULTADOS).map(([k, v]) => <option key={k} value={k}>{v.texto}</option>)}
              </select>
            </div>
          </>
        )}
      </div>
      <div className="overflow-x-auto rounded-xl border" aria-busy={isFetching || ocupado}>
        <Table className="min-w-[960px]">
          <TableHeader><TableRow>{textos.columnas.map((c) => <TableHead key={c}>{c}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {data.items.map((r) => (
              <TableRow key={r.id} data-testid={`retorno-${r.orderNumber}`} className={cn("[&>td]:whitespace-normal [&>td]:align-top", resaltado?.includes(r.orderId) && "bg-primary/5")}>
                <TableCell><Pedido r={r} onVer={onVer} /></TableCell>
                {tab === "ret" ? <Pedidos r={r} {...props}
                    onAvanzar={(estado) => void hacer(() => avanzarRetorno(r.id, estado), estado === "en_camino" ? `${r.orderNumber}: en camino` : `${r.orderNumber}: llegó a tu agencia`)} />
                  : tab === "res" ? <PorResolver r={r} {...props}
                    onReemplazo={() => void hacer(() => separarReemplazo(r.id), (x) => x.aviso ? null : "Se separó otro producto del stock")}
                    onEnviar={() => void hacer(() => enviarAOperaciones(r.id), `${r.orderNumber} volvió a Operaciones, en Preparados`).then((x) => { if (x) onCambio(x); })} />
                  : <Cerrado r={r} onVer={onVer} credito={pideNota(r) ? comprobantes(r.orderId) : undefined} />}
              </TableRow>
            ))}
            {!data.items.length && (
              <TableRow><TableCell colSpan={textos.columnas.length} className="py-8 text-center text-muted-foreground">{q || courier ? "Ninguno en este filtro." : textos.vacio}</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {paginas > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3 text-sm">
          <Button variant="outline" size="sm" disabled={pagina <= 1 || isFetching} onClick={() => setPagina((p) => p - 1)}>Anterior</Button>
          <span>Página {pagina} de {paginas} · {plural(data.total, "pedido", "pedidos")}</span>
          <Button variant="outline" size="sm" disabled={pagina >= paginas || isFetching} onClick={() => setPagina((p) => p + 1)}>Siguiente</Button>
        </div>
      )}

      {accion?.tipo === "recibir" && <RecibirRetornoDialog retorno={accion.retorno} onClose={() => setAccion(null)} onListo={onCambio} />}
      {accion?.tipo === "decidir" && <DecidirRetornoDialog retorno={accion.retorno} permisos={permisos} config={config} onClose={() => setAccion(null)} onListo={onCambio} />}
      {accion?.tipo === "pago" && <PagoRetornoDialog retorno={accion.retorno} onClose={() => setAccion(null)} />}
      {accion?.tipo === "perdido" && <PerdidoRetornoDialog pedido={accion.retorno} retorno={accion.retorno} onClose={() => setAccion(null)} onListo={onCambio} />}
      <AlertDialog open={accion?.tipo === "cancelar"} onOpenChange={(abierto) => !abierto && setAccion(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cancelar el retorno de {accion?.retorno.orderNumber}?</AlertDialogTitle>
            <AlertDialogDescription>El pedido vuelve a En agencia, como estaba. Cancela también la solicitud con el courier.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              if (accion) void hacer(() => cancelarRetorno(accion.retorno.id), `${accion.retorno.orderNumber} volvió a En agencia. Cancela también la solicitud con el courier`).then((x) => { if (x) onCambio(x); });
            }}>Cancelar retorno</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <WhatsAppMessageModal open={!!mensaje} title={mensaje?.titulo ?? ""} recipients={mensaje?.para ?? []} onClose={() => setMensaje(null)} />
    </div>
  );
}

interface FilaProps {
  r: Retorno; permisos: PermisosRetorno; ocupado: boolean; abrir: (tipo: Accion["tipo"], r: Retorno) => void; escribir: (r: Retorno, cobrar: boolean) => void;
}

function Pedidos({ r, permisos, ocupado, abrir, escribir, onAvanzar }: FilaProps & { onAvanzar: (estado: "en_camino" | "en_agencia_origen") => void }) {
  const dias = haceDias(r);
  const paso = pasoActual(r);
  const deSolicitud = r.origen === "solicitud_destino";
  return (
    <>
      <TableCell>
        <p>{[r.courier, r.solicitud.numero && `Nº ${r.solicitud.numero}`].filter(Boolean).join(" · ")}</p>
        <p className="mb-1 text-xs text-muted-foreground">{[fechaCorta(r.solicitud.fecha), r.solicitud.por].filter(Boolean).join(" · ")}</p>
        <Pildora tono={dias.tono}>{dias.texto}</Pildora>
      </TableCell>
      <TableCell>
        <ol className="space-y-0.5 text-xs">
          {PASOS.map((p, i) => (
            <li key={p.estado} aria-current={i === paso ? "step" : undefined} className={i <= paso ? "font-semibold" : "text-muted-foreground"}>{i <= paso ? "✓" : "○"} {p.titulo}</li>
          ))}
        </ol>
        {permisos.operar && r.estado === "solicitado" && <Button size="sm" variant="link" className={enlace} disabled={ocupado} onClick={() => onAvanzar("en_camino")}>Marcar: en camino</Button>}
        {permisos.operar && r.estado === "en_camino" && <Button size="sm" variant="link" className={enlace} disabled={ocupado} onClick={() => onAvanzar("en_agencia_origen")}>Marcar: llegó a tu agencia</Button>}
      </TableCell>
      <TableCell><Dinero r={r} /></TableCell>
      <TableCell><QueSeHara r={r} />{r.aviso && <p className="mt-1 text-xs text-[#8a3f05] dark:text-amber-300">{r.aviso}</p>}</TableCell>
      <TableCell className="min-w-[230px]">
        <div className="flex flex-wrap items-center gap-1.5">
          {permisos.operar && <Button size="sm" disabled={ocupado} onClick={() => abrir("recibir", r)}>Ya lo recibí</Button>}
          {permisos.acordar && !deSolicitud && r.decision !== "anulado" && !acuerdoCerrado(r) && (
            <Button size="sm" variant="outline" disabled={ocupado} onClick={() => abrir("decidir", r)}>{r.nuevo ? "Cambiar" : "Decidir"}</Button>
          )}
          {permisos.acordar && !deSolicitud && !r.decision && <Button size="sm" variant="outline" onClick={() => escribir(r, false)}>Escribirle</Button>}
          {r.nuevo?.monto && ["falta", "rej"].includes(r.nuevo.pago) ? <Button size="sm" variant="outline" disabled={ocupado} onClick={() => abrir("pago", r)}>Registrar pago</Button> : null}
          {permisos.anular && r.nuevo?.pago === "ok" && <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => abrir("decidir", r)}>Anular</Button>}
        </div>
        <div className="mt-1 flex flex-wrap gap-3">
          {permisos.operar && r.puedeCancelar && <Button size="sm" variant="link" className={enlace} disabled={ocupado} onClick={() => abrir("cancelar", r)}>Cancelar retorno</Button>}
          {r.demorado && !deSolicitud && (
            <Button size="sm" variant="link" className={cn(enlace, "text-destructive")} disabled={ocupado} onClick={() => abrir("perdido", r)}>No llegó, a Merma</Button>
          )}
        </div>
      </TableCell>
    </>
  );
}

function PorResolver({ r, permisos, ocupado, abrir, escribir, onReemplazo, onEnviar }: FilaProps & { onReemplazo: () => void; onEnviar: () => void }) {
  const danados = r.lineas.filter((l) => l.recepcion === "danado");
  const buenos = r.lineas.some((l) => l.recepcion === "bueno");
  const debePago = !!r.nuevo && ["falta", "rej"].includes(r.nuevo.pago);
  const sinProducto = r.nuevo && !r.listo.producto && r.stock !== "procesando";
  return (
    <>
      <TableCell>
        <p className="text-sm">{r.productos.map((p) => `${p.nombre}${p.cantidad > 1 ? ` × ${p.cantidad}` : ""}`).join(", ")}</p>
        {danados.length > 0 && <p className="text-xs text-[#b42a22] dark:text-red-300">{buenos ? `${danados.map((l) => `${l.cantidad} × ${l.nombre ?? "producto"}`).join(", ")}: dañado, a Merma` : "Dañado, a Merma"}</p>}
        {!danados.length && <p className="text-xs text-[#17663a] dark:text-emerald-300">En buen estado</p>}
        <p className="text-xs text-muted-foreground">recibido {fechaCorta(r.recibidoEn)}</p>
      </TableCell>
      <TableCell><Dinero r={r} /></TableCell>
      <TableCell><QueSeHara r={r} /></TableCell>
      <TableCell>
        {r.nuevo ? (
          <ul className="space-y-0.5 text-xs">
            {requisitos(r).map((x) => <li key={x.texto} className={x.ok ? "text-[#17663a] dark:text-emerald-300" : x.rojo ? "text-[#b42a22] dark:text-red-300" : "text-muted-foreground"}>{x.ok ? "✓" : "○"} {x.texto}</li>)}
          </ul>
        ) : <span className="text-xs text-muted-foreground">Primero decide qué se hace.</span>}
        {r.aviso && <p className="mt-1 text-xs text-[#8a3f05] dark:text-amber-300">{r.aviso}</p>}
      </TableCell>
      <TableCell className="min-w-[230px]">
        <div className="flex flex-wrap items-center gap-1.5">
          {!r.nuevo ? (
            <>
              {permisos.acordar && <Button size="sm" disabled={ocupado || r.stock === "procesando"} onClick={() => abrir("decidir", r)}>Decidir</Button>}
              {permisos.acordar && <Button size="sm" variant="outline" onClick={() => escribir(r, false)}>Escribirle</Button>}
            </>
          ) : (
            <>
              {debePago && <Button size="sm" disabled={ocupado} onClick={() => abrir("pago", r)}>Registrar pago</Button>}
              {!debePago && permisos.operar && <Button size="sm" disabled={ocupado || !r.puedeEnviar} onClick={onEnviar}>Enviar a Operaciones</Button>}
              {sinProducto && permisos.operar && <Button size="sm" variant="outline" disabled={ocupado} onClick={onReemplazo}>Ya tengo otro igual</Button>}
              {r.nuevo.pago === "val" && <Button asChild size="sm" variant="outline"><Link href="/finanzas/validar-pagos">Ir a Validar pagos</Link></Button>}
              {permisos.acordar && !acuerdoCerrado(r) && <Button size="sm" variant="outline" disabled={ocupado} onClick={() => abrir("decidir", r)}>Cambiar</Button>}
              {permisos.acordar && debePago && <Button size="sm" variant="outline" onClick={() => escribir(r, true)}>Cobrarle</Button>}
              {permisos.anular && r.nuevo.pago === "ok" && <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => abrir("decidir", r)}>Anular</Button>}
            </>
          )}
        </div>
      </TableCell>
    </>
  );
}

/** La nota de crédito del pedido anulado: ya está, falta, o no se pudo saber. */
function NotaDeCredito({ r, credito }: { r: Retorno; credito: OrderCreditStatus | null }) {
  if (credito?.nota) return <p className="mt-1 text-xs text-[#17663a] dark:text-emerald-300">✓ Nota de crédito {fullNumber(credito.nota)}</p>;
  if (credito ? !credito.comprobante : !r.dinero.reversas.some((x) => x.notaCredito)) return null;
  return (
    <div className="mt-1">
      <p className="text-xs text-[#8a3f05] dark:text-amber-300">{credito?.comprobante ? `Falta la nota de crédito de ${fullNumber(credito.comprobante)}` : "Revisa si falta su nota de crédito"}</p>
      <Button asChild size="sm" variant="link" className={enlace}><Link href={enlaceNota(r)}>Emitir nota de crédito</Link></Button>
    </div>
  );
}

function Cerrado({ r, onVer, credito }: { r: Retorno; onVer: (orderId: string) => void; credito?: OrderCreditStatus | null }) {
  const resultado = r.resultado ? RESULTADOS[r.resultado] : null;
  const enPreparados = r.resultado === "reenviado" && !r.guiaActual;
  return (
    <>
      <TableCell>{resultado && <Pildora tono={resultado.tono}>{resultado.texto}</Pildora>}{r.motivo && <p className="mt-1 text-xs text-muted-foreground">{r.motivo}</p>}</TableCell>
      <TableCell>{dineroCerrado(r)}{credito !== undefined && <NotaDeCredito r={r} credito={credito} />}</TableCell>
      <TableCell>
        {enPreparados ? "En Preparados, listo para una guía"
          : r.resultado === "reenviado" ? `${r.guiaActual} · nuevo tracking ${r.trackingActual ?? "por registrar"}`
          : r.resultado === "merma" ? "Merma" : r.resultado === "recogido" ? "El cliente lo tiene" : "El producto volvió al stock"}
        {r.resultado === "reenviado" && (
          <div>
            {enPreparados
              ? <Button asChild size="sm" variant="link" className={enlace}><Link href={`/operaciones/pedidos?tab=preparados&q=${encodeURIComponent(r.orderNumber)}`}>Ver en Preparados</Link></Button>
              : <Button size="sm" variant="link" className={enlace} onClick={() => onVer(r.orderId)}>Ver pedido</Button>}
          </div>
        )}
      </TableCell>
      <TableCell>{fechaCorta(r.cerradoEn)}{r.cerradoPor && <p className="text-xs text-muted-foreground">{r.cerradoPor}</p>}</TableCell>
    </>
  );
}

/** Lo que ya no se puede perder de vista desde cualquier pestaña. */
export function AvisoSinResolver({ sinResolver, dias, onVer }: { sinResolver: number; dias: number; onVer: () => void }) {
  if (!sinResolver) return null;
  return (
    <Aviso icono="📦" testId="sin-resolver" titulo={`${sinResolver} ${sinResolver === 1 ? "paquete" : "paquetes"} de vuelta por resolver`} accion={<Button size="sm" variant="outline" onClick={onVer}>Ver</Button>}>
      Llevan {dias} días o más en tu almacén sin una decisión.
    </Aviso>
  );
}

export function FiltroCourier({ couriers, valor, onCambio }: { couriers: string[]; valor: string; onCambio: (c: string) => void }) {
  if (couriers.length < 2) return null;
  return (
    <div className="my-3 flex flex-wrap gap-2">
      <Chip activo={!valor} onClick={() => onCambio("")}>Todos</Chip>
      {couriers.map((c) => <Chip key={c} activo={valor === c} onClick={() => onCambio(c)}>{c}</Chip>)}
    </div>
  );
}
