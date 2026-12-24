"use client";

import { Download } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { descargarXlsx } from "./descargar";
import { libroVentasBuffer } from "./ventasExcel";
import {
  AYUDA_SIN_LARGO,
  detalleVentas,
  type FilaRanking,
  type FiltrosDetalle,
  lineasVendidas,
  type PedidoParaReporte,
  rankingColoresDeModelo,
  rankingLargos,
  rankingModelos,
  valoresDe,
} from "./ventasPorProducto";

type Vista = "modelos" | "largos" | "colores" | "detalle";
const VISTAS: Array<{ id: Vista; label: string }> = [
  { id: "modelos", label: "Modelo más vendido" },
  { id: "largos", label: "Largo de pierna" },
  { id: "colores", label: "Colores de un modelo" },
  { id: "detalle", label: "Detalle filtrable" },
];

const selectClass = "h-9 rounded-md border border-border bg-card px-2 text-sm text-foreground";
const th = "px-3 py-2 text-left text-xs font-semibold text-muted-foreground";
const td = "px-3 py-2 text-sm";

function TablaRanking({
  filas,
  etiqueta,
  moneda,
  conMontos,
}: {
  filas: FilaRanking[];
  etiqueta: string;
  moneda: string;
  conMontos: boolean;
}) {
  if (filas.length === 0)
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">Sin datos para el periodo</p>
    );
  return (
    <table className="w-full" data-testid="tabla-ranking">
      <thead>
        <tr className="border-b border-border">
          <th className={th}>#</th>
          <th className={th}>{etiqueta}</th>
          <th className={`${th} text-right`}>Unidades</th>
          {conMontos && <th className={`${th} text-right`}>Monto</th>}
          <th className={`${th} text-right`}>% unidades</th>
        </tr>
      </thead>
      <tbody>
        {filas.map((fila, i) => (
          <tr
            key={fila.clave}
            className={`border-b border-border/50 ${fila.sinDato ? "text-muted-foreground" : ""}`}
          >
            <td className={td}>{fila.sinDato ? "" : i + 1}</td>
            <td className={`${td} ${fila.sinDato ? "italic" : "font-medium"}`}>{fila.clave}</td>
            <td className={`${td} text-right`}>{fila.unidades}</td>
            {conMontos && (
              <td className={`${td} text-right`}>
                {moneda}{" "}
                {fila.monto.toLocaleString("es-PE", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </td>
            )}
            <td className={`${td} text-right`}>{fila.porcentaje.toFixed(1)}%</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Ventas del periodo separadas por modelo, largo de pierna, color y talla. Sirve para decidir qué reponer. */
export function VentasPorProductoCard({
  orders,
  moneda,
  conMontos = true,
  aviso,
}: {
  orders: PedidoParaReporte[];
  moneda: string;
  /** Falso para quien no debe ver montos: se ocultan en pantalla y en el Excel. */
  conMontos?: boolean;
  /** Texto corto bajo el título (ej. filtros del panel que este cuadro no aplica). */
  aviso?: string;
}) {
  const [vista, setVista] = useState<Vista>("modelos");
  const [modelo, setModelo] = useState("");
  const [filtros, setFiltros] = useState<FiltrosDetalle>({});
  const [descargando, setDescargando] = useState(false);

  const lineas = useMemo(() => lineasVendidas(orders), [orders]);
  const modelos = useMemo(() => rankingModelos(lineas), [lineas]);
  const largos = useMemo(() => rankingLargos(lineas), [lineas]);
  const modeloElegido =
    modelo && modelos.some((m) => m.clave === modelo) ? modelo : (modelos[0]?.clave ?? "");
  const detalle = useMemo(() => detalleVentas(lineas, filtros), [lineas, filtros]);

  const descargar = async () => {
    if (lineas.length === 0) {
      toast.warning("No hay ventas para exportar en este periodo");
      return;
    }
    setDescargando(true);
    try {
      descargarXlsx(await libroVentasBuffer(lineas, conMontos), "Ventas_por_modelo.xlsx");
      toast.success("Excel de ventas por modelo descargado");
    } catch (error) {
      console.error("Error al exportar ventas por modelo:", error);
      toast.error("No se pudo generar el Excel");
    } finally {
      setDescargando(false);
    }
  };

  const columnas: Array<{ campo: keyof FiltrosDetalle; label: string }> = [
    { campo: "raiz", label: "Raíz" },
    { campo: "modelo", label: "Modelo" },
    { campo: "largo", label: "Largo" },
    { campo: "color", label: "Color" },
    { campo: "talla", label: "Talla" },
  ];

  return (
    <div
      className="bg-card border border-border rounded-xl p-5 shadow-sm"
      data-testid="ventas-por-producto"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-muted-foreground">
            Ventas por modelo, largo y color
          </h3>
          {aviso && (
            <p className="mt-1 text-xs text-muted-foreground" data-testid="aviso-filtros">
              {aviso}
            </p>
          )}
        </div>
        <Button variant="outline" size="sm" onClick={descargar} disabled={descargando}>
          <Download className="mr-2 h-4 w-4" />
          {descargando ? "Exportando..." : "Descargar Excel"}
        </Button>
      </div>
      <div className="mb-4 flex flex-wrap gap-2" role="tablist">
        {VISTAS.map((v) => (
          <Button
            key={v.id}
            role="tab"
            aria-selected={vista === v.id}
            size="sm"
            variant={vista === v.id ? "default" : "outline"}
            onClick={() => setVista(v.id)}
          >
            {v.label}
          </Button>
        ))}
      </div>

      {vista === "modelos" && (
        <TablaRanking filas={modelos} etiqueta="Modelo" moneda={moneda} conMontos={conMontos} />
      )}
      {vista === "largos" && (
        <>
          <TablaRanking
            filas={largos}
            etiqueta="Largo de pierna"
            moneda={moneda}
            conMontos={conMontos}
          />
          {largos.some((f) => f.sinDato) && (
            <p className="mt-3 text-xs text-muted-foreground" data-testid="ayuda-sin-largo">
              {AYUDA_SIN_LARGO}
            </p>
          )}
        </>
      )}
      {vista === "colores" && (
        <>
          <label className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
            Modelo
            <select
              aria-label="Modelo"
              className={selectClass}
              value={modeloElegido}
              onChange={(e) => setModelo(e.target.value)}
            >
              {modelos.map((m) => (
                <option key={m.clave} value={m.clave}>
                  {m.clave}
                </option>
              ))}
            </select>
          </label>
          <TablaRanking
            filas={rankingColoresDeModelo(lineas, modeloElegido)}
            etiqueta="Color"
            moneda={moneda}
            conMontos={conMontos}
          />
        </>
      )}
      {vista === "detalle" && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {columnas.map(({ campo, label }) => (
              <select
                key={campo}
                aria-label={label}
                className={selectClass}
                value={filtros[campo] ?? ""}
                onChange={(e) =>
                  setFiltros((prev) => ({ ...prev, [campo]: e.target.value || undefined }))
                }
              >
                <option value="">{label}: todos</option>
                {valoresDe(lineas, campo).map((valor) => (
                  <option key={valor} value={valor}>
                    {valor}
                  </option>
                ))}
              </select>
            ))}
          </div>
          {detalle.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Sin datos para el periodo
            </p>
          ) : (
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full" data-testid="tabla-detalle">
                <thead className="sticky top-0 bg-card">
                  <tr className="border-b border-border">
                    {columnas.map((c) => (
                      <th key={c.campo} className={th}>
                        {c.label}
                      </th>
                    ))}
                    <th className={`${th} text-right`}>Unidades</th>
                    {conMontos && <th className={`${th} text-right`}>Monto</th>}
                  </tr>
                </thead>
                <tbody>
                  {detalle.map((f) => (
                    <tr
                      key={[f.raiz, f.modelo, f.largo, f.color, f.talla].join("|")}
                      className="border-b border-border/50"
                    >
                      <td className={td}>{f.raiz}</td>
                      <td className={td}>{f.modelo}</td>
                      <td className={td}>{f.largo}</td>
                      <td className={td}>{f.color}</td>
                      <td className={td}>{f.talla}</td>
                      <td className={`${td} text-right`}>{f.unidades}</td>
                      {conMontos && (
                        <td className={`${td} text-right`}>
                          {moneda}{" "}
                          {f.monto.toLocaleString("es-PE", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
