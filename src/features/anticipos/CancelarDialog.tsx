"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  type AnticipoDetalle,
  anticipoError,
  type CierreTipo,
  cancelarAnticipo,
  type MetodoAbono,
} from "@/services/anticiposService";
import {
  btnDanger,
  btnOutline,
  Campo,
  fieldCls,
  Nota,
  Segmentado,
  useNombreUsuario,
} from "./AnticiposUi";
import { calcCancelacion, METODO_LABEL, money, reglaTexto } from "./anticiposFormat";

const METODOS_DEV: MetodoAbono[] = ["YAPE", "PLIN", "TRANSFERENCIA", "EFECTIVO"];

/** Cancelar / devolver: aplica la regla de la tienda o, con permiso, otra opción (queda en el historial). */
export function CancelarDialog({
  anticipo,
  forzar,
  onClose,
  onCancelado,
}: {
  anticipo: AnticipoDetalle | null;
  forzar?: CierreTipo;
  onClose: () => void;
  onCancelado: (a: AnticipoDetalle) => void;
}) {
  const usuario = useNombreUsuario();
  const [tipo, setTipo] = useState<CierreTipo>("TOTAL");
  const [metodo, setMetodo] = useState<MetodoAbono>("YAPE");
  const [nOp, setNOp] = useState("");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const enviando = useRef(false);
  const id = anticipo?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: reinicia solo al abrir
  useEffect(() => {
    if (!anticipo) return;
    setTipo(forzar ?? anticipo.reglas.desiste);
    setMetodo("YAPE");
    setNOp("");
    setMotivo("");
    setError("");
  }, [id, forzar]);
  if (!anticipo) return null;
  const a = anticipo;
  const r = a.reglas;
  const d = calcCancelacion(tipo, a.avance.abonado, r.penalidad_pct);
  const distinta = tipo !== r.desiste && !forzar;
  const bloqueada = distinta && !a.puede.cancelar_otra_politica;

  async function confirmar() {
    if (enviando.current || bloqueada) return;
    enviando.current = true;
    setGuardando(true);
    setError("");
    try {
      const res = await cancelarAnticipo(a.id, {
        tipo,
        ...(d.devuelto > 0
          ? { metodo_devolucion: metodo, ...(nOp.trim() ? { n_operacion: nOp.trim() } : {}) }
          : {}),
        ...(motivo.trim() ? { motivo: motivo.trim() } : {}),
        usuario_nombre: usuario,
      });
      onCancelado(res);
    } catch (e) {
      setError(anticipoError(e));
    } finally {
      enviando.current = false;
      setGuardando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !guardando && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Cancelar {a.codigo}</DialogTitle>
          <DialogDescription>Qué pasa con lo que {a.cliente.nombre} ya abonó.</DialogDescription>
        </DialogHeader>
        <Segmentado<CierreTipo>
          value={tipo}
          onChange={setTipo}
          options={(
            [
              ["TOTAL", "Devolver todo"],
              ["PENALIDAD", `Devolver con penalidad ${r.penalidad_pct}%`],
              ["SALDO", "Saldo a favor"],
            ] as Array<[CierreTipo, string]>
          ).map(([v, t]) => ({ value: v, label: `${t}${r.desiste === v ? " · regla" : ""}` }))}
        />
        {distinta && (
          <Nota tone={bloqueada ? "danger" : "warn"}>
            Distinto a la regla de la tienda ({reglaTexto(r).desiste.toLowerCase()}).{" "}
            {bloqueada
              ? "Solo supervisor o administrador puede aplicar otra opción."
              : "Solo supervisor o administrador; queda en el historial."}
          </Nota>
        )}
        <div className="space-y-1.5 rounded-xl border p-4 text-sm">
          <div className="flex justify-between">
            <span>Total abonado</span>
            <b>{money(a.avance.abonado)}</b>
          </div>
          {d.retenido > 0 && (
            <div className="flex justify-between">
              <span>Penalidad retenida</span>
              <b className="text-red-600">−{money(d.retenido)}</b>
            </div>
          )}
          <div className="flex justify-between border-t pt-2 text-base font-bold">
            <span>{d.saldo_a_favor ? "Queda como saldo a favor" : "A devolver al cliente"}</span>
            <span data-testid="cancel-monto">{money(d.saldo_a_favor || d.devuelto)}</span>
          </div>
        </div>
        {a.avance.por_validar > 0 && (
          <Nota tone="warn">
            Hay {money(a.avance.por_validar)} por validar: no cuentan. Al cancelar se rechazan
            automáticamente.
          </Nota>
        )}
        {d.devuelto > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo label="Devolver por">
              <select
                className={fieldCls}
                value={metodo}
                onChange={(e) => setMetodo(e.target.value as MetodoAbono)}
                aria-label="Devolver por"
              >
                {METODOS_DEV.map((m) => (
                  <option key={m} value={m}>
                    {METODO_LABEL[m]}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo label="N° de operación de la devolución">
              <input
                className={fieldCls}
                placeholder="Para el registro"
                value={nOp}
                maxLength={40}
                onChange={(e) => setNOp(e.target.value)}
                aria-label="N° de operación de la devolución"
              />
            </Campo>
          </div>
        )}
        {r.comprobante === "ELECTRONICO" && d.devuelto > 0 && (
          <Nota tone="info">
            Se emite <b>nota de crédito</b> por {money(d.devuelto)} sobre los comprobantes de
            anticipo.
          </Nota>
        )}
        {a.tipo === "PRODUCTO" && a.stock_reservado && (
          <Nota tone="ok">Se libera el stock reservado.</Nota>
        )}
        <Campo label="Motivo">
          <input
            className={fieldCls}
            placeholder="Ej: el cliente ya no lo quiere"
            value={motivo}
            maxLength={500}
            onChange={(e) => setMotivo(e.target.value)}
            aria-label="Motivo"
          />
        </Campo>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {error && (
            <p className="mr-auto text-sm font-medium text-red-600" role="alert">
              {error}
            </p>
          )}
          <button type="button" className={btnOutline} onClick={onClose} disabled={guardando}>
            Volver
          </button>
          <button
            type="button"
            className={btnDanger}
            onClick={confirmar}
            disabled={guardando || bloqueada}
          >
            {guardando && <Loader2 className="h-4 w-4 animate-spin" />} Confirmar cancelación
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
