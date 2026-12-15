/**
 * FEAT-37 T6 — gráficos SVG propios del superadmin, con la geometría del mockup (`sparkline`, `donut`, `gaugeSvg`,
 * `embudoCard` de `powip_superadmin_mockup.html`). Los colores son variables `--sa-*` (que cambian solas en el tema
 * oscuro) y cada gráfico es una imagen con su etiqueta. Los números llegan hechos: acá solo se dibujan.
 */

import { useId } from "react";

/** Un número que sirve para dibujar: lo que no es finito cuenta como 0. */
const finito = (n: number): number => (Number.isFinite(n) ? n : 0);

/** Línea de tendencia con área degradada y punto final (`sparkline` del mockup). Con menos de 2 datos no dibuja la línea. */
export function Sparkline({
  datos,
  color = "var(--sa-primary)",
  alto = 70,
  etiqueta,
}: {
  datos: number[];
  color?: string;
  alto?: number;
  etiqueta: string;
}) {
  // El id del degradado, único por gráfico y sin los «:» que `useId` trae (no sirven dentro de `url(#…)`).
  const gid = `sa-g${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const w = 260;
  const h = alto;
  const valores = datos.map(finito);
  const dibuja = valores.length >= 2;
  let puntos: [number, number][] = [];
  if (dibuja) {
    const mn = Math.min(...valores);
    const mx = Math.max(...valores);
    const rango = mx - mn || 1;
    puntos = valores.map((v, i) => [(i / (valores.length - 1)) * w, h - ((v - mn) / rango) * (h - 10) - 5]);
  }
  const linea = puntos.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const ultimo = puntos[puntos.length - 1];
  return (
    <svg role="img" aria-label={etiqueta} viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none">
      {dibuja && ultimo && (
        <>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity=".22" />
              <stop offset="1" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <polygon points={`0,${h} ${linea} ${w},${h}`} fill={`url(#${gid})`} />
          <polyline points={linea} fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx={ultimo[0].toFixed(1)} cy={ultimo[1].toFixed(1)} r="3.5" fill={color} />
        </>
      )}
    </svg>
  );
}

const R_DONA = 42;
const C_DONA = 2 * Math.PI * R_DONA;

/** Anillo con un tramo por segmento y un texto al centro (`donut` del mockup). Con total 0 dibuja el aro gris. */
export function Dona({
  segmentos,
  centro,
  etiqueta,
  pieCentro = "Total",
}: {
  segmentos: { valor: number; color: string; etiqueta: string }[];
  centro: string;
  etiqueta: string;
  /** Lo que dice debajo del número del centro; «Total» salvo que el centro no sea la suma de los segmentos. */
  pieCentro?: string;
}) {
  const tramos = segmentos.map((s) => ({ ...s, valor: Math.max(0, finito(s.valor)) }));
  const total = tramos.reduce((suma, s) => suma + s.valor, 0);
  let acumulado = 0;
  return (
    <svg role="img" aria-label={etiqueta} width="120" height="120" viewBox="0 0 120 120">
      {total === 0 ? (
        <circle r={R_DONA} cx="60" cy="60" fill="none" stroke="var(--sa-border)" strokeWidth="16" />
      ) : (
        tramos
          .filter((s) => s.valor > 0)
          .map((s) => {
            const trazo = (s.valor / total) * C_DONA;
            const desplazamiento = -acumulado;
            acumulado += trazo;
            return (
              <circle
                key={`${s.etiqueta}-${s.color}`}
                r={R_DONA}
                cx="60"
                cy="60"
                fill="none"
                stroke={s.color}
                strokeWidth="16"
                strokeDasharray={`${trazo.toFixed(1)} ${(C_DONA - trazo).toFixed(1)}`}
                strokeDashoffset={desplazamiento.toFixed(1)}
                transform="rotate(-90 60 60)"
              />
            );
          })
      )}
      <text x="60" y="58" textAnchor="middle" fontSize="16" fontWeight="800" fill="var(--sa-ink)">
        {centro}
      </text>
      <text x="60" y="73" textAnchor="middle" fontSize="11" fill="var(--sa-muted)">
        {pieCentro}
      </text>
    </svg>
  );
}

const R_MEDIDOR = 46;
const C_MEDIDOR = Math.PI * R_MEDIDOR;
const ARCO = "M8 56 A46 46 0 0 1 100 56";

/** Medio aro con el porcentaje debajo (`gaugeSvg` del mockup). `valor` va de 0 a 100: lo que se pase de ahí se topa. */
export function Medidor({
  valor,
  etiqueta,
  color = "var(--sa-primary)",
}: {
  valor: number;
  etiqueta: string;
  /** El color del arco; por defecto el primario. */
  color?: string;
}) {
  const pct = Math.round(Math.min(100, Math.max(0, finito(valor))));
  return (
    <div className="flex flex-col items-center justify-center py-1.5">
      <svg role="img" aria-label={etiqueta} width="108" height="62" viewBox="0 0 108 62">
        <path d={ARCO} fill="none" stroke="var(--sa-border)" strokeWidth="10" strokeLinecap="round" />
        <path
          d={ARCO}
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${((pct / 100) * C_MEDIDOR).toFixed(1)} ${C_MEDIDOR.toFixed(1)}`}
        />
      </svg>
      <p className="-mt-2 text-[28px] font-extrabold leading-tight text-pc-text">{pct}%</p>
    </div>
  );
}

/** Colores de los pasos del mockup (`embudoCard`), del primero al último. */
const COLORES_EMBUDO = ["var(--sa-primary)", "#049293", "var(--sa-blue)", "var(--sa-green)", "#3FB984", "var(--sa-amber)", "#EF7C3A"];

/** Barras que se angostan paso a paso (`.funnel`/`.fstep` del mockup), cada una con su etiqueta y su valor. */
export function Embudo({ pasos }: { pasos: { etiqueta: string; valor: number; color?: string }[] }) {
  return (
    <ol className="flex flex-col gap-1.5">
      {pasos.map((paso, i) => (
        <li
          key={`${i}-${paso.etiqueta}`}
          className="flex items-center rounded-lg px-3.5 py-2.5 text-[12.5px] font-bold text-white"
          style={{
            width: `${Math.max(40, 100 - i * 7)}%`,
            background: paso.color ?? COLORES_EMBUDO[i % COLORES_EMBUDO.length],
          }}
        >
          <span className="flex-1">{paso.etiqueta}</span>
          <span className="text-[15px] font-extrabold tabular-nums">{finito(paso.valor).toLocaleString("es-PE")}</span>
        </li>
      ))}
    </ol>
  );
}
