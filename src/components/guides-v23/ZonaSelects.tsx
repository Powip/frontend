import { quotationDepartments, type QuotationLocation } from "@/components/quotations/quotationLocations";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Departamento, provincia y distrito. Cambiar uno limpia los que dependen de él. */
export function ZonaSelects({ id, zona, onCambio, distrito = "Distrito correcto" }: { id: string; zona: QuotationLocation; onCambio: (z: QuotationLocation) => void; distrito?: string }) {
  const departamento = quotationDepartments.find((d) => d.name === zona.department);
  const provincia = departamento?.provinces.find((p) => p.name === zona.province);
  const campo = (clave: string, etiqueta: string, valor: string, opciones: string[], cambiar: (v: string) => void) => (
    <div className="space-y-1">
      <Label htmlFor={`${id}-${clave}`}>{etiqueta}</Label>
      <Select value={valor} onValueChange={cambiar} disabled={!opciones.length}>
        <SelectTrigger id={`${id}-${clave}`}><SelectValue placeholder="Elegir" /></SelectTrigger>
        <SelectContent>{opciones.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {campo("dep", "Departamento", zona.department, quotationDepartments.map((d) => d.name), (v) => onCambio({ department: v, province: "", district: "" }))}
      {campo("prov", "Provincia", zona.province, departamento?.provinces.map((p) => p.name) ?? [], (v) => onCambio({ ...zona, province: v, district: "" }))}
      {campo("dist", distrito, zona.district, provincia?.districts ?? [], (v) => onCambio({ ...zona, district: v }))}
    </div>
  );
}
