"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { mensajeError, validarPagosService, type CuentaTienda } from "@/services/validarPagosService";
import { soles } from "@/lib/validarPagos";

const PERIODOS = [
  { v: "HOY", t: "Hoy" },
  { v: "AYER", t: "Ayer" },
  { v: "7D", t: "Últimos 7 días" },
];

function Kpi({ t, v, clase = "" }: { t: string; v: string; clase?: string }) {
  return (
    <div className="rounded-xl border bg-white px-3 py-2">
      <p className="text-[11px] uppercase tracking-wide text-[#6B7280]">{t}</p>
      <p className={`font-[Montserrat] text-lg font-semibold ${clase}`}>{v}</p>
    </div>
  );
}

export function Precuadre({ cuentas }: { cuentas: CuentaTienda[] }) {
  const qc = useQueryClient();
  const [periodo, setPeriodo] = useState("HOY");
  const [bancos, setBancos] = useState<Record<string, string>>({});
  const { data, isLoading } = useQuery({ queryKey: ["vp-precuadre", periodo], queryFn: () => validarPagosService.precuadre(periodo) });
  useEffect(() => {
    if (!data) return;
    setBancos(Object.fromEntries(data.filas.map((f) => [f.cuentaId, f.montoBanco == null ? "" : String(f.montoBanco)])));
  }, [data]);

  const guardar = async (cuentaId: string) => {
    if (!data) return;
    const fecha = data.dias[data.dias.length - 1];
    const v = bancos[cuentaId];
    try {
      await validarPagosService.guardarPrecuadre({ fecha, cuentaId, montoBanco: v === "" || v == null ? null : Number(v) });
      qc.invalidateQueries({ queryKey: ["vp-precuadre"] });
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo guardar. Intenta de nuevo."));
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto" data-testid="precuadre">
      <div className="flex flex-wrap items-center gap-2">
        {PERIODOS.map((p) => (
          <button key={p.v} onClick={() => setPeriodo(p.v)} className={`rounded-full border px-3 py-1 text-xs ${periodo === p.v ? "border-[#4C2FB5] bg-[#4C2FB5] text-white" : "bg-white text-[#1F2937]"}`}>{p.t}</button>
        ))}
        <span className="ml-auto text-xs text-[#6B7280]">Borrador: se puede editar; no es un cierre firmado.</span>
      </div>
      {isLoading || !data ? (
        <p className="text-sm text-[#6B7280]">Cargando…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 xl:grid-cols-5">
            <Kpi t="Validado" v={soles(data.kpis.validado)} />
            <Kpi t="Saldo por aprobar" v={soles(data.kpis.saldoPorAprobar)} />
            <Kpi t="Cuenta no registrada" v={soles(data.kpis.saldoCuentaNoRegistrada)} />
            <Kpi t="Debía llegar" v={soles(data.kpis.debiaLlegar)} />
            <Kpi t="Diferencia con bancos" v={data.kpis.diferenciaBancos == null ? "—" : soles(data.kpis.diferenciaBancos)} clase={data.kpis.diferenciaBancos ? "text-red-700" : ""} />
          </div>
          <div className="overflow-auto rounded-xl border bg-white">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-[11px] uppercase tracking-wide text-[#6B7280]">
                <tr><th className="px-3 py-2">Cuenta</th><th className="px-3 py-2 text-right">Validado</th><th className="px-3 py-2 text-right">Por aprobar</th><th className="px-3 py-2 text-right">Debía llegar</th><th className="px-3 py-2">Lo que muestra el banco</th><th className="px-3 py-2">Lectura</th></tr>
              </thead>
              <tbody>
                {data.filas.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-[#6B7280]">Aún no hay cuentas de la tienda registradas.</td></tr>}
                {data.filas.map((f) => (
                  <tr key={f.cuentaId} className="border-t">
                    <td className="px-3 py-2 font-medium">{f.nombre}</td>
                    <td className="px-3 py-2 text-right">{soles(f.validado)}</td>
                    <td className="px-3 py-2 text-right">{soles(f.porAprobar)}</td>
                    <td className="px-3 py-2 text-right">{soles(f.debiaLlegar)}</td>
                    <td className="px-3 py-2">
                      <Input className="h-8 w-32" type="number" step="0.01" value={bancos[f.cuentaId] ?? ""} onChange={(e) => setBancos((b) => ({ ...b, [f.cuentaId]: e.target.value }))} onBlur={() => guardar(f.cuentaId)} data-testid={`banco-${f.cuentaId}`} />
                    </td>
                    <td className="px-3 py-2 text-xs" data-testid="lectura">{f.lectura}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="rounded-xl border bg-white p-3">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">Por tipo de pago</p>
            <ul className="space-y-1 text-sm">
              {data.porTipo.map((t) => (
                <li key={t.tipo} className="flex justify-between"><span>{t.tipo}</span><span className="font-medium">{soles(t.total)}</span></li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-[#6B7280]">{data.aviso}</p>
          </div>
        </>
      )}
      {cuentas.length === 0 && <p className="text-xs text-[#6B7280]">Registra las cuentas de la tienda en «Cuentas».</p>}
    </div>
  );
}
