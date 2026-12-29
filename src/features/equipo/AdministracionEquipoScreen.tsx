"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Loader2 } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { toast } from "sonner";
import { aDiaKey, diasDelMes, hoyLima, minDia } from "@/app/administracion/_lib/periodo";
import { useResultadosPeriodo } from "@/app/administracion/_lib/useResultados";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  type AdministracionEquipo,
  getAdministracionEquipo,
  getDashboardEquipo,
  pagarLiquidacion,
} from "@/services/equipoCompService";
import { Nota, selectClase } from "./comp/CompUi";
import { soles } from "./comp/compFormat";
import {
  EquipoFrame,
  errorTexto,
  Kpi,
  PeriodoSelect,
  periodoActual,
  Seccion,
  SubTabs,
  Vacio,
} from "./EquipoUi";
import { formatPeriodo } from "./equipoFormat";

type Tab = "resultados" | "ventas" | "costos" | "envios" | "caja";

const CATEGORIAS_EQUIPO = [
  "Gastos fijos · Planilla",
  "Gastos fijos · Personal (pago directo)",
  "Gastos fijos · Courier propio",
  "Gastos fijos · Servicios de terceros",
  "Comisiones del equipo",
  "Envíos · flete courier propio",
  "Envíos · flete courier tercero",
];

/**
 * «Lo que llega a Administración» (mockup v7 › Administración): lo que Equipo envía al aprobar, sumado a las
 * ventas, costos y gastos reales de Administración del mismo mes.
 */
export function AdministracionEquipoScreen() {
  return (
    <EquipoFrame
      titulo="Lo que llega a Administración"
      descripcion="Lo que Equipo envía al aprobar: planilla, comisiones, flete de couriers propios y cuentas por pagar. Solo lectura: se corrige en Equipo."
      soloAdmin
    >
      <PanelAdministracion />
    </EquipoFrame>
  );
}

function PanelAdministracion() {
  const [periodo, setPeriodo] = useState(periodoActual());
  const [tienda, setTienda] = useState("");
  const [tab, setTab] = useState<Tab>("resultados");
  const q = useQuery({
    queryKey: ["equipo", "comp", "administracion", periodo, tienda],
    queryFn: () => getAdministracionEquipo(periodo, tienda),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SubTabs
          value={tab}
          onChange={setTab}
          items={[
            { id: "resultados", label: "Resultados" },
            { id: "ventas", label: "Ventas" },
            { id: "costos", label: "Costos" },
            { id: "envios", label: "Envíos" },
            { id: "caja", label: "Caja" },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Tienda"
            className={cn(selectClase, "w-auto")}
            value={tienda}
            onChange={(e) => setTienda(e.target.value)}
          >
            <option value="">Todas las tiendas</option>
            {(q.data?.tiendas ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <PeriodoSelect value={periodo} onChange={setPeriodo} />
        </div>
      </div>
      {q.isLoading && <Skeleton className="h-80 w-full rounded-xl" />}
      {q.isError && <Vacio texto={errorTexto(q.error, "No se pudo leer lo de Equipo.")} />}
      {q.data && <Cuerpo d={q.data} tab={tab} tienda={tienda} />}
    </div>
  );
}

/** Suma de los asientos de Equipo por destino. */
function totalesEquipo(d: AdministracionEquipo) {
  const cat = new Map(d.porCategoria.map((c) => [c.dest, c]));
  const per = (dest: string) => cat.get(dest)?.periodo ?? 0;
  const comisiones = per("Comisiones del equipo");
  const flete = per("Envíos · flete courier propio") + per("Envíos · flete courier tercero");
  const fijos = d.porCategoria.filter((c) => c.grupo === "fijo");
  const planilla = per("Gastos fijos · Planilla");
  return {
    per,
    comisiones,
    flete,
    fijos,
    planilla,
    fijosTotal: fijos.reduce((s, c) => s + c.periodo, 0),
  };
}

function Cuerpo({ d, tab, tienda }: { d: AdministracionEquipo; tab: Tab; tienda: string }) {
  const [anio, mes] = d.periodo.split("-").map(Number);
  const desde = aDiaKey(anio, mes, 1);
  const hasta = minDia(aDiaKey(anio, mes, diasDelMes(anio, mes)), hoyLima());
  const futuro = desde > hoyLima();
  const A = useResultadosPeriodo(desde, futuro ? desde : hasta);
  const E = totalesEquipo(d);
  const R = A.resultados;
  const sinAprobar = d.cuentasPorPagar.filter((c) => !c.pagada && !c.puedePagar).length;

  const F = useMemo(() => {
    const contrib = R.contribucion - E.comisiones - E.flete;
    const fijosAdmin = R.gastosFijos;
    const fijos = fijosAdmin + E.fijosTotal;
    const uop = contrib - fijos;
    const mc = R.ventas > 0 ? contrib / R.ventas : null;
    return {
      contrib,
      fijos,
      uop,
      mc,
      pe: fijos > 0 && mc !== null && mc > 0 ? fijos / mc : null,
      envios: R.envios + E.flete,
    };
  }, [R, E.comisiones, E.flete, E.fijosTotal]);

  const pct = (v: number) => (R.ventas > 0 ? `${((v / R.ventas) * 100).toFixed(1)}%` : "—");
  const estado = d.abierto ? (
    <Badge variant="warning">{d.provision ? "Estimado" : "Al aprobar"}</Badge>
  ) : sinAprobar > 0 ? (
    <Badge variant="warning">Provisión hasta aprobar</Badge>
  ) : null;
  const dupPlanilla = R.fijosPorCategoria.PLANILLA > 0 && E.planilla > 0;

  if (A.cargando) return <Skeleton className="h-80 w-full rounded-xl" />;

  return (
    <div className="space-y-4">
      <Nota tono="blue">
        {d.nota}
        {tienda && (
          <span className="text-muted-foreground">
            {" "}
            · La tienda filtra solo lo de Equipo: ventas y gastos de Administración son de toda la
            empresa.
          </span>
        )}
      </Nota>
      {A.error != null && (
        <Nota tono="amber">
          {errorTexto(A.error, "No se pudieron leer las ventas de Administración.")} Lo de Equipo sí
          está completo.
        </Nota>
      )}
      {dupPlanilla && (tab === "resultados" || tab === "costos") && (
        <Nota tono="amber">
          <b>Posible duplicado con la liquidación de Equipo:</b> hay planilla cargada a mano en
          Administración › Gastos ({soles(R.fijosPorCategoria.PLANILLA)}) y planilla de Equipo (
          {soles(E.planilla)}). Si es la misma, quita la manual en Gastos para no contarla dos
          veces.
        </Nota>
      )}

      {tab === "resultados" && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi
              label="Ventas"
              valor={soles(R.ventas)}
              detalle={`sin IGV ${soles(R.ventasSinIgv)}`}
            />
            <Kpi
              label="Utilidad bruta"
              valor={soles(R.utilidadBruta)}
              detalle={`margen ${pct(R.utilidadBruta)}`}
            />
            <Kpi
              label="Utilidad operativa"
              valor={soles(F.uop)}
              detalle="incluye equipo"
              tono={F.uop < 0 ? "bad" : "ok"}
            />
            <Kpi
              label="Pedidos entregados"
              valor={String(d.envios.entregados)}
              detalle={`costo del equipo por pedido ${d.costoEquipo.porPedido == null ? "—" : soles(d.costoEquipo.porPedido)}`}
            />
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-[1.3fr_1fr]">
            <Seccion titulo="Estado de resultados">
              <p className="mb-2 text-xs text-muted-foreground">
                {tienda ? "Tienda elegida (solo Equipo)" : "Todas las tiendas"} ·{" "}
                {formatPeriodo(d.periodo)}
                {d.abierto ? ` · al día ${d.dias.transcurridos} de ${d.dias.delMes}` : ""} · % sobre
                ventas con IGV
              </p>
              <Linea t="+ Ventas (con IGV)" v={R.ventas} pct={pct} />
              <Linea t="IGV incluido" v={R.igvIncluido} pct={pct} suave />
              <Linea t="Ventas sin IGV" v={R.ventasSinIgv} pct={pct} suave />
              <Linea t="− Costo de producto" v={R.costoProducto} pct={pct} />
              <Linea t="− Merma" v={R.merma} pct={pct} />
              <Linea t={<b>Utilidad bruta</b>} v={R.utilidadBruta} pct={pct} fondo />
              <Linea t="− Comisiones de canal" v={R.comisiones} pct={pct} />
              <Linea
                t={
                  <>
                    − Envíos (flete por pedido)
                    <span className="block text-[11px] text-muted-foreground">
                      incluye {soles(E.flete)} de couriers del Equipo
                    </span>
                  </>
                }
                v={F.envios}
                pct={pct}
              />
              <Linea t="− Publicidad" v={R.publicidad.total} pct={pct} />
              <Linea
                t={
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    <b>− Comisiones del equipo</b> <Badge variant="warning">nueva</Badge> {estado}
                  </span>
                }
                v={E.comisiones}
                pct={pct}
                ambar
              />
              <Linea t={<b>Contribución</b>} v={F.contrib} pct={pct} fondo />
              {d.abierto && (
                <p className="py-1 text-[11px] text-muted-foreground">
                  Gastos fijos: le tocan {d.dias.transcurridos} de {d.dias.delMes} días al periodo
                </p>
              )}
              {E.fijos.map((c) => (
                <Linea key={c.dest} t={`− ${c.dest}`} v={c.periodo} pct={pct} />
              ))}
              {R.fijosPorCategoria.PLANILLA > 0 && (
                <Linea
                  t="− Gastos fijos · Planilla cargada en Gastos"
                  v={R.fijosPorCategoria.PLANILLA}
                  pct={pct}
                />
              )}
              {R.fijosPorCategoria.COURIER_PROPIO > 0 && (
                <Linea
                  t="− Gastos fijos · Courier propio (Gastos)"
                  v={R.fijosPorCategoria.COURIER_PROPIO}
                  pct={pct}
                />
              )}
              <Linea
                t="− Otros gastos fijos"
                v={
                  R.fijosPorCategoria.HERRAMIENTAS +
                  R.fijosPorCategoria.IMPLEMENTOS +
                  R.fijosPorCategoria.OTRO
                }
                pct={pct}
              />
              <Linea t={<b>Utilidad operativa</b>} v={F.uop} pct={pct} total />
            </Seccion>
            <div className="space-y-4">
              <Seccion titulo="Semáforo contra entrega">
                <div className="flex items-start justify-between gap-3 text-sm">
                  <div>
                    <div className="font-medium">
                      Costo del equipo por pedido entregado <Badge variant="warning">nuevo</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      (comisiones del equipo + flete courier propio/tercero) ÷ entregados · verde
                      &lt; S/ 4 · ámbar 4–6 · rojo &gt; 6
                    </p>
                  </div>
                  <b
                    className={cn(
                      "whitespace-nowrap",
                      d.costoEquipo.semaforo === "verde" && "text-green-700 dark:text-green-300",
                      d.costoEquipo.semaforo === "ambar" && "text-yellow-700 dark:text-yellow-300",
                      d.costoEquipo.semaforo === "rojo" && "text-red-700 dark:text-red-300",
                    )}
                  >
                    {d.costoEquipo.porPedido == null ? "—" : soles(d.costoEquipo.porPedido)}
                  </b>
                </div>
              </Seccion>
              <Seccion titulo="Punto de equilibrio">
                <p className="mb-2 text-xs text-muted-foreground">
                  Ventas que cubren los gastos fijos (ya con planilla) con el margen de contribución
                  actual (ya sin comisiones).
                </p>
                {F.pe !== null && F.mc !== null ? (
                  <>
                    <div className="text-2xl font-semibold">{soles(F.pe)}</div>
                    <p className="text-xs text-muted-foreground">
                      Margen de contribución {(F.mc * 100).toFixed(1)}% · gastos fijos{" "}
                      {soles(F.fijos)}
                    </p>
                  </>
                ) : (
                  <Nota tono="amber">
                    {F.fijos > 0
                      ? "Contribución negativa: no hay punto de equilibrio."
                      : "Sin gastos fijos cargados: no hay punto de equilibrio que calcular."}
                  </Nota>
                )}
              </Seccion>
              <Seccion titulo="Resumen anual · gastos por mes">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="py-1.5 pr-2">Concepto</th>
                      {d.resumen.map((m) => (
                        <th key={m.periodo} className="py-1.5 pr-2 text-right">
                          {formatPeriodo(m.periodo)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(
                      [
                        ["Planilla (fijo, mes completo)", "planilla"],
                        ["Comisiones del equipo (variable)", "comisiones"],
                        ["Flete couriers del Equipo", "fleteEquipo"],
                      ] as const
                    ).map(([l, k]) => (
                      <tr key={k} className="border-b last:border-0">
                        <td className="py-1.5 pr-2">{l}</td>
                        {d.resumen.map((m) => (
                          <td key={m.periodo} className="py-1.5 pr-2 text-right">
                            {soles(m[k])}
                            {m.estimado && (
                              <span className="text-xs text-muted-foreground"> est.</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Seccion>
            </div>
          </div>
        </>
      )}

      {tab === "ventas" && (
        <Ventas
          d={d}
          ventas={R.ventas}
          costo={R.costoProducto}
          publi={R.publicidad.total}
          F={F}
          E={E}
          pct={pct}
          tienda={tienda}
        />
      )}

      {tab === "costos" && (
        <div className="grid items-start gap-4 lg:grid-cols-[1.25fr_1fr]">
          <Seccion titulo={`Gastos de ${formatPeriodo(d.periodo).toLowerCase()} con origen Equipo`}>
            <p className="mb-2 text-xs text-muted-foreground">
              Solo lectura. Se corrigen en Equipo. Un registro por colaborador, concepto y tienda.
            </p>
            {d.asientos.length === 0 ? (
              <Vacio texto="Aún no hay gastos de Equipo en este mes." />
            ) : (
              <div className="max-h-[520px] overflow-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-2">Colaborador</th>
                      <th className="py-2 pr-2">Concepto</th>
                      <th className="py-2 pr-2">Va a</th>
                      <th className="py-2 pr-2">Tienda</th>
                      <th className="py-2 text-right">Monto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.asientos.map((a, i) => (
                      <tr
                        // biome-ignore lint/suspicious/noArrayIndexKey: asientos sin id propio, en orden del servidor
                        key={`${a.userId}-${a.dest}-${a.tienda}-${i}`}
                        className="border-b align-top last:border-0"
                      >
                        <td className="py-2 pr-2">
                          {a.nombre}
                          <span className="block">
                            <Badge variant="info" className="text-[10px]">
                              Equipo
                            </Badge>
                          </span>
                        </td>
                        <td className="py-2 pr-2">{a.concepto}</td>
                        <td className="py-2 pr-2">
                          <Badge variant={a.grupo === "fijo" ? "secondary" : "warning"}>
                            {a.dest}
                          </Badge>
                        </td>
                        <td className="py-2 pr-2">{a.tiendaNombre}</td>
                        <td className="py-2 text-right">{soles(a.monto)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Seccion>
          <Seccion titulo="Por categoría">
            <p className="mb-2 text-xs text-muted-foreground">
              {d.abierto
                ? `Fijos: le toca al periodo ${d.dias.transcurridos} de ${d.dias.delMes} días`
                : "Mes completo"}
            </p>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-1.5 pr-2">Categoría</th>
                  <th className="py-1.5 pr-2 text-right">Del mes</th>
                  <th className="py-1.5 text-right">Le toca al periodo</th>
                </tr>
              </thead>
              <tbody>
                {CATEGORIAS_EQUIPO.map((k) => {
                  const c = d.porCategoria.find((x) => x.dest === k);
                  const fijo = k.startsWith("Gastos fijos");
                  return (
                    <tr key={k} className="border-b last:border-0">
                      <td className="py-1.5 pr-2">
                        {k.replace("Gastos fijos · ", "")}
                        {!fijo && (
                          <span className="text-xs text-muted-foreground"> (variable)</span>
                        )}
                      </td>
                      <td className="py-1.5 pr-2 text-right">{soles(c?.delMes ?? 0)}</td>
                      <td className="py-1.5 text-right">{soles(c?.periodo ?? 0)}</td>
                    </tr>
                  );
                })}
                <tr>
                  <td className="py-1.5 pr-2">Otros gastos fijos (Administración)</td>
                  <td className="py-1.5 pr-2 text-right text-muted-foreground">—</td>
                  <td className="py-1.5 text-right">{soles(R.gastosFijos)}</td>
                </tr>
              </tbody>
            </table>
            <Nota tono="blue" className="mt-3">
              En el mes en curso la provisión de básicos se reparte por días igual que los gastos
              fijos; las comisiones entran según los pedidos del periodo.
            </Nota>
          </Seccion>
        </div>
      )}

      {tab === "envios" && (
        <Seccion titulo="Envíos (flete por pedido)">
          <Fila t="Pedidos entregados" v={String(d.envios.entregados)} />
          <Fila t="Entregados por couriers del Equipo" v={String(d.envios.entregadosEquipo)} />
          <Fila
            t="Flete conocido sin Equipo"
            v={
              <>
                {A.flete.conFlete} de {A.flete.entregas}
                {A.flete.entregas > A.flete.conFlete && (
                  <span className="text-yellow-700 dark:text-yellow-300">
                    {" "}
                    · la utilidad sale sobreestimada
                  </span>
                )}
              </>
            }
          />
          <Fila
            t={<b>Flete conocido con Equipo</b>}
            v={
              <b>
                {Math.min(A.flete.entregas, A.flete.conFlete + d.envios.entregadosEquipo)} de{" "}
                {A.flete.entregas}
              </b>
            }
          />
          <Fila t="Flete de couriers externos conocidos" v={soles(A.flete.monto)} />
          <Fila
            t="Flete de couriers del Equipo (pago por entrega + bonos)"
            v={soles(d.envios.fleteEquipo)}
          />
          <Nota tono="blue" className="mt-3">
            Cada pedido entregado por un courier del Equipo toma como flete su tarifa (o la de su
            zona); los bonos se reparten entre sus entregas del mes.
          </Nota>
        </Seccion>
      )}

      {tab === "caja" && <Caja d={d} />}
    </div>
  );
}

function Linea({
  t,
  v,
  pct,
  suave,
  fondo,
  ambar,
  total,
}: {
  t: ReactNode;
  v: number;
  pct: (v: number) => string;
  suave?: boolean;
  fondo?: boolean;
  ambar?: boolean;
  total?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-3 border-b py-1.5 text-sm last:border-0",
        suave && "text-muted-foreground",
        fondo && "rounded-md bg-muted/60 px-2",
        ambar && "rounded-md bg-amber-50 px-2 dark:bg-amber-950/30",
        total && "mt-1 border-t-2 border-b-0 pt-2 font-semibold",
      )}
    >
      <span>{t}</span>
      <span className="whitespace-nowrap tabular-nums">
        {soles(v)}
        <span className="inline-block w-14 text-right text-xs text-muted-foreground">{pct(v)}</span>
      </span>
    </div>
  );
}

function Fila({ t, v }: { t: ReactNode; v: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b py-1.5 text-sm last:border-0">
      <span>{t}</span>
      <span className="text-right">{v}</span>
    </div>
  );
}

function Ventas({
  d,
  ventas,
  costo,
  publi,
  F,
  E,
  pct,
  tienda,
}: {
  d: AdministracionEquipo;
  ventas: number;
  costo: number;
  publi: number;
  F: { envios: number; fijos: number; uop: number };
  E: { comisiones: number };
  pct: (v: number) => string;
  tienda: string;
}) {
  const dash = useQuery({
    queryKey: ["equipo", "comp", "dashboard"],
    queryFn: getDashboardEquipo,
    enabled: d.abierto && d.periodo === d.actual,
  });
  const nombreTienda = d.tiendas.find((t) => t.id === tienda)?.name;
  const txt = [
    `Reporte ${nombreTienda ?? "todas las tiendas"} · ${formatPeriodo(d.periodo)}`,
    `Venta total: ${soles(ventas)}`,
    `Producto: ${soles(costo)}`,
    `Publicidad: ${soles(publi)}`,
    `Envíos: ${soles(F.envios)}`,
    `Equipo (comisiones): ${soles(E.comisiones)}`,
    `Gastos fijos: ${soles(F.fijos)}`,
    `Ganancia: ${soles(F.uop)}`,
  ].join("\n");
  const factor =
    d.abierto && d.dias.transcurridos > 0 ? d.dias.delMes / d.dias.transcurridos : null;
  const proyComis = dash.data?.visible ? dash.data.comisiones.proyectado : null;
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(txt);
      toast.success("Copiado para WhatsApp");
    } catch {
      toast.error("No se pudo copiar");
    }
  };
  const kpis: Array<[string, number]> = [
    ["Ventas", ventas],
    ["Costo de producto", costo],
    ["Publicidad", publi],
    ["Envíos", F.envios],
    ["Equipo", E.comisiones],
    ["Utilidad operativa", F.uop],
  ];
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kpis.map(([l, v]) => (
          <Kpi
            key={l}
            label={l === "Equipo" ? "Equipo · nueva" : l}
            valor={soles(v)}
            detalle={pct(v)}
            tono={l === "Equipo" ? "warn" : undefined}
          />
        ))}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Seccion
          titulo="Reporte rápido"
          extra={
            <Button type="button" size="sm" variant="outline" onClick={copiar}>
              <Copy className="h-4 w-4" /> Copiar para WhatsApp
            </Button>
          }
        >
          <pre className="whitespace-pre-wrap rounded-lg bg-muted/60 p-3 font-sans text-[12.5px]">
            {txt}
          </pre>
        </Seccion>
        <Seccion titulo="Proyección del mes">
          {factor !== null ? (
            <>
              <p className="mb-2 text-xs text-muted-foreground">
                Al ritmo de los {d.dias.transcurridos} días que van de {d.dias.delMes}. La comisión
                proyectada sale del mismo motor.
              </p>
              <Fila t="Ventas al cierre" v={<b>{soles(ventas * factor)}</b>} />
              <Fila
                t="Comisiones del equipo al cierre"
                v={<b>{proyComis == null ? "—" : soles(proyComis)}</b>}
              />
              <Fila
                t="Utilidad operativa al cierre"
                v={
                  <b>
                    {soles(
                      F.uop * factor - (proyComis == null ? 0 : proyComis - E.comisiones * factor),
                    )}
                  </b>
                }
              />
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              {formatPeriodo(d.periodo)} está cerrado. Elige el mes en curso para ver la proyección.
            </p>
          )}
          <Nota tono="blue" className="mt-3">
            Al subir las ventas, la comisión variable sube según el esquema de cada persona; los
            básicos no cambian.
          </Nota>
        </Seccion>
      </div>
    </div>
  );
}

function Caja({ d }: { d: AdministracionEquipo }) {
  const qc = useQueryClient();
  const pagar = useMutation({
    mutationFn: (userId: string) => pagarLiquidacion(d.periodo, userId),
    onSuccess: () => {
      toast.success("Pago registrado en Caja");
      qc.invalidateQueries({ queryKey: ["equipo", "comp"] });
    },
    onError: (e) => toast.error(errorTexto(e, "No se pudo marcar como pagada.")),
  });
  return (
    <Seccion titulo={`Cuentas por pagar · pago el ${d.diaPago} del mes siguiente`}>
      {d.cuentasPorPagar.length === 0 ? (
        <Vacio texto="Nadie con liquidación en este mes." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 pr-2">Colaborador</th>
                <th className="py-2 pr-2">Contrato</th>
                <th className="py-2 pr-2 text-right">Total</th>
                <th className="py-2 pr-2 text-right">Adelantos</th>
                <th className="py-2 pr-2 text-right">Retención 4ta</th>
                <th className="py-2 pr-2 text-right">Neto a pagar</th>
                <th className="py-2">Estado</th>
              </tr>
            </thead>
            <tbody>
              {d.cuentasPorPagar.map((c) => {
                const m = (v: number) => (c.moneda === "USD" ? `US$ ${v.toFixed(2)}` : soles(v));
                return (
                  <tr key={c.userId} className="border-b last:border-0">
                    <td className="py-2 pr-2">{c.nombre}</td>
                    <td className="py-2 pr-2">
                      {c.contratoLabel}
                      {c.moneda === "USD" ? " · USD" : ""}
                    </td>
                    <td className="py-2 pr-2 text-right">{m(c.total - c.adelantos)}</td>
                    <td className="py-2 pr-2 text-right">
                      {c.adelantos ? (
                        <>
                          {m(-c.adelantos)}{" "}
                          <span className="text-xs text-muted-foreground">(ya salió)</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2 pr-2 text-right">{c.retencion ? m(c.retencion) : "—"}</td>
                    <td className="py-2 pr-2 text-right font-semibold">{m(c.neto)}</td>
                    <td className="py-2">
                      {c.pagada ? (
                        <Badge variant="success">Pagada</Badge>
                      ) : c.puedePagar ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={pagar.isPending}
                          onClick={() => pagar.mutate(c.userId)}
                        >
                          {pagar.isPending && pagar.variables === c.userId && (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          )}
                          Marcar pagada
                        </Button>
                      ) : (
                        <Badge variant="secondary">Se crea al aprobar</Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-3">
        <Fila t="EsSalud del mes (cuenta por pagar a EsSalud)" v={<b>{soles(d.essalud)}</b>} />
        <Fila t="Retenciones 4ta (cuenta por pagar a SUNAT)" v={<b>{soles(d.retenciones)}</b>} />
        {d.faltantes.map((f) => (
          <Fila
            key={f.userId}
            t={`Faltante de caja de ${f.userName} (cuenta por cobrar)`}
            v={`${soles(f.monto)} · se descuenta en su liquidación`}
          />
        ))}
      </div>
      <Nota tono="blue" className="mt-3">
        Flujo de caja: estas salidas aparecen en su fecha de pago, no en el mes del costo. Los
        adelantos ya salieron en su fecha y solo se restan del pago.
      </Nota>
    </Seccion>
  );
}
