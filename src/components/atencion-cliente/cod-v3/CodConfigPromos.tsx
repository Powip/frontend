"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { GuardarCod } from "@/hooks/useCodConfig";
import { type ContextoCod, crearPromoCod, editarPromoCod, getProductosPromoCod, getPromosCod, type ProductoPromo, quitarPromoCod } from "@/services/codService";
import { CampoAjuste, entre, Interruptor, NumeroAjuste } from "./CodAjustes";
import { soles } from "./codFormat";

export function CodConfigPromos({ contexto, guardar, ocupado }: { contexto: ContextoCod; guardar: GuardarCod; ocupado: boolean }) {
  const [agregando, setAgregando] = useState(false);
  const { data, isError } = useQuery({ queryKey: ["cod-promos"], queryFn: ({ signal }) => getPromosCod(signal), retry: false });
  return (
    <div className="card caja">
      <h2>Promos del día para upsell</h2>
      <p className="mut xs">Productos que la asesora ve destacados en cada lead para sumarlos al pedido. Se agregan con un clic al precio promo y cuentan como upsell de quien confirma.</p>
      <div className="tbl-card">
        {!data ? <div className="empty">{isError ? "No se pudieron cargar las promos." : "Cargando…"}</div>
          : !data.length ? <div className="empty">Todavía no hay promos. Agrega la primera.</div> : (
            <table>
              <thead><tr><th>Producto</th><th>Tienda</th><th>Precio normal</th><th>Precio promo (S/)</th><th>Mensaje para la asesora</th><th>Activa</th><th>Vendidos este mes</th><th><span className="sr-only">Quitar</span></th></tr></thead>
              <tbody>
                {data.map((p) => {
                  const nombre = p.variante ? `${p.producto} · ${p.variante}` : p.producto;
                  const editar = (cambio: Parameters<typeof editarPromoCod>[1]) => guardar(() => editarPromoCod(p.id, cambio));
                  return (
                    <tr key={p.id}>
                      <td className="b">{nombre}</td><td>{p.tienda.nombre}</td><td className="fijo">{soles(p.precioNormal)}</td>
                      <td><NumeroAjuste nombre={`Precio promo de ${nombre}`} valor={p.precio} min={0.01} max={99_999} decimales={2} onGuardar={(precio) => editar({ precio })} />
                        {p.precio >= p.precioNormal ? <div className="aviso xs">No es menor que el normal</div> : null}</td>
                      <td><CampoAjuste nombre={`Mensaje de ${nombre}`} className="sel ancho" maxLength={200} placeholder="Qué decirle al cliente" valor={p.mensaje ?? ""} onGuardar={(texto) => editar({ mensaje: texto || null })} /></td>
                      <td><Interruptor nombre={`${nombre} activa`} valor={p.activa} disabled={ocupado} onCambiar={(activa) => void editar({ activa })} /></td>
                      <td className="fijo">{p.agregadosMes} und</td>
                      <td><button type="button" className="icon-btn mini" aria-label={`Quitar ${nombre}`} title="Quitar. Las ventas ya hechas no cambian." disabled={ocupado} onClick={() => void guardar(() => quitarPromoCod(p.id), "Promo quitada")}>✕</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
      </div>
      {agregando
        ? <NuevaPromo contexto={contexto} ocupado={ocupado} onCerrar={() => setAgregando(false)} onCrear={async (promo) => { if (await guardar(() => crearPromoCod(promo), "Promo agregada")) setAgregando(false); }} />
        : <button type="button" className="btn o" onClick={() => setAgregando(true)}>＋ Agregar promo</button>}
    </div>
  );
}

function NuevaPromo({ contexto, ocupado, onCerrar, onCrear }: {
  contexto: ContextoCod; ocupado: boolean; onCerrar: () => void; onCrear: (promo: Parameters<typeof crearPromoCod>[0]) => void;
}) {
  const [tiendaId, setTienda] = useState(contexto.tiendas[0]?.id ?? "");
  const [texto, setTexto] = useState("");
  const [q, setQ] = useState("");
  const [producto, setProducto] = useState<ProductoPromo | null>(null);
  const [variantId, setVariante] = useState("");
  const [precio, setPrecio] = useState("");
  const [mensaje, setMensaje] = useState("");
  useEffect(() => { const espera = setTimeout(() => setQ(texto.trim()), 300); return () => clearTimeout(espera); }, [texto]);
  const { data, isError } = useQuery({ queryKey: ["cod-promos-productos", q], queryFn: ({ signal }) => getProductosPromoCod(q, signal), enabled: !producto, staleTime: 60_000, retry: false });
  const normal = producto ? producto.variantes.find((v) => v.id === variantId)?.precio ?? producto.precio : 0;
  const mal = precio ? entre(0.01, 99_999, 2)(precio) : null;
  return (
    <section className="sub nueva" aria-label="Nueva promo">
      <div className="grid3">
        <div className="f"><label htmlFor="cod-p-tienda">Tienda de la promo</label>
          <select id="cod-p-tienda" value={tiendaId} onChange={(e) => setTienda(e.target.value)}>{contexto.tiendas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</select></div>
        {producto ? (
          <div className="f span2"><span className="rot">Producto</span><span className="fila"><b>{producto.nombre}</b><span className="mut xs">normal {soles(normal)}</span>
            <button type="button" className="btn xs" onClick={() => { setProducto(null); setVariante(""); setPrecio(""); }}>Cambiar producto</button></span></div>
        ) : (
          <div className="f span2"><label htmlFor="cod-p-buscar">Producto</label><input id="cod-p-buscar" type="search" autoComplete="off" placeholder="Nombre o SKU…" value={texto} onChange={(e) => setTexto(e.target.value)} /></div>
        )}
      </div>
      {producto ? (
        <div className="grid3 pie">
          <div className="f"><label htmlFor="cod-p-variante">Variante</label>
            <select id="cod-p-variante" value={variantId} onChange={(e) => setVariante(e.target.value)}>
              <option value="">Cualquiera</option>{producto.variantes.map((v) => <option key={v.id} value={v.id}>{v.nombre}</option>)}
            </select></div>
          <div className="f"><label htmlFor="cod-p-precio">Precio promo</label><input id="cod-p-precio" inputMode="decimal" value={precio} aria-invalid={!!mal} onChange={(e) => setPrecio(e.target.value)} />{mal ? <p className="e" role="alert">{mal}</p> : null}</div>
          <div className="f"><label htmlFor="cod-p-mensaje">Mensaje para la asesora</label><input id="cod-p-mensaje" maxLength={200} placeholder="Va en el mismo envío" value={mensaje} onChange={(e) => setMensaje(e.target.value)} /></div>
        </div>
      ) : (
        <ul className="hallados">
          {isError ? <li className="malo">No se pudo buscar. Intenta de nuevo.</li> : !data ? <li className="mut">Buscando…</li> : data.length ? null : <li className="mut">No hay productos con ese nombre.</li>}
          {data?.map((p) => <li key={p.id}><button type="button" onClick={() => setProducto(p)}><span className="crece b">{p.nombre}</span><span>{soles(p.precio)}</span></button></li>)}
        </ul>
      )}
      <div className="fila">
        <button type="button" className="btn p" disabled={ocupado || !producto || !tiendaId || !precio || !!mal}
          onClick={() => { if (producto) onCrear({ tiendaId, productoId: producto.id, ...(variantId ? { variantId } : {}), precio: Number(precio.replace(",", ".")), ...(mensaje.trim() ? { mensaje: mensaje.trim() } : {}) }); }}>Agregar</button>
        <button type="button" className="btn" onClick={onCerrar}>Cancelar</button>
      </div>
    </section>
  );
}
