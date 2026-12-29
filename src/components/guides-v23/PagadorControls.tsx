import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { soles } from "@/components/modals/guideCostForm";
import { isShalomCourier } from "@/utils/courierNormalizer";
import { PAGADOR_LABEL, type FletePaga, type PagadorFila } from "./pagador";

const OPCIONES: FletePaga[] = ["negocio", "cliente"];

interface PagadorBarProps {
  total: number;
  marcados: number;
  disabled?: boolean;
  /** Motivo por el que «Cliente» no se puede elegir aquí. */
  sinCliente?: string;
  onAplicar: (paga: FletePaga) => void;
}

/** «¿Quién paga el flete?» para varios pedidos: sin marcar se aplica a todos. */
export function PagadorBar({ total, marcados, disabled, sinCliente, onAplicar }: PagadorBarProps) {
  const cuantos = marcados || total;
  return (
    <div
      role="group"
      aria-label="¿Quién paga el flete? Varios pedidos"
      className="mx-3 my-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-primary/5 px-3.5 py-2.5 text-sm"
    >
      <div className="min-w-0 flex-1 basis-72">
        <p className="font-semibold">¿Quién paga el flete?</p>
        <p className="text-xs text-muted-foreground">Viene de la venta. Operaciones puede cambiarlo antes de registrar.</p>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {marcados
            ? `Se aplica a ${marcados === 1 ? "1 pedido marcado" : `${marcados} pedidos marcados`}.`
            : `Sin marcar se aplica a los ${total}. Marca algunos para cambiar solo esos.`}
        </p>
      </div>
      {OPCIONES.map((paga) => (
        <Button
          key={paga}
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || cuantos === 0 || (paga === "cliente" && !!sinCliente)}
          title={paga === "cliente" ? sinCliente : undefined}
          onClick={() => onAplicar(paga)}
        >
          {PAGADOR_LABEL[paga]} ({cuantos})
        </Button>
      ))}
      {sinCliente && <p className="basis-full text-xs text-muted-foreground">{sinCliente}</p>}
    </div>
  );
}

interface SegmentoProps<T extends string> {
  label: string;
  value: T | null;
  options: { value: T; label: string; disabled?: boolean; title?: string }[];
  disabled?: boolean;
  onChange: (value: T) => void;
}

export function Segmento<T extends string>({ label, value, options, disabled, onChange }: SegmentoProps<T>) {
  return (
    <div role="group" aria-label={label} className="inline-grid min-w-[170px] grid-cols-2 overflow-hidden rounded-md border">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          disabled={disabled || option.disabled}
          title={option.title}
          onClick={() => onChange(option.value)}
          className={`min-h-9 px-2.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 ${
            value === option.value ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function PagadorSelector({ orderNumber, value, disabled, sinCliente, onChange }: { orderNumber: string; value: FletePaga; disabled?: boolean; sinCliente?: string; onChange: (paga: FletePaga) => void }) {
  return (
    <Segmento
      label={`Quién paga el flete de ${orderNumber}`}
      value={value}
      disabled={disabled}
      options={OPCIONES.map((paga) => ({
        value: paga,
        label: PAGADOR_LABEL[paga],
        ...(paga === "cliente" && sinCliente && { disabled: true, title: sinCliente }),
      }))}
      onChange={onChange}
    />
  );
}

export function AvisoGuia({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="status"
      className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
    >
      {children}
    </div>
  );
}

/** A quién le paga el flete el cliente que recoge en agencia. */
export const agenciaDe = (courier: string | null, conAgencia: boolean): string =>
  isShalomCourier(courier) ? "Shalom" : conAgencia && courier ? courier : "la agencia";

/** «Venta: Cobrar envío S/ 10.00»: cómo se le ofreció el envío al cliente. */
export function ventaLabel(sale: { fletePaga?: FletePaga | null; chargedCents: number } | undefined): string {
  if (!sale) return "";
  const monto = sale.chargedCents > 0 ? ` ${soles(sale.chargedCents)}` : "";
  if (sale.fletePaga === "cliente") return `Venta: Cliente paga al recibir${monto}`;
  if (sale.chargedCents > 0) return `Venta: Cobrar envío${monto}`;
  return sale.fletePaga === "negocio" ? "Venta: Envío gratis" : "Venta: sin definir";
}

interface EnvioCobradoProps {
  orderNumber: string;
  fila: PagadorFila;
  tarifaCents: number | null;
  disabled?: boolean;
  onChange: (envio: string) => void;
}

/** «Envío cobrado al cliente» editable, con la diferencia contra la tarifa del courier (§10.3). */
export function EnvioCobrado({ orderNumber, fila, tarifaCents, disabled, onChange }: EnvioCobradoProps) {
  const { error } = fila;
  const diferencia = tarifaCents === null ? null : fila.envioCents - tarifaCents;
  const puedeIgualar = tarifaCents !== null && tarifaCents > 0 && diferencia !== 0 && (fila.envioCents > 0 || fila.paga === "cliente");
  return (
    <div className="flex flex-col items-end gap-0.5">
      <Input
        aria-label={`Envío cobrado al cliente en ${orderNumber}`}
        inputMode="decimal"
        className="h-8 w-28 text-right text-xs"
        value={fila.envioTexto}
        aria-invalid={Boolean(error)}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
      {error ? (
        <span className="text-xs text-destructive">{error}</span>
      ) : diferencia === null || fila.envioCents === 0 ? null : diferencia === 0 ? (
        <span className="text-xs text-muted-foreground">Igual al courier</span>
      ) : (
        <span className={`text-xs ${diferencia < 0 ? "text-red-600" : "text-green-700 dark:text-green-400"}`}>
          {diferencia < 0 ? "Asumes" : "Te quedan"} {soles(Math.abs(diferencia))}
        </span>
      )}
      {puedeIgualar && !disabled && (
        <button type="button" className="text-xs font-medium text-primary underline-offset-2 hover:underline" onClick={() => onChange((tarifaCents / 100).toFixed(2))}>
          Cobrar {soles(tarifaCents)}
        </button>
      )}
    </div>
  );
}
