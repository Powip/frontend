"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { useUnitEconomicsInputs, useUsersSummary } from "@/hooks/useSuperadminData";
import { diaCorto, hoyLima, horaLima, limaMonth, monthLabel, previousMonth } from "@/lib/superadmin/fechas";
import { fullName } from "@/lib/superadmin/model";
import type { UnitEconomicsInputs, UnitEconomicsValues } from "@/lib/superadmin/types";
import { parseMonto, parsePorcentaje } from "@/lib/superadmin/unitEconomics";
import { getUnitEconomicsInputs, guardarSupuestos } from "@/services/superadminUnitEconomics";
import { Campo, CamposAccion, ErrorAccion, ESTILO_CAMPO, Nota } from "./acciones/ui";
import { useAccion } from "./acciones/useAccion";
import { Bloque } from "./ui";

// FEAT-37 T4-1 — Configuración del superadmin (tanda-4-diseno §6.3). Por ahora una sola tarjeta: los supuestos de
// Unit Economics de un mes y la inversión en publicidad de ese mes. Un campo vacío es «no cargado» (null), nunca 0;
// un 0 escrito es un 0.

const FORMATO_MES = /^\d{4}-(0[1-9]|1[0-2])$/;
/** El mes en curso y los 23 anteriores. */
const MESES_EN_SELECTOR = 24;

type ClaveValor = keyof UnitEconomicsValues;

const CAMPOS_COSTO: { clave: ClaveValor; label: string }[] = [
  { clave: "infraPerClient", label: "Infraestructura / servidor" },
  { clave: "supportPerClient", label: "Soporte" },
  { clave: "courierOpsPerClient", label: "Operación Courier (por cliente con el add-on)" },
  { clave: "sunatOpsPerClient", label: "Operación SUNAT (por cliente con el add-on)" },
];
const CAMPO_PASARELA = { clave: "gatewayPct" as ClaveValor, label: "Pasarela (Flow), % del cobro" };

const CLAVES: ClaveValor[] = ["infraPerClient", "supportPerClient", "courierOpsPerClient", "sunatOpsPerClient", "gatewayPct"];

const claseControl =
  "rounded-lg border border-pc-border bg-pc-card px-2.5 py-1.5 text-[12.5px] text-pc-text outline-none focus-visible:ring-2 focus-visible:ring-pc-primary";

type TextosValores = Record<ClaveValor, string>;

const enTexto = (n: number | null | undefined): string => (typeof n === "number" && Number.isFinite(n) ? String(n) : "");

function textosDe(v: UnitEconomicsValues | null): TextosValores {
  return Object.fromEntries(CLAVES.map((clave) => [clave, enTexto(v?.[clave])])) as TextosValores;
}

function textosInversion(data: UnitEconomicsInputs): Record<string, string> {
  const cargado = new Map(data.adSpend.map((fila) => [fila.channel, fila.amount]));
  return Object.fromEntries(data.channels.map((canal) => [canal.code, enTexto(cargado.get(canal.code))]));
}

interface Lectura {
  valores: UnitEconomicsValues;
  adSpend: Record<string, number | null>;
  /** Por campo: la clave del supuesto o `ad:{canal}`. */
  errores: Record<string, string>;
}

function leerFormulario(textos: TextosValores, inversion: Record<string, string>, canales: UnitEconomicsInputs["channels"]): Lectura {
  const errores: Record<string, string> = {};
  const valores = {} as UnitEconomicsValues;
  for (const clave of CLAVES) {
    const leido = clave === "gatewayPct" ? parsePorcentaje(textos[clave]) : parseMonto(textos[clave]);
    valores[clave] = leido.valor;
    if (leido.error) errores[clave] = leido.error;
  }
  const adSpend: Record<string, number | null> = {};
  for (const canal of canales) {
    const leido = parseMonto(inversion[canal.code] ?? "");
    adSpend[canal.code] = leido.valor;
    if (leido.error) errores[`ad:${canal.code}`] = leido.error;
  }
  return { valores, adSpend, errores };
}

function CampoNumero({
  id,
  label,
  valor,
  placeholder,
  error,
  onChange,
}: {
  id: string;
  label: string;
  valor: string;
  placeholder?: string;
  error?: string;
  onChange: (valor: string) => void;
}) {
  return (
    <Campo id={id} label={label}>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        value={valor}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={ESTILO_CAMPO}
      />
      {error && (
        <p id={`${id}-error`} className="text-[12px] text-red-700">
          {error}
        </p>
      )}
    </Campo>
  );
}

function UltimaEdicion({ data }: { data: UnitEconomicsInputs }) {
  const usuarios = useUsersSummary();
  if (!data.values || !data.updatedAt) return null;
  const quien = usuarios.data?.find((u) => u.id === data.updatedBy);
  const nombre = quien ? fullName(quien) : "un superadmin";
  const cuando = `${diaCorto(data.updatedAt, true)} ${horaLima(new Date(data.updatedAt))}`;
  return <p className="text-[12px] text-pc-text-muted">{`Última edición: ${nombre} el ${cuando}`}</p>;
}

interface AvisoCopia {
  tono: "neutro" | "warn";
  texto: string;
}

function Formulario({
  mes,
  data,
  onGuardado,
}: {
  mes: string;
  data: UnitEconomicsInputs;
  onGuardado: (guardado: UnitEconomicsInputs) => void;
}) {
  const [textos, setTextos] = useState<TextosValores>(() => textosDe(data.values));
  const [inversion, setInversion] = useState<Record<string, string>>(() => textosInversion(data));
  const [intento, setIntento] = useState(false);
  const [copiando, setCopiando] = useState(false);
  const [avisoCopia, setAvisoCopia] = useState<AvisoCopia | null>(null);

  const lectura = leerFormulario(textos, inversion, data.channels);
  const errorDe = (clave: string) => (intento ? lectura.errores[clave] : undefined);
  // El mes sin fila propia usa los de un mes anterior: se muestran como ayuda, no como valor.
  const hereda = data.values === null && data.inheritedFrom !== null;
  const ayuda = (clave: ClaveValor) => (hereda ? enTexto(data.inherited?.[clave]) || undefined : undefined);
  // En un mes que hereda, cargar de 1 a 4 de los cinco supuestos crea la fila del mes con los vacíos sin cargar (con
  // ninguno, el mes sigue heredando y solo se guarda la inversión). Se avisa; igual se puede guardar.
  const cargados = CLAVES.filter((clave) => textos[clave].trim() !== "").length;
  const incompletos = hereda && cargados > 0 && cargados < CLAVES.length;

  const { ejecutar, guardando, error, incierto } = useAccion(
    (requestId) => guardarSupuestos(mes, { requestId, ...lectura.valores, adSpend: lectura.adSpend }),
    `Supuestos de ${monthLabel(mes)} guardados`,
  );

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    setIntento(true);
    if (Object.keys(lectura.errores).length > 0) return;
    const guardado = await ejecutar();
    if (guardado) onGuardado(guardado);
  };

  // Llena los cinco supuestos con los del mes anterior (o los que ese mes heredó). La inversión no se copia.
  const copiar = async () => {
    const anterior = previousMonth(mes);
    setCopiando(true);
    setAvisoCopia(null);
    try {
      const origen = await getUnitEconomicsInputs(anterior);
      const fuente = origen.values ?? origen.inherited;
      if (!fuente) {
        setAvisoCopia({ tono: "warn", texto: `No hay supuestos para copiar de ${monthLabel(anterior)}` });
        return;
      }
      setTextos(textosDe(fuente));
      const deMes = origen.values ? anterior : (origen.inheritedFrom ?? anterior);
      setAvisoCopia({ tono: "neutro", texto: `Se copiaron los supuestos de ${monthLabel(deMes)}: revisalos y guardá` });
    } catch {
      setAvisoCopia({ tono: "warn", texto: `No se pudo leer ${monthLabel(anterior)}. Probá de nuevo` });
    } finally {
      setCopiando(false);
    }
  };

  const campoValor = ({ clave, label }: { clave: ClaveValor; label: string }) => (
    <CampoNumero
      key={clave}
      id={`ue-${clave}`}
      label={label}
      valor={textos[clave]}
      placeholder={ayuda(clave)}
      error={errorDe(clave)}
      onChange={(valor) => setTextos((previo) => ({ ...previo, [clave]: valor }))}
    />
  );

  return (
    <form onSubmit={(e) => void guardar(e)} noValidate className="space-y-4 text-[13px]">
      {hereda && data.inheritedFrom && (
        <Nota>
          {`Si solo cargás la inversión, el mes sigue usando los supuestos de ${monthLabel(data.inheritedFrom)}. Si cargás algún supuesto, el mes pasa a tener los suyos y los vacíos quedan sin cargar: usá "Copiar del mes anterior" y cambiá lo que haga falta.`}
        </Nota>
      )}
      <UltimaEdicion data={data} />
      <CamposAccion bloqueado={incierto || guardando}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <button
            type="button"
            onClick={() => void copiar()}
            disabled={copiando}
            className="rounded-lg border border-pc-border px-3 py-1.5 text-[13px] font-semibold disabled:opacity-50"
          >
            {copiando ? "Copiando…" : "Copiar del mes anterior"}
          </button>
          <span className="text-[12px] text-pc-text-muted">La inversión en publicidad no se copia: es un gasto real de cada mes</span>
        </div>
        {avisoCopia && <Nota tono={avisoCopia.tono}>{avisoCopia.texto}</Nota>}

        <fieldset className="m-0 min-w-0 space-y-3 border-0 p-0">
          <legend className="mb-1 font-semibold text-pc-text">Costos por cliente, por mes (S/)</legend>
          <div className="grid gap-3 sm:grid-cols-2">{CAMPOS_COSTO.map(campoValor)}</div>
        </fieldset>

        <div className="sm:max-w-[calc(50%-0.375rem)]">{campoValor(CAMPO_PASARELA)}</div>

        <fieldset className="m-0 min-w-0 space-y-3 border-0 p-0">
          <legend className="mb-1 font-semibold text-pc-text">Inversión en publicidad del mes</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {data.channels.map((canal) => (
              <CampoNumero
                key={canal.code}
                id={`ue-ad-${canal.code}`}
                label={canal.label}
                valor={inversion[canal.code] ?? ""}
                error={errorDe(`ad:${canal.code}`)}
                onChange={(valor) => setInversion((previo) => ({ ...previo, [canal.code]: valor }))}
              />
            ))}
          </div>
        </fieldset>
      </CamposAccion>

      <ErrorAccion error={error} />
      <div className="flex flex-wrap items-center justify-end gap-3">
        {incompletos && (
          <div className="min-w-0 flex-1 basis-60">
            <Nota tono="warn">
              Vas a guardar supuestos incompletos: los vacíos quedan sin cargar y este mes no va a mostrar costo de servir ni margen.
            </Nota>
          </div>
        )}
        <button
          type="submit"
          disabled={guardando || copiando}
          className="rounded-lg bg-pc-primary px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50"
        >
          {guardando ? "Guardando…" : "Guardar"}
        </button>
      </div>
    </form>
  );
}

/**
 * Los supuestos de un mes. Cada guardado necesita su propio requestId (con el mismo, el servidor devuelve lo ya
 * guardado sin aplicar lo nuevo): después de guardar, el formulario se vuelve a montar con lo que respondió el
 * servidor y useAccion estrena uno. Cambiar de mes también: esta pieza se monta con `key={mes}`.
 */
function SupuestosDelMes({ mes }: { mes: string }) {
  const query = useUnitEconomicsInputs(mes);
  const [guardado, setGuardado] = useState<{ vez: number; data: UnitEconomicsInputs } | null>(null);
  // Un error de fondo (la relectura que dispara useAccion tras una falla incierta, con la red caída) deja `isError`
  // con los datos puestos: no se tapa el formulario, que perdería lo escrito, el bloqueo, el aviso y el requestId.
  const visto = {
    data: query.data,
    isPending: query.isPending,
    isError: query.isError && query.data === undefined,
    isFetching: query.isFetching,
    error: query.error,
    refetch: query.refetch,
  };
  return (
    <Bloque query={visto} nombre="los supuestos" variante="tabla">
      {(cargado) => (
        <Formulario
          key={`${mes}:${guardado?.vez ?? 0}`}
          mes={mes}
          data={guardado?.data ?? cargado}
          onGuardado={(data) => setGuardado((previo) => ({ vez: (previo?.vez ?? 0) + 1, data }))}
        />
      )}
    </Bloque>
  );
}

function mesesDelSelector(mesActual: string, elegido: string): string[] {
  const meses = [mesActual];
  while (meses.length < MESES_EN_SELECTOR) meses.push(previousMonth(meses[meses.length - 1]));
  return meses.includes(elegido) ? meses : [...meses, elegido].sort().reverse();
}

export function ConfiguracionView({ now }: { now?: Date } = {}) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname() ?? "/superadmin/configuracion";

  const mesActual = limaMonth(hoyLima(now ?? new Date()));
  const mesUrl = params?.get("mes") ?? null;
  // Un mes mal escrito o posterior al mes en curso (el servidor no lo acepta) se ignora.
  const mes = mesUrl && FORMATO_MES.test(mesUrl) && mesUrl <= mesActual ? mesUrl : mesActual;

  const cambiarMes = (nuevo: string) => {
    const siguiente = new URLSearchParams(params?.toString() ?? "");
    siguiente.set("mes", nuevo);
    router.replace(`${pathname}?${siguiente.toString()}`, { scroll: false });
  };

  return (
    <div className="space-y-5">
      <h2 className="text-base font-bold text-pc-text">Configuración</h2>
      <section
        aria-label="Supuestos de Unit Economics"
        className="min-w-0 rounded-2xl border border-pc-border bg-pc-card p-4 shadow-[0_1px_2px_rgba(16,32,42,0.04)] sm:p-5"
      >
        <header className="mb-4 flex flex-wrap items-start gap-2">
          <div className="min-w-[min(100%,14rem)] flex-1">
            <h3 className="text-sm font-semibold text-pc-text">Supuestos de Unit Economics</h3>
            <p className="mt-0.5 text-xs text-pc-text-muted">Un campo vacío es «no cargado»; un 0 es un 0.</p>
          </div>
          <label className="flex items-center gap-2 text-[12.5px] text-pc-text-muted">
            Mes
            <select value={mes} onChange={(e) => cambiarMes(e.target.value)} className={claseControl}>
              {mesesDelSelector(mesActual, mes).map((m) => (
                <option key={m} value={m}>
                  {m === mesActual ? `${monthLabel(m)} (en curso)` : monthLabel(m)}
                </option>
              ))}
            </select>
          </label>
        </header>
        <SupuestosDelMes key={mes} mes={mes} />
      </section>
    </div>
  );
}
