"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, ImagePlus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  esImagenRepetida,
  mensajeError,
  validarPagosService,
  type CuentaTienda,
  type PedidoBusqueda,
} from "@/services/validarPagosService";
import { ADELANTO_SUGERIDO, MENSAJE_ARCHIVO, nroOperacionValido, soles } from "@/lib/validarPagos";

const METODOS = ["YAPE", "PLIN", "BCP", "BANCO_NACION", "TRANSFERENCIA", "MERCADO_PAGO", "EFECTIVO"];
const TIPOS_OK = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];

export function archivoValido(f: { size: number; type: string }) {
  return f.size <= 10 * 1024 * 1024 && TIPOS_OK.includes(f.type);
}

/** Lo que falta cobrar de un pedido, sin contar lo que ya está por validar. */
export function disponible(o: PedidoBusqueda) {
  return Math.round((o.saldo - o.pendiente) * 100) / 100;
}

export function RegistrarPago({ abierto, onCerrar, isAdmin, usuario, rol, cuentas, onRegistrado }: {
  abierto: boolean; onCerrar: () => void; isAdmin: boolean; usuario: string; rol: string;
  cuentas: CuentaTienda[]; onRegistrado: () => void;
}) {
  const [paso, setPaso] = useState(1);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [vista, setVista] = useState<string | null>(null);
  const [repetida, setRepetida] = useState<string | null>(null); // aviso fijo 409 por imagen repetida
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [pedidos, setPedidos] = useState<PedidoBusqueda[]>([]);
  const [elegidos, setElegidos] = useState<PedidoBusqueda[]>([]);
  const [metodo, setMetodo] = useState("YAPE");
  const [cuentaId, setCuentaId] = useState("");
  const [fecha, setFecha] = useState("");
  const [monto, setMonto] = useState("");
  const [nro, setNro] = useState("");
  const [nroAviso, setNroAviso] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const enCurso = useRef(false); // doble clic: el estado `enviando` llega tarde
  const grupo = useRef({ clave: "", id: "" });

  // Con 2 o más pedidos es un solo voucher; con 1, el registro de siempre.
  const varios = elegidos.length > 1;
  const pedido = elegidos.length === 1 ? elegidos[0] : null;
  const sumaSaldos = Math.round(elegidos.reduce((s, o) => s + disponible(o), 0) * 100) / 100;

  const alternar = (o: PedidoBusqueda) => {
    const siguientes = elegidos.some((x) => x.id === o.id) ? elegidos.filter((x) => x.id !== o.id) : [...elegidos, o];
    setElegidos(siguientes);
    if (siguientes.length === 1) setMonto(String(siguientes[0].saldo));
    else setMonto(siguientes.length ? String(Math.round(siguientes.reduce((s, x) => s + disponible(x), 0) * 100) / 100) : "");
  };

  const reiniciar = useCallback(() => {
    setPaso(1); setArchivo(null); setVista(null); setRepetida(null); setErrorArchivo(null); setQ(""); setPedidos([]);
    grupo.current = { clave: "", id: "" }; // al reabrir es otro voucher, no un reintento
    setElegidos([]); setMetodo("YAPE"); setCuentaId(""); setFecha(""); setMonto(""); setNro(""); setNroAviso(null); setNota("");
  }, []);
  useEffect(() => { if (abierto) reiniciar(); }, [abierto, reiniciar]);

  const tomarArchivo = useCallback((f: File | null | undefined) => {
    setRepetida(null);
    if (!f) return;
    if (!archivoValido(f)) { setErrorArchivo(MENSAJE_ARCHIVO); return; }
    setErrorArchivo(null);
    setArchivo(f);
    setVista(f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
  }, []);

  // Ctrl+V sobre el modal pega una captura
  useEffect(() => {
    if (!abierto || paso !== 1) return;
    const h = (e: ClipboardEvent) => {
      const f = Array.from(e.clipboardData?.files ?? [])[0];
      if (f) tomarArchivo(f);
    };
    window.addEventListener("paste", h);
    return () => window.removeEventListener("paste", h);
  }, [abierto, paso, tomarArchivo]);

  // Buscador de pedido: espera 250 ms, máx. 20
  useEffect(() => {
    if (paso !== 2) return;
    const t = setTimeout(() => {
      validarPagosService.buscarPedidos(q).then(setPedidos).catch(() => setPedidos([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q, paso]);

  // Nº de operación repetido: revisa en vivo
  useEffect(() => {
    setNroAviso(null);
    if (paso !== 3 || nro.trim().length < 4 || metodo === "EFECTIVO") return;
    const t = setTimeout(() => {
      validarPagosService.checkOp(metodo, nro.trim()).then((r) => setNroAviso(r.available ? null : r.message)).catch(() => undefined);
    }, 400);
    return () => clearTimeout(t);
  }, [nro, metodo, paso]);

  const cuentasMetodo = cuentas.filter((c) => c.metodo === metodo && c.activo);
  useEffect(() => { setCuentaId(cuentasMetodo.length === 1 ? cuentasMetodo[0].id : ""); }, [metodo, cuentas]); // eslint-disable-line react-hooks/exhaustive-deps

  const montoN = Number(monto);
  const montoOk = Number.isFinite(montoN) && montoN > 0;
  // Sección 11.3: sin efectivo, Nº de operación y comprobante son obligatorios.
  const esEfectivo = metodo === "EFECTIVO";
  const nroOk = esEfectivo || nroOperacionValido(nro);
  const faltaComprobante = !esEfectivo && !archivo;
  const totalNoCuadra = varios && montoOk && Math.abs(montoN - sumaSaldos) >= 0.005;
  const efectivoConVarios = varios && esEfectivo;
  const puedeRegistrar = montoOk && nroOk && !faltaComprobante && !totalNoCuadra && !efectivoConVarios;
  const saldoDespues = pedido ? pedido.saldo - (montoOk ? montoN : 0) : 0;

  const enviar = async (aprobar: boolean) => {
    if (!elegidos.length || !montoOk || enCurso.current) return;
    const fd = new FormData();
    if (archivo) fd.append("file", archivo);
    if (varios) {
      // Mismo id al reintentar el mismo envío: el servidor no crea el voucher dos veces.
      const clave = JSON.stringify([elegidos.map((o) => o.id).sort(), metodo, nro.trim(), montoN]);
      if (grupo.current.clave !== clave) grupo.current = { clave, id: crypto.randomUUID() };
      fd.append("grupoId", grupo.current.id);
      fd.append("orderIds", JSON.stringify(elegidos.map((o) => o.id)));
    } else {
      fd.append("orderId", elegidos[0].id);
    }
    fd.append("metodo", metodo);
    if (cuentaId) fd.append("cuentaId", cuentaId);
    fd.append(varios ? "montoTotal" : "monto", String(montoN));
    if (nro.trim()) fd.append("nroOperacion", nro.trim());
    if (fecha) fd.append("fechaPago", new Date(fecha).toISOString());
    if (nota.trim()) fd.append("nota", nota.trim());
    fd.append("aprobar", String(aprobar));
    enCurso.current = true;
    setEnviando(true);
    try {
      if (varios) {
        await validarPagosService.registrarVoucher(fd);
        toast.success(`Voucher de ${elegidos.length} pedidos registrado${aprobar ? " y aprobado." : ". Queda por validar."}`);
      } else {
        await validarPagosService.registrar(fd);
        toast.success(aprobar ? "Pago registrado y aprobado." : "Pago registrado. Queda por validar.");
      }
      onRegistrado();
      onCerrar();
    } catch (e) {
      if (esImagenRepetida(e)) {
        // Aviso FIJO en el formulario: vuelve al paso 1 para cambiar la captura.
        setRepetida(mensajeError(e, "Esta captura ya se subió antes."));
        setPaso(1);
      } else {
        toast.error(mensajeError(e, "No se pudo registrar el pago. Intenta de nuevo."));
      }
    } finally {
      enCurso.current = false;
      setEnviando(false);
    }
  };

  return (
    <Dialog open={abierto} onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent className="sm:max-w-[640px]" data-testid="modal-registrar">
        <DialogHeader>
          <DialogTitle className="font-[Montserrat]">Registrar pago · paso {paso} de 3</DialogTitle>
          <DialogDescription>{["Sube el comprobante", "Elige el pedido (marca varios si un solo voucher los paga)", "Datos del pago"][paso - 1]}</DialogDescription>
        </DialogHeader>

        {repetida && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert" data-testid="aviso-captura-repetida">
            <p className="font-semibold">Esta captura ya se subió antes.</p>
            <p className="text-xs">{repetida} Cambia la imagen para poder registrar el pago.</p>
          </div>
        )}

        {paso === 1 && (
          <div>
            <div
              className="flex h-40 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[#C0DDDE] bg-[#C0DDDE]/20 text-sm text-[#6B7280]"
              onClick={() => input.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); tomarArchivo(e.dataTransfer.files?.[0]); }}
              data-testid="zona-comprobante"
            >
              {vista ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={vista} alt="Vista previa" className="h-full object-contain" />
              ) : (
                <>
                  <ImagePlus className="size-6" />
                  <span>{archivo ? archivo.name : "Arrastra la captura, haz clic o pega con Ctrl+V"}</span>
                </>
              )}
            </div>
            <input ref={input} type="file" accept="image/*,application/pdf" className="hidden" data-testid="input-archivo" onChange={(e) => tomarArchivo(e.target.files?.[0])} />
            {errorArchivo && <p className="mt-1 text-xs text-red-700">{errorArchivo}</p>}
            <p className="mt-1 text-xs text-[#6B7280]">El comprobante es opcional para efectivo.</p>
          </div>
        )}

        {paso === 2 && (
          <div className="space-y-2">
            <div className="relative">
              <Search className="absolute left-2 top-2.5 size-4 text-[#6B7280]" />
              <Input className="pl-8" placeholder="Busca por Nº de pedido, cliente o teléfono" value={q} onChange={(e) => setQ(e.target.value)} data-testid="buscar-pedido" />
            </div>
            <ul className="max-h-60 divide-y overflow-y-auto rounded-lg border text-sm" data-testid="lista-pedidos">
              {pedidos.length === 0 && <li className="px-3 py-3 text-[#6B7280]">Sin resultados</li>}
              {pedidos.map((o) => {
                const marcado = elegidos.some((x) => x.id === o.id);
                const cubierto = disponible(o) <= 0;
                return (
                  <li key={o.id}>
                    <label
                      className={`flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left hover:bg-gray-50 ${marcado ? "bg-[#4C2FB5]/5" : ""} ${o.sugerido ? "border-l-4 border-emerald-500 bg-emerald-50" : ""}`}
                    >
                      <input
                        type="checkbox"
                        className="size-4 shrink-0 accent-[#4C2FB5]"
                        checked={marcado}
                        disabled={!marcado && elegidos.length > 0 && (cubierto || elegidos.some((x) => disponible(x) <= 0))}
                        onChange={() => alternar(o)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">{o.numero}</span> · {o.cliente}
                        {o.sugerido && <span className="ml-2 rounded bg-emerald-100 px-1.5 text-[11px] text-emerald-800">Sugerido</span>}
                      </span>
                      <span className="shrink-0 text-xs text-[#6B7280]">
                        Saldo {soles(o.saldo)}{o.pendiente > 0 ? ` · ${soles(o.pendiente)} por validar` : ""}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            {elegidos.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 text-xs" data-testid="elegidos">
                <span className="text-[#6B7280]">{elegidos.length === 1 ? "1 pedido" : `${elegidos.length} pedidos · ${soles(sumaSaldos)}`}:</span>
                {elegidos.map((o) => (
                  <button key={o.id} type="button" onClick={() => alternar(o)} className="rounded-full border px-2 py-0.5" aria-label={`Quitar ${o.numero}`}>
                    {o.numero} ✕
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {paso === 3 && elegidos.length > 0 && (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-xs text-[#6B7280]">Método</span>
                <select className="h-9 w-full rounded-md border px-2" value={metodo} onChange={(e) => setMetodo(e.target.value)} data-testid="sel-metodo">
                  {METODOS.map((m) => <option key={m} value={m}>{m.replace("_", " ")}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-[#6B7280]">Llegó a</span>
                <select className="h-9 w-full rounded-md border px-2" value={cuentaId} onChange={(e) => setCuentaId(e.target.value)} data-testid="sel-cuenta">
                  <option value="">{cuentasMetodo.length ? "Elige la cuenta" : "Sin cuenta registrada"}</option>
                  {cuentasMetodo.map((c) => <option key={c.id} value={c.id}>{c.alias ?? c.entidad} · {c.numero}</option>)}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-[#6B7280]">Fecha y hora</span>
                <Input type="datetime-local" value={fecha} onChange={(e) => setFecha(e.target.value)} />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-[#6B7280]">Nº de operación{esEfectivo ? "" : " *"}</span>
                <Input value={nro} onChange={(e) => setNro(e.target.value)} data-testid="input-nro" />
                {nroAviso && <span className="block text-xs text-red-700" data-testid="aviso-nro">{nroAviso}</span>}
                {!nroOk && <span className="block text-xs text-red-700" data-testid="falta-nro">Falta el Nº de operación. Es obligatorio si no es efectivo.</span>}
              </label>
            </div>
            <div className="space-y-1">
              <span className="text-xs text-[#6B7280]">{varios ? "Monto total del voucher" : "Monto"}</span>
              <div className="flex gap-2">
                <Input type="number" min="0" step="0.01" value={monto} onChange={(e) => setMonto(e.target.value)} data-testid="input-monto-registrar" />
                {pedido ? (
                  <>
                    <Button type="button" variant="outline" size="sm" onClick={() => setMonto(String(pedido.saldo))}>Saldo</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => setMonto(String(ADELANTO_SUGERIDO))}>Adelanto S/ {ADELANTO_SUGERIDO}</Button>
                  </>
                ) : (
                  <Button type="button" variant="outline" size="sm" onClick={() => setMonto(String(sumaSaldos))}>Suma de saldos</Button>
                )}
              </div>
              {totalNoCuadra && (
                <p className="text-xs text-red-700" data-testid="total-no-cuadra">
                  El total debe ser la suma de los saldos: {soles(sumaSaldos)}. Si no cuadra, quita o agrega pedidos.
                </p>
              )}
              {efectivoConVarios && <p className="text-xs text-red-700">Un voucher de varios pedidos no puede ser en efectivo.</p>}
            </div>
            {varios && (
              <ul className="max-h-32 divide-y overflow-y-auto rounded-lg border text-xs" data-testid="saldos-voucher">
                {elegidos.map((o) => (
                  <li key={o.id} className="flex justify-between gap-2 px-3 py-1">
                    <span className="min-w-0 truncate">{o.numero} · {o.cliente}</span>
                    <span className="shrink-0 font-medium">{soles(disponible(o))}</span>
                  </li>
                ))}
              </ul>
            )}
            <Textarea placeholder="Nota (opcional)" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} />
            {pedido && (
            <p className="rounded-lg bg-[#C0DDDE]/30 px-3 py-2 text-xs text-[#1F2937]" data-testid="resumen-registro">
              {pedido.numero} · {pedido.cliente} · Total {soles(pedido.total)} · Pagado validado {soles(pedido.pagadoValidado)} · Este pago {soles(montoOk ? montoN : 0)} ·{" "}
              {saldoDespues > 0 ? `Quedaría un saldo de ${soles(saldoDespues)}` : saldoDespues === 0 ? "Quedaría pagado completo" : `Sobran ${soles(-saldoDespues)}`}
            </p>
            )}
          </div>
        )}

        {faltaComprobante && <p className="text-xs text-red-700" data-testid="falta-comprobante">Falta el comprobante. Vuelve al paso 1 y sube la captura (solo el efectivo no la pide).</p>}
        <p className="text-xs text-[#6B7280]">Lo registra {usuario} ({rol})</p>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={paso === 1 ? onCerrar : () => setPaso(paso - 1)}>{paso === 1 ? "Cancelar" : "Atrás"}</Button>
          {paso === 1 && <Button onClick={() => setPaso(2)} data-testid="siguiente-1">Siguiente</Button>}
          {paso === 2 && <Button onClick={() => setPaso(3)} disabled={!elegidos.length} data-testid="siguiente-2">Siguiente</Button>}
          {paso === 3 && (
            <>
              <Button onClick={() => enviar(false)} disabled={!puedeRegistrar || enviando} data-testid="registrar-pago">Registrar · queda por validar</Button>
              {isAdmin && <Button variant="outline" onClick={() => enviar(true)} disabled={!puedeRegistrar || enviando} data-testid="registrar-aprobar"><Check /> Registrar y aprobar</Button>}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
