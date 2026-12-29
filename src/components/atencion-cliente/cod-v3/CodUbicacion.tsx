import { useEffect, useState } from "react";
import { quotationDepartments, quotationLocation } from "@/components/quotations/quotationLocations";
import { districtLocalities } from "@/features/shipping/ubigeo";
import type { DatosCliente, FichaCod } from "@/services/codService";
import { CodElegir, plano } from "./CodElegir";

/** La ubicación del cliente con los nombres del catálogo, y hasta dónde existe en él. */
export function ubicacion(c: Pick<FichaCod["cliente"], "departamento" | "provincia" | "distrito">) {
  const lugar = quotationLocation({ department: c.departamento ?? "", province: c.provincia ?? "", district: c.distrito ?? "" });
  const departamento = quotationDepartments.find((d) => d.name === lugar.department);
  const provincia = departamento?.provinces.find((p) => p.name === lugar.province);
  const aparte = provincia ? districtLocalities(lugar.department, lugar.province) : [];
  const distrito = aparte.find((n) => plano(n) === plano(lugar.district)) ?? lugar.district;
  return { departamento: lugar.department, provincia: lugar.province, distrito, aparte, provincias: departamento?.provinces.map((p) => p.name), distritos: provincia && [...provincia.districts, ...aparte] };
}
const lista = (nombres: string[] = []) => nombres.map((n) => ({ valor: n, texto: n })).sort((a, b) => a.texto.localeCompare(b.texto, "es"));
const DEPARTAMENTOS = lista(quotationDepartments.map((d) => d.name));

/** Departamento, provincia y distrito, cada uno según el anterior. Se guardan juntos al elegir el distrito: el pedido nunca queda a medias. */
export function CodUbicacion({ cliente, editable, onBorrador, onGuardar }: {
  cliente: FichaCod["cliente"]; editable: boolean;
  onBorrador: (etiqueta: string, pendiente: boolean) => void; onGuardar: (etiqueta: string, datos: DatosCliente) => Promise<void>;
}) {
  const [borrador, setBorrador] = useState<{ departamento: string; provincia: string; distrito: string } | null>(null);
  const guardada = ubicacion(cliente);
  const u = borrador ? ubicacion(borrador) : guardada;
  useEffect(() => () => onBorrador("Distrito", false), [onBorrador]);

  const empezar = (nuevo: { departamento: string; provincia: string }) => { setBorrador({ ...nuevo, distrito: "" }); onBorrador("Distrito", true); };
  const guardar = async (distrito: string) => {
    const elegido = { departamento: u.departamento, provincia: u.provincia, distrito };
    setBorrador(elegido); onBorrador("Distrito", true);
    const cambios: DatosCliente = {};
    for (const clave of ["departamento", "provincia", "distrito"] as const) if (elegido[clave] !== guardada[clave]) cambios[clave] = elegido[clave];
    try {
      if (Object.keys(cambios).length) await onGuardar("Distrito", cambios);
      setBorrador((actual) => (actual === elegido ? null : actual));
      onBorrador("Distrito", false);
    } catch { /* Quien guarda ya avisó: lo elegido queda para reintentar. */ }
  };
  const error = (nombre: string, valor: string, existe: boolean) => (!editable || existe ? null : valor ? "No está en la lista: elígelo" : `Falta ${nombre}`);
  const conProvincia = !!u.distritos;

  return (
    <>
      <CodElegir etiqueta="Departamento" opciones={DEPARTAMENTOS} valor={u.departamento} texto={u.departamento} disabled={!editable}
        error={error("el departamento", u.departamento, !!u.provincias)} onElegir={(departamento) => empezar({ departamento, provincia: "" })} />
      <CodElegir etiqueta="Provincia" opciones={lista(u.provincias)} valor={u.provincia} texto={u.provincia} disabled={!editable} vacio={u.provincias ? undefined : "Primero elige el departamento."}
        error={error("la provincia", u.provincia, conProvincia)} onElegir={(provincia) => empezar({ departamento: u.departamento, provincia })} />
      <CodElegir etiqueta="Distrito" opciones={lista(u.distritos).map((o) => (u.aparte.includes(o.valor) ? { ...o, detalle: "Lurigancho" } : o))} valor={borrador ? null : u.distrito} texto={u.distrito} disabled={!editable} vacio={conProvincia ? undefined : "Primero elige la provincia."}
        error={borrador && !u.distrito ? "Elige el distrito para guardar" : error("el distrito", u.distrito, !!u.distritos?.includes(u.distrito))} onElegir={(distrito) => void guardar(distrito)} />
    </>
  );
}
