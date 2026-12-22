"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { cadaCuanto } from "@/hooks/codRefresco";
import { CADA_MS, useAhora } from "@/hooks/useCod";
import { type ContextoCod, getCorreccionesCod } from "@/services/codService";
import { antiguedad, nombreCanal } from "./codFormat";

/** Leads con datos que el courier rechazaría. Se corrigen en la ficha y salen solos. */
export function CodCorrecciones({ contexto, tienda, onAbrir }: { contexto: ContextoCod; tienda: string; onAbrir: (id: string) => void }) {
  const [pagina, setPagina] = useState(1);
  const ahora = useAhora();
  const filtro = { ...(tienda ? { tienda } : {}), pagina };
  const { data, isError, refetch } = useQuery({
    queryKey: ["cod", "correcciones", filtro], queryFn: ({ signal }) => getCorreccionesCod(filtro, signal), staleTime: 5_000, refetchInterval: cadaCuanto(CADA_MS), placeholderData: keepPreviousData, retry: false,
  });
  return (
    <>
      <div className="note w"><span aria-hidden="true">⚠</span><div>Leads abiertos con datos mal escritos o que faltan para enviar. Se corrigen en la ficha; al guardar, salen de esta lista solos.</div></div>
      <div className="card tbl-card">
        {!data ? (isError
          ? <div className="empty" role="alert"><p>No se pudo cargar la lista.</p><button type="button" className="btn" onClick={() => void refetch()}>Reintentar</button></div>
          : <div className="empty">Cargando…</div>)
          : !data.items.length ? <div className="empty">No hay pedidos con datos por corregir. ✓</div> : (
            <table>
              <thead><tr><th>Lead</th><th>Cliente</th><th>Qué falta o está mal</th><th>Llegó</th><th>Asesora</th><th className="der">Acción</th></tr></thead>
              <tbody>
                {data.items.map((l) => (
                  <tr key={l.id}>
                    <td><div className="b">{l.numero}</div><div className="mut xs">{[l.externo, contexto.tiendas.find((t) => t.id === l.tiendaId)?.nombre, nombreCanal(l.canal)].filter(Boolean).join(" · ")}</div></td>
                    <td>{l.cliente.nombre}<div className="mut xs">{l.cliente.telefono ?? "sin teléfono"}</div></td>
                    <td><div className="avisos">{l.problemas.map((p) => <span key={p} className="tag t-bad">{p}</span>)}</div></td>
                    <td className="xs fijo">{antiguedad(l.llegoAt, ahora)}</td>
                    <td>{l.asesora?.nombre ?? <span className="mut">Sin asignar</span>}</td>
                    <td className="der"><button type="button" className="btn sm o" aria-label={`Corregir ${l.numero}`} onClick={() => onAbrir(l.id)}>Corregir</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>
      {data && data.paginas > 1 ? (
        <nav className="paginas" aria-label="Páginas">
          <span className="mut xs">{`${data.total} leads · página ${data.pagina} de ${data.paginas}`}</span>
          <button type="button" className="btn sm" disabled={data.pagina <= 1} onClick={() => setPagina(data.pagina - 1)}>Anterior</button>
          <button type="button" className="btn sm" disabled={data.pagina >= data.paginas} onClick={() => setPagina(data.pagina + 1)}>Siguiente</button>
        </nav>
      ) : null}
    </>
  );
}
