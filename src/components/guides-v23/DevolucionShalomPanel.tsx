"use client";

import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { dateTimeLabel } from "@/components/liquidaciones-courier/liquidationFormat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiErrorMessage } from "@/lib/orderStock";
import { type Cambio, getFotoGuia, guardarGuiaCliente, marcarLlego, subirFotoGuia, verClaveCliente } from "@/services/cambiosService";
import { alertaShalom } from "./cambios";
import type { PermisosCambio, useAccionCambio } from "./useAccionCambio";

type Accion = Pick<ReturnType<typeof useAccionCambio>, "hacer" | "ocupado">;
const FOTOS = "image/jpeg,image/png,image/webp";
const PESO_MAX = 5 * 1024 * 1024;

/** La clave se pide recién al tocar «Ver»: queda registrado quién la vio. */
export function ClaveCliente({ cambio: c, puede }: { cambio: Pick<Cambio, "id" | "devolucion">; puede: boolean }) {
  const [clave, setClave] = useState("");
  const [leyendo, setLeyendo] = useState(false);
  if (!c.devolucion?.conClave) return <>Falta</>;
  if (clave) return <span className="tabular-nums">{clave}</span>;
  if (!puede) return <>Ya la mandó</>;
  return (
    <Button type="button" size="sm" variant="link" className="h-auto px-0" disabled={leyendo}
      onClick={async () => {
        setLeyendo(true);
        try { setClave(await verClaveCliente(c.id)); } catch (error) { toast.error(apiErrorMessage(error, "No se pudo leer la clave.")); } finally { setLeyendo(false); }
      }}>Ver clave</Button>
  );
}

/** FEAT-44 T4 — el envío que hace el cliente a la agencia del negocio: a quién va, su guía y qué dice Shalom. */
export function DevolucionShalomPanel({ cambio: c, permisos, accion, editando, onEditar }: {
  cambio: Cambio; permisos: PermisosCambio; accion: Accion; editando: boolean; onEditar: (abrir: boolean) => void;
}) {
  const d = c.devolucion;
  if (!d) return null;
  const abierta = c.estado === "abierto" && ["espera", "transito", "agencia"].includes(c.etapa ?? "");
  const alerta = alertaShalom(c);
  const verFoto = async () => {
    // La pestaña se abre con el clic: si se espera la respuesta, el navegador la bloquea.
    const pestana = window.open("", "_blank");
    if (pestana) pestana.opener = null;
    try {
      const url = await getFotoGuia(c.id);
      if (pestana) pestana.location.href = url;
      else toast.error("El navegador bloqueó la foto. Permite las ventanas de Powip.");
    } catch (error) { pestana?.close(); toast.error(apiErrorMessage(error, "No se pudo abrir la foto.")); }
  };
  return (
    <section className="space-y-3 rounded-lg border px-4 py-3 text-sm" aria-label="Envío del cliente por Shalom">
      <h3 className="font-semibold">Envío del cliente por Shalom</h3>
      {alerta && <p role="alert" className="font-semibold text-destructive">{alerta}</p>}
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        <Dato t="Agencia">{d.agencia}</Dato>
        <Dato t="A nombre de">{d.nombre} · {d.documento} · {d.telefono}</Dato>
        <Dato t="Nro tracking">{d.guia ?? "Falta"}</Dato>
        <Dato t="Código">{d.codigo ?? "Falta"}</Dato>
        <Dato t="Clave"><ClaveCliente key={String(d.conClave) + c.etapa} cambio={c} puede={permisos.recibir} /></Dato>
        <Dato t="Foto de la guía">{d.conFoto ? <Button type="button" size="sm" variant="link" className="h-auto px-0" onClick={() => void verFoto()}>Ver foto</Button> : "Sin foto"}</Dato>
        {d.consultadoEn && <Dato t="Consultado a Shalom">{dateTimeLabel(d.consultadoEn)}</Dato>}
      </dl>
      {abierta && permisos.crear && !editando && (
        <div className="flex flex-wrap gap-2">
          {(d.guia || d.codigo || d.conClave) && <Button size="sm" variant="outline" onClick={() => onEditar(true)}>Cambiar datos de la guía</Button>}
          {d.guia && c.etapa !== "agencia" && (
            <Button size="sm" variant="outline" disabled={accion.ocupado} onClick={() => void accion.hacer(() => marcarLlego(c.id), "Marcado: ya está en tu agencia.")}>Ya llegó, marcar a mano</Button>
          )}
        </div>
      )}
      {editando && abierta && <GuiaForm cambio={c} accion={accion} onListo={() => onEditar(false)} />}
    </section>
  );
}

function GuiaForm({ cambio: c, accion, onListo }: { cambio: Cambio; accion: Accion; onListo: () => void }) {
  const d = c.devolucion!;
  const [guia, setGuia] = useState(d.guia ?? "");
  const [codigo, setCodigo] = useState(d.codigo ?? "");
  const [clave, setClave] = useState("");
  const [foto, setFoto] = useState<File | null>(null);
  const mal = guia && !/^\d{6,20}$/.test(guia) ? "El número de guía lleva solo números, 6 como mínimo."
    : codigo && !/^[A-Z0-9]{4,8}$/.test(codigo) ? "El código tiene de 4 a 8 letras y números."
    : clave && !/^\d{4}$/.test(clave) ? "La clave son 4 dígitos."
    : foto && foto.size > PESO_MAX ? "La foto pesa más de 5 MB." : "";
  const datos = {
    ...(guia && guia !== d.guia ? { guia } : {}), ...(codigo && codigo !== d.codigo ? { codigo } : {}), ...(clave ? { clave } : {}),
  };
  const hayDatos = Object.keys(datos).length > 0;
  const guardar = async () => {
    const listo = await accion.hacer(async () => {
      if (hayDatos) await guardarGuiaCliente(c.id, datos);
      if (foto) await subirFotoGuia(c.id, foto);
    }, "Datos guardados.");
    if (listo) onListo();
  };
  return (
    <div className="space-y-3 rounded-lg bg-muted/40 px-4 py-3">
      <p className="text-muted-foreground">Guarda lo que ya te mandó. Lo que falte se puede agregar después.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1"><Label htmlFor="gc-guia">Nro tracking</Label><Input id="gc-guia" inputMode="numeric" maxLength={20} value={guia} onChange={(e) => setGuia(e.target.value.replace(/\s/g, ""))} /></div>
        <div className="space-y-1"><Label htmlFor="gc-codigo">Código</Label><Input id="gc-codigo" maxLength={8} autoCapitalize="characters" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\s/g, "").toUpperCase())} /></div>
        <div className="space-y-1"><Label htmlFor="gc-clave">Clave</Label><Input id="gc-clave" inputMode="numeric" autoComplete="off" maxLength={4} value={clave} placeholder={d.conClave ? "Ya la mandó" : ""} onChange={(e) => setClave(e.target.value.replace(/\s/g, ""))} /></div>
      </div>
      <div className="space-y-1"><Label htmlFor="gc-foto">Foto de la guía (opcional)</Label><Input id="gc-foto" type="file" accept={FOTOS} onChange={(e) => setFoto(e.target.files?.[0] ?? null)} /></div>
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 text-destructive" aria-live="polite">{mal}</p>
        <Button size="sm" variant="outline" disabled={accion.ocupado} onClick={onListo}>Cancelar</Button>
        <Button size="sm" disabled={!!mal || accion.ocupado || (!hayDatos && !foto)} onClick={() => void guardar()}>Guardar datos</Button>
      </div>
    </div>
  );
}

const Dato = ({ t, children }: { t: string; children: ReactNode }) => <div><dt className="text-xs text-muted-foreground">{t}</dt><dd className="font-semibold">{children}</dd></div>;
