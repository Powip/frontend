import { quotationDepartments, quotationLocation } from "@/components/quotations/quotationLocations";
import type { DatosCliente, FichaCod } from "@/services/codService";
import { CodCampo, Seccion } from "./CodCampo";

/** El celular como se escribe acá: sin el 51. */
export const celular = (telefono: string | null) => (telefono ?? "").replace(/\D/g, "").replace(/^51(?=9\d{8}$)/, "");

export function CodFichaDatos({ ficha, editable, lista, onBorrador, onGuardar }: {
  ficha: FichaCod; editable: boolean; lista?: boolean;
  onBorrador: (etiqueta: string, pendiente: boolean) => void; onGuardar: (etiqueta: string, datos: DatosCliente) => Promise<void>;
}) {
  const c = ficha.cliente;
  const lugar = quotationLocation({ department: c.departamento ?? "", province: c.provincia ?? "" });
  const provincias = quotationDepartments.find((d) => d.name === lugar.department)?.provinces;
  const distritos = provincias?.find((p) => p.name === lugar.province)?.districts;
  const campo = (etiqueta: string, clave: keyof DatosCliente, valor = c[clave] ?? "") => ({
    etiqueta, valor, disabled: !editable, autoComplete: "off", onBorrador, onGuardar: (texto: string) => onGuardar(etiqueta, { [clave]: texto }),
  });
  const falta = (mensaje: string) => (texto: string) => (texto ? null : mensaje);
  return (
    <Seccion titulo="1 · Cliente y entrega" lista={lista} grilla ayuda="Confirma por teléfono o WhatsApp">
      <CodCampo {...campo("Nombre", "nombre")} ancho="span2" maxLength={120} error={falta("Falta el nombre")} />
      <CodCampo {...campo("Teléfono", "telefono", celular(c.telefono))} placeholder="9 dígitos" inputMode="numeric" maxLength={20} limpiar={celular}
        error={(t) => (/^9\d{8}$/.test(t) ? null : "Debe tener 9 dígitos y empezar en 9")} />
      <CodCampo {...campo("DNI", "dni")} placeholder="8 dígitos" inputMode="numeric" maxLength={12} limpiar={(t) => t.replace(/\D/g, "")} error={(t) => (/^\d{8}$/.test(t) ? null : "Ingresa 8 dígitos")} />
      <CodCampo {...campo("Departamento", "departamento")} opciones={quotationDepartments.map((d) => d.name)} error={falta("Falta el departamento")} />
      <CodCampo {...campo("Provincia", "provincia")} opciones={provincias?.map((p) => p.name)} error={falta("Falta la provincia")} />
      <CodCampo {...campo("Distrito", "distrito")} opciones={distritos} placeholder="Ej.: Wanchaq" error={falta("Falta el distrito")} />
      <CodCampo {...campo("Dirección", "direccion")} ancho="span2" maxLength={150} error={ficha.envio.metodo === "domicilio" ? falta("Falta la dirección") : undefined} />
      <CodCampo {...campo("Referencia", "referencia")} opcional={!ficha.checklist.faltan.some((f) => f.etiqueta === "Referencia")} ancho="span3" maxLength={150} placeholder="Ej.: frente al colegio San Martín" />
    </Seccion>
  );
}
