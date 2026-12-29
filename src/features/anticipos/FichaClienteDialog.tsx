"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  anticipoError,
  getFichaCliente,
  type SaldoFavor,
  usarSaldoFavor,
} from "@/services/anticiposService";
import {
  ANTICIPOS_KEYS,
  Barra,
  btnOutline,
  btnSm,
  btnSmPrimary,
  Caja,
  Cargando,
  Chip,
  fieldCls,
  Nota,
  useNombreUsuario,
} from "./AnticiposUi";
import {
  CHIP_ESTADO,
  fecha,
  money,
  round2,
  TIPO_CHIP,
  TIPO_LABEL,
  telefonoBonito,
} from "./anticiposFormat";

/** Ficha del cliente (vinculada por teléfono): sus anticipos y su saldo a favor, con opción de aplicarlo. */
export function FichaClienteDialog({
  open,
  telefonoInicial,
  onClose,
  onVer,
  onAbonar,
}: {
  open: boolean;
  telefonoInicial?: string | null;
  onClose: () => void;
  onVer: (anticipoId: string) => void;
  /** Si se pasa, cada anticipo activo muestra «Abonar» (atajo desde el POS). */
  onAbonar?: (anticipoId: string) => void;
}) {
  const qc = useQueryClient();
  const usuario = useNombreUsuario();
  const [tel, setTel] = useState("");
  const [buscado, setBuscado] = useState<string | null>(null);
  const [usando, setUsando] = useState<SaldoFavor | null>(null);
  const [destino, setDestino] = useState("");
  const [monto, setMonto] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const t = (telefonoInicial ?? "").replace(/\D/g, "");
    setTel(t);
    setBuscado(t.length >= 6 ? t : null);
    setUsando(null);
    setError("");
  }, [open, telefonoInicial]);

  const q = useQuery({
    queryKey: ANTICIPOS_KEYS.ficha(buscado),
    queryFn: () => getFichaCliente({ telefono: buscado as string }),
    enabled: open && !!buscado,
  });
  const activos = (q.data?.anticipos ?? []).filter(
    (a) => a.estado === "ACTIVO" && !a.avance.completa,
  );

  const abrirUso = (s: SaldoFavor) => {
    setUsando(s);
    const primero = activos[0];
    setDestino(primero?.id ?? "");
    setMonto(
      primero ? String(round2(Math.min(s.disponible, primero.avance.saldo))) : String(s.disponible),
    );
    setError("");
  };

  const aplicar = async () => {
    if (!usando || guardando) return;
    const m = round2(Number(monto));
    const ant = activos.find((a) => a.id === destino);
    if (!ant) return setError("Elige el anticipo donde se aplica.");
    if (!(m > 0)) return setError("Ingresa un monto mayor a 0.");
    if (m > usando.disponible)
      return setError(`El saldo disponible es ${money(usando.disponible)}.`);
    if (m > ant.avance.saldo)
      return setError(`A ese anticipo le faltan ${money(ant.avance.saldo)}.`);
    setGuardando(true);
    setError("");
    try {
      await usarSaldoFavor({
        saldo_id: usando.id,
        anticipo_id: ant.id,
        monto: m,
        usuario_nombre: usuario || undefined,
      });
      toast.success(`Saldo a favor aplicado a ${ant.codigo}`);
      setUsando(null);
      await qc.invalidateQueries({ queryKey: ANTICIPOS_KEYS.all });
    } catch (e) {
      setError(anticipoError(e));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Ficha del cliente</DialogTitle>
          <DialogDescription>
            Sus anticipos y su saldo a favor. Se vincula por teléfono.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const t = tel.replace(/\D/g, "");
            if (t.length >= 6) setBuscado(t);
          }}
        >
          <input
            className={fieldCls}
            inputMode="tel"
            placeholder="Teléfono del cliente"
            value={tel}
            onChange={(e) => setTel(e.target.value)}
            data-testid="ficha-tel"
          />
          <button type="submit" className={btnOutline}>
            <Search className="h-4 w-4" /> Buscar
          </button>
        </form>

        {!buscado ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Escribe el teléfono para ver su ficha.
          </p>
        ) : q.isLoading ? (
          <Cargando />
        ) : q.isError || !q.data ? (
          <Nota tone="danger">{anticipoError(q.error)}</Nota>
        ) : (
          <div className="space-y-3">
            <Caja
              titulo="Saldo a favor"
              extra={
                <b className="text-sm tabular-nums" data-testid="ficha-saldo">
                  {money(q.data.saldo_favor_total)}
                </b>
              }
            >
              {q.data.saldos_favor.length === 0 ? (
                <p className="text-sm text-muted-foreground">No tiene saldo a favor.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {q.data.saldos_favor.map((s) => (
                    <li key={s.id} className="py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span>
                          <b className="tabular-nums">{money(s.disponible)}</b> disponibles
                          <span className="block text-[11px] text-muted-foreground">
                            Origen {s.origen_codigo ?? s.origen} · {fecha(s.created_at, true)}
                            {s.usado > 0 ? ` · usado ${money(s.usado)}` : ""}
                          </span>
                        </span>
                        <button
                          type="button"
                          className={btnSm}
                          disabled={!activos.length}
                          onClick={() => abrirUso(s)}
                          title={activos.length ? "" : "No tiene anticipos activos"}
                        >
                          Aplicar a un anticipo
                        </button>
                      </div>
                      {usando?.id === s.id && (
                        <div className="mt-2 grid gap-2 rounded-lg border bg-muted/30 p-3 sm:grid-cols-[1fr_120px_auto]">
                          <select
                            className={fieldCls}
                            value={destino}
                            onChange={(e) => setDestino(e.target.value)}
                          >
                            {activos.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.codigo} · faltan {money(a.avance.saldo)}
                              </option>
                            ))}
                          </select>
                          <input
                            className={fieldCls}
                            inputMode="decimal"
                            value={monto}
                            onChange={(e) => setMonto(e.target.value)}
                            aria-label="Monto a aplicar"
                          />
                          <button
                            type="button"
                            className={btnSmPrimary}
                            disabled={guardando}
                            onClick={aplicar}
                          >
                            {guardando && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Aplicar
                          </button>
                          {error && (
                            <Nota tone="danger" className="sm:col-span-3">
                              {error}
                            </Nota>
                          )}
                          <p className="text-[11px] text-muted-foreground sm:col-span-3">
                            Se registra como abono aprobado (método saldo a favor). También se puede
                            usar al convertir o en nuevas ventas.
                          </p>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Caja>
            <Caja titulo={`Anticipos (${q.data.anticipos.length})`}>
              {q.data.anticipos.length === 0 ? (
                <p className="text-sm text-muted-foreground">No tiene anticipos.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {q.data.anticipos.map((a) => (
                    <li key={a.id} className="flex items-center gap-3 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            className="font-semibold text-primary hover:underline"
                            onClick={() => onVer(a.id)}
                          >
                            {a.codigo}
                          </button>
                          <Chip className={TIPO_CHIP[a.tipo]}>{TIPO_LABEL[a.tipo]}</Chip>
                          <Chip className={CHIP_ESTADO[a.estado_visible.codigo]}>
                            {a.estado_visible.chip}
                          </Chip>
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          {a.cliente.nombre} · {telefonoBonito(a.cliente.telefono)} ·{" "}
                          {a.producto_resumen}
                        </p>
                        <Barra
                          className="mt-1.5"
                          pct={a.avance.pct}
                          tone={a.avance.completa ? "emerald" : "primary"}
                        />
                      </div>
                      <span className="shrink-0 text-right text-xs tabular-nums">
                        <b className="block text-sm">{money(a.avance.abonado)}</b>de{" "}
                        {money(a.avance.meta)}
                      </span>
                      {onAbonar && a.estado === "ACTIVO" && !a.avance.completa && (
                        <button
                          type="button"
                          className={btnSmPrimary}
                          onClick={() => onAbonar(a.id)}
                          data-testid={`ficha-abonar-${a.codigo}`}
                        >
                          Abonar
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Caja>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
