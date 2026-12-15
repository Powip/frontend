"use client";

import { useState } from "react";
import { toWhatsAppDigits } from "@/lib/phone";
import type { OfferChannel, OfferDiscount } from "@/lib/superadmin/types";
import { ofrecerAddOn } from "@/services/superadminActions";
import { Botones, Campo, CamposAccion, DialogoAccion, ErrorAccion, ESTILO_CAMPO, Nota } from "./ui";
import { useAccion } from "./useAccion";

// FEAT-37 T4-2 — «Ofrecer» un add-on a un cliente. Anota la oferta y, con los datos de contacto del dueño, deja abrir
// WhatsApp o el correo con el mensaje ya escrito. El descuento solo se anota: no se aplica en ningún cobro.

const CANALES: { value: OfferChannel; label: string }[] = [
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "EMAIL", label: "Email" },
  { value: "CALL", label: "Llamada" },
];

const DESCUENTOS: { value: OfferDiscount; label: string }[] = [
  { value: "NONE", label: "Sin descuento" },
  { value: "TEN_PCT_FIRST_MONTH", label: "10 % primer mes" },
  { value: "FIRST_MONTH_FREE", label: "Primer mes gratis" },
];

const LARGO_RESPONSABLE = 120;
const LARGO_MENSAJE = 1000;

const ESTILO_ENLACE = "rounded-lg bg-pc-primary px-3 py-1.5 text-[13px] font-semibold text-white";

/** El add-on que se ofrece: su nombre y su código del catálogo (null = no está en el catálogo, no se puede ofrecer). */
export interface AddOnOfrecido {
  label: string;
  code: string | null;
}

/** Lo que se registró: el enlace se arma con el canal y el mensaje de ese momento, no con lo que quede en el formulario. */
interface Registrada {
  channel: OfferChannel;
  message: string;
}

export function OfrecerDialog({
  empresa,
  companyId,
  userId,
  fila,
  telefono,
  email,
  onClose,
}: {
  empresa: string;
  companyId: string | null;
  userId: string;
  fila: AddOnOfrecido;
  telefono: string | null;
  email: string | null;
  onClose: () => void;
}) {
  const [canal, setCanal] = useState<OfferChannel>("WHATSAPP");
  const [responsable, setResponsable] = useState("");
  const [mensaje, setMensaje] = useState(`Hola, vimos que ${empresa} podría potenciarse con ${fila.label}. ¿Te muestro cómo funciona?`);
  const [descuento, setDescuento] = useState<OfferDiscount>("NONE");
  const [registrada, setRegistrada] = useState<Registrada | null>(null);

  const mensajeFinal = mensaje.trim();
  const valido = !!fila.code && !!mensajeFinal && mensajeFinal.length <= LARGO_MENSAJE;

  const { ejecutar, guardando, error, incierto } = useAccion(
    (requestId) =>
      ofrecerAddOn(userId, {
        requestId,
        companyId,
        addOnCode: fila.code ?? "",
        channel: canal,
        responsible: responsable.trim() || null,
        message: mensajeFinal,
        discount: descuento,
      }),
    "Oferta registrada",
  );

  const registrar = async () => {
    if (await ejecutar()) setRegistrada({ channel: canal, message: mensajeFinal });
  };

  if (registrada) {
    // Con código de país («+56…») se respeta; un celular peruano de 9 dígitos recibe el 51.
    const digitos = toWhatsAppDigits(telefono);
    const correo = email?.trim() ?? "";
    return (
      <DialogoAccion titulo={`Ofrecer: ${fila.label}`} descripcion={`A: ${empresa}`} guardando={false} onClose={onClose}>
        <Nota>Oferta registrada</Nota>
        <div className="flex gap-2">
          {registrada.channel === "WHATSAPP" && digitos && (
            <a
              href={`https://wa.me/${digitos}?text=${encodeURIComponent(registrada.message)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={ESTILO_ENLACE}
            >
              Abrir WhatsApp
            </a>
          )}
          {registrada.channel === "EMAIL" && correo && (
            <a
              href={`mailto:${correo}?subject=${encodeURIComponent(`Powip: ${fila.label}`)}&body=${encodeURIComponent(registrada.message)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={ESTILO_ENLACE}
            >
              Abrir correo
            </a>
          )}
        </div>
        <Botones onClose={onClose} guardando={false} />
      </DialogoAccion>
    );
  }

  return (
    <DialogoAccion
      titulo={`Ofrecer: ${fila.label}`}
      descripcion="Se anota la oferta y después abrís el mensaje ya escrito."
      guardando={guardando}
      onClose={onClose}
    >
      <Nota>{`A: ${empresa} · Oportunidad: ${fila.label}`}</Nota>
      <CamposAccion bloqueado={incierto}>
        <Campo id="ofrecer-canal" label="Canal">
          <select id="ofrecer-canal" value={canal} onChange={(e) => setCanal(e.target.value as OfferChannel)} className={ESTILO_CAMPO}>
            {CANALES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="ofrecer-responsable" label="Responsable">
          <input
            id="ofrecer-responsable"
            type="text"
            maxLength={LARGO_RESPONSABLE}
            placeholder="Opcional"
            value={responsable}
            onChange={(e) => setResponsable(e.target.value)}
            className={ESTILO_CAMPO}
          />
        </Campo>
        <Campo id="ofrecer-mensaje" label="Mensaje">
          <textarea
            id="ofrecer-mensaje"
            rows={4}
            maxLength={LARGO_MENSAJE}
            value={mensaje}
            onChange={(e) => setMensaje(e.target.value)}
            className="w-full rounded-lg border border-pc-border bg-pc-card px-3 py-2 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-pc-primary"
          />
        </Campo>
        <Campo id="ofrecer-descuento" label="Descuento">
          <select
            id="ofrecer-descuento"
            value={descuento}
            onChange={(e) => setDescuento(e.target.value as OfferDiscount)}
            className={ESTILO_CAMPO}
          >
            {DESCUENTOS.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </Campo>
        <Nota>El descuento se aplica a mano al cobrar</Nota>
      </CamposAccion>
      <ErrorAccion error={error} />
      <Botones onClose={onClose} onConfirm={() => void registrar()} guardando={guardando} deshabilitado={!valido} confirmar="Registrar oferta" />
    </DialogoAccion>
  );
}
