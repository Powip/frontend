import { useEffect, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { soles } from "@/components/modals/guideCostForm";
import {
  calcularPagador, guardarPagador, PAGADOR_LABEL, pagadorPayload,
  type FletePaga, type PagadorEdicion, type PagadorFila, type PagadorGuardado,
} from "./pagador";
import { AvisoGuia, PagadorBar, PagadorSelector, Segmento, ventaLabel } from "./PagadorControls";

export interface PedidoPagador {
  id: string;
  orderNumber: string;
  customer?: { fullName?: string | null; district?: string | null } | null;
  totals?: { shippingTotal?: number; pendingAmount?: number; fletePaga?: FletePaga | null } | null;
}

/** FEAT-43 C1: la API de Shalom no recibe quién paga; el mismo texto lo devuelve ms-courier al registrar. */
export const CLIENTE_SOLO_MANUAL =
  "Shalom no recibe por aquí que el flete lo paga el cliente. Regístralo en Shalom Pro y usa «Ya lo registré en Shalom», o elige Negocio.";

const cents = (value: unknown) => Math.round((Number(value) || 0) * 100);
const listoPara = (fila: PagadorFila | undefined) => !fila || (!fila.error && (!fila.yaCobrado || fila.yaCobrado.elegido));

/**
 * FEAT-43 T2 (§5.8) — última revisión de quién paga el flete antes de registrar en Shalom. El cliente siempre recoge en la
 * agencia. `guiaNueva`: ese pedido se registra con otra guía, así que todavía se puede cambiar.
 */
export function usePagadorShalom({ activo, open, orders, guiaNueva }: {
  activo: boolean; open: boolean; orders: PedidoPagador[]; guiaNueva: (id: string) => boolean;
}) {
  const [ediciones, setEdiciones] = useState<Record<string, PagadorEdicion>>({});
  const [guardados, setGuardados] = useState<Record<string, PagadorGuardado>>({});
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [motivo, setMotivo] = useState("");
  const [errores, setErrores] = useState<string[]>([]);
  useEffect(() => {
    if (!open) return;
    setEdiciones({});
    setGuardados({});
    setMarcados(new Set());
    setMotivo("");
    setErrores([]);
  }, [open]);

  // Sin los totales no se sabe cuánto se cobró ni quién paga: ese pedido no se puede cambiar.
  const filas = new Map(
    (activo ? orders : []).filter((order) => order.totals).map((order) => {
      const guardado = guardados[order.id];
      return [order.id, calcularPagador({
        id: order.id,
        fletePaga: guardado?.fletePaga ?? order.totals?.fletePaga ?? null,
        envioCents: cents(guardado?.envioCobrado ?? order.totals?.shippingTotal),
        saldoCents: cents(guardado?.saldo ?? order.totals?.pendingAmount),
        enAgencia: true,
        tarifaCents: null,
      }, ediciones[order.id])] as const;
    }),
  );
  const editar = (id: string, cambio: PagadorEdicion) => {
    setErrores([]);
    setEdiciones((prev) => ({ ...prev, [id]: { ...prev[id], ...cambio } }));
  };
  const elegir = (id: string, paga: FletePaga) => editar(id, { paga, envio: undefined, yaCobrado: undefined });
  const conCliente = (ids: string[]) => ids.filter((id) => filas.get(id)?.paga === "cliente");
  /** Para registrar por la API; el registro a mano sí acepta «Cliente». */
  const bloqueado = (ids: string[]) =>
    conCliente(ids).length > 0 ||
    ids.some((id) => !listoPara(filas.get(id))) || (ids.some((id) => filas.get(id)?.cambia) && !motivo.trim());

  /** Guarda solo lo que cambió. false = algo no se pudo cambiar y no hay que registrar en Shalom. */
  const guardar = async (ids: string[], motivoPorDefecto = ""): Promise<boolean> => {
    if (ids.some((id) => !listoPara(filas.get(id)))) {
      setErrores(["Elige qué hacer con el envío ya cobrado antes de registrar."]);
      return false;
    }
    setErrores([]);
    const fallas: string[] = [];
    for (const nueva of [false, true]) {
      const pedidos = pagadorPayload(new Map([...filas].filter(([id]) => ids.includes(id) && guiaNueva(id) === nueva)));
      if (pedidos.length === 0) continue;
      try {
        const { cambiados, omitidos } = await guardarPagador(pedidos, {
          motivo: motivo.trim() || motivoPorDefecto, courier: "Shalom", ...(nueva && { guiaNueva: true }),
        });
        setGuardados((prev) => ({ ...prev, ...Object.fromEntries(cambiados.map((c) => [c.id, c])) }));
        setEdiciones((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !cambiados.some((c) => c.id === id))));
        fallas.push(...omitidos.map((o) => `${orders.find((p) => p.id === o.id)?.orderNumber ?? "Un pedido"}: ${o.motivo}`));
      } catch (error) {
        const message = (error as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
        fallas.push([message].flat().filter(Boolean).join(". ") || "No se pudo guardar quién paga el flete. Intenta otra vez.");
        break;
      }
    }
    setErrores(fallas);
    return fallas.length === 0;
  };

  /** `registrar`: los pedidos que se registran ahora; los demás se ven, pero no se pueden cambiar. */
  const panel = (registrar: ReadonlySet<string>, disabled: boolean) => {
    if (!activo || orders.length === 0) return null;
    const editables = orders.filter((o) => registrar.has(o.id) && filas.has(o.id));
    const elegidos = editables.filter((o) => marcados.has(o.id));
    const marcar = (ids: string[], on: boolean) =>
      setMarcados((prev) => {
        const next = new Set(prev);
        for (const id of ids) if (on) next.add(id); else next.delete(id);
        return next;
      });
    const aCargoDelCliente = editables.filter((o) => filas.get(o.id)?.paga === "cliente");
    const cambian = editables.filter((o) => filas.get(o.id)?.cambia);
    const avisar = editables.filter((o) => { const f = filas.get(o.id); return f?.cambiaPagador && f.pagaEnAgencia; }).length;
    return (
      <div className="border-t pt-4 dark:border-slate-700">
        <PagadorBar
          total={editables.length}
          marcados={elegidos.length}
          disabled={disabled}
          sinCliente={CLIENTE_SOLO_MANUAL}
          onAplicar={(paga) => {
            for (const order of elegidos.length ? elegidos : editables) elegir(order.id, paga);
            setMarcados(new Set());
          }}
        />
        <div className="max-h-72 divide-y overflow-y-auto rounded-lg border bg-background text-sm dark:border-slate-700">
          <label className="flex items-center gap-2 px-3 py-2 text-muted-foreground">
            <Checkbox
              aria-label="Marcar todos los pedidos para el flete"
              checked={editables.length > 0 && elegidos.length === editables.length}
              disabled={disabled || editables.length === 0}
              onCheckedChange={(on) => marcar(editables.map((o) => o.id), on === true)}
            />
            Marcar todos
          </label>
          {orders.map((order) => {
            const fila = filas.get(order.id);
            const editable = registrar.has(order.id) && !!fila;
            return (
              <div key={order.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
                <Checkbox
                  aria-label={`Marcar ${order.orderNumber} para el flete`}
                  checked={editable && marcados.has(order.id)}
                  disabled={disabled || !editable}
                  onCheckedChange={(on) => marcar([order.id], on === true)}
                />
                <div className="min-w-0 flex-1 basis-40">
                  <span className="font-medium">{order.orderNumber}</span>{" "}
                  <span className="text-xs text-muted-foreground">
                    {[order.customer?.fullName, order.customer?.district].filter(Boolean).join(" · ")}
                  </span>
                  {fila && (
                    <span className={`block text-xs ${fila.cambia ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground"}`}>
                      {fila.cambiaPagador ? "Cambiado. " : ""}
                      {ventaLabel({ fletePaga: order.totals?.fletePaga, chargedCents: cents(order.totals?.shippingTotal) })}
                    </span>
                  )}
                </div>
                {!editable ? (
                  <span className="text-xs text-muted-foreground">
                    {registrar.has(order.id) ? "Sin datos de la venta" : `No se registra ahora${fila ? ` · Paga: ${PAGADOR_LABEL[fila.paga]}` : ""}`}
                  </span>
                ) : (
                  <PagadorSelector orderNumber={order.orderNumber} value={fila.paga} disabled={disabled} sinCliente={CLIENTE_SOLO_MANUAL} onChange={(paga) => elegir(order.id, paga)} />
                )}
                {editable && fila.yaCobrado && (
                  <div className="basis-full text-xs">
                    <p className="mb-1">Ya se le cobraron {soles(fila.yaCobrado.cents)}. ¿Qué hacemos?</p>
                    <Segmento
                      label={`Envío ya cobrado de ${order.orderNumber}`}
                      value={fila.yaCobrado.elegido ? fila.yaCobrado.corresponde : null}
                      disabled={disabled}
                      options={[
                        { value: "restar" as const, label: "Restar del saldo", disabled: fila.yaCobrado.corresponde !== "restar" },
                        { value: "devolver" as const, label: "Devolver", disabled: fila.yaCobrado.corresponde !== "devolver" },
                      ]}
                      onChange={(yaCobrado) => editar(order.id, { yaCobrado })}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {aCargoDelCliente.length > 0 && (
          <div className="mt-3">
            <AvisoGuia>
              <p>
                {aCargoDelCliente.map((o) => o.orderNumber).join(", ")}{" "}
                {aCargoDelCliente.length === 1 ? "llega" : "llegan"} con el flete a cargo del cliente. Cámbialo a Negocio o
                regístralo en Shalom Pro y guárdalo con «Ya lo registré en Shalom».
              </p>
            </AvisoGuia>
          </div>
        )}
        {cambian.length > 0 && (
          <div className="mt-3 space-y-2">
            {avisar > 0 && (
              <AvisoGuia>
                <p>
                  <b>Avisa al cliente.</b> {avisar === 1 ? "1 pedido pasa" : `${avisar} pedidos pasan`} a pagar el flete en Shalom al recoger.
                </p>
              </AvisoGuia>
            )}
            <label className="block text-xs font-medium">
              Motivo del cambio
              <Input
                className="mt-1 h-9 bg-background text-sm"
                maxLength={200}
                value={motivo}
                disabled={disabled}
                aria-invalid={!motivo.trim()}
                placeholder="Ej.: lo acordamos con el cliente"
                onChange={(e) => setMotivo(e.target.value)}
              />
            </label>
          </div>
        )}
        {errores.length > 0 && (
          <div role="alert" className="mt-3 rounded-md border border-red-300 bg-red-50 p-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            {errores.map((error) => <p key={error}>{error}</p>)}
          </div>
        )}
        <p className="mt-2 text-xs text-muted-foreground">Después de registrar no se cambia: Shalom emite la guía con esa condición.</p>
      </div>
    );
  };

  return { filas, elegir, conCliente, bloqueado, guardar, panel };
}
