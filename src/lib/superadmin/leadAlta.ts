// FEAT-37 E2 (F8) — «Dar de alta» del CRM. Dos cosas: qué datos del lead se le pasan al alta completa y qué se le
// escribe al lead cuando el alta terminó. Lo segundo es, tal cual, lo que hacía `LeadActivationFlow` (que sigue en
// el repo sin uso hasta la limpieza): mismas rutas de `/api/superadmin/*`, mismos cuerpos, mismo orden.
import type { PrefillAlta } from "@/app/superadmin/_components/acciones/AltaDialog";

// Un lead del CRM (o una activación con su lead adentro): el CRM viejo no tiene tipos y las dos formas llegan así.
export type LeadCrm = any;

const texto = (valor: unknown): string | undefined => {
  if (typeof valor !== "string") return undefined;
  const limpio = valor.trim();
  return limpio === "" ? undefined : limpio;
};

/** El CRM guarda un solo nombre de contacto: la primera palabra es el nombre y el resto el apellido. */
function partirNombre(completo: string | undefined): { nombre?: string; apellido?: string } {
  if (!completo) return {};
  const [nombre, ...resto] = completo.split(/\s+/);
  return { nombre, apellido: resto.length ? resto.join(" ") : undefined };
}

/**
 * Lo que el lead ya sabe, para el alta: correo, nombre, teléfono y empresa. Lo que no tiene queda sin definir (no
 * vacío: el diálogo busca con el primer dato que exista). El documento no es del CRM y el resto del lead (plan de
 * interés, pedidos por día) no tiene dónde ir en el alta, así que no se pasa.
 */
export function prefillDeLead(lead: LeadCrm): PrefillAlta {
  const { nombre, apellido } = partirNombre(texto(lead?.contact_name) ?? texto(lead?.lead?.contact_name));
  return {
    email: texto(lead?.email) ?? texto(lead?.lead?.email),
    nombre,
    apellido,
    telefono: texto(lead?.phone_whatsapp) ?? texto(lead?.lead?.phone_whatsapp),
    empresa: texto(lead?.business_name) ?? texto(lead?.lead?.business_name),
  };
}

/**
 * Lo que se le escribe al lead después de un alta exitosa, igual que antes:
 * 1. Los pasos iniciales de onboarding de la empresa (`POST /businesses/:id/onboarding`). Si falla, solo se anota
 *    en la consola: no corta nada.
 * 2. La activación pasa a `alta_completa` (`PATCH /leads/activations/:id`; el servidor crea el registro de
 *    postventa y la actividad). Si falla, se lanza el error.
 * 3. El lead pasa a `cerrado` y queda con su empresa (`PATCH /leads/:id`). Si falla, solo avisa en la consola.
 * Sin token no se actualiza el estado del lead (como antes). El id de la activación es el de la fila que se recibe
 * y el del lead es `lead.lead.id`, `lead.lead_id` o el de la fila (la misma regla de siempre).
 */
export async function actualizarLeadTrasAlta({
  lead,
  businessId,
  token,
}: {
  lead: LeadCrm;
  businessId: string;
  token?: string;
}): Promise<void> {
  try {
    const res = await fetch(`/api/superadmin/businesses/${businessId}/onboarding`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) console.error("[LeadAlta] No se pudo crear el onboarding:", res.status);
  } catch (err) {
    console.error("[LeadAlta] No se pudo crear el onboarding:", err);
  }

  if (!token) return;
  const activationId = lead.id;
  const leadId = lead.lead?.id || lead.lead_id || lead.id;

  const activationRes = await fetch(`/api/superadmin/leads/activations/${activationId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      activation_status: "alta_completa",
      activation_date: new Date().toISOString(),
      business_id: businessId,
    }),
  });
  if (!activationRes.ok) {
    const err = await activationRes.json().catch(() => ({}));
    throw new Error(`Error al actualizar activación: ${err?.error || activationRes.statusText}`);
  }

  const leadRes = await fetch(`/api/superadmin/leads/${leadId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ pipeline_stage: "cerrado", business_id: businessId }),
  });
  if (!leadRes.ok) {
    const err = await leadRes.json().catch(() => ({}));
    // No corta: la activación ya quedó guardada.
    console.warn("[LeadAlta] No se pudo cerrar el lead:", err?.error || leadRes.statusText);
  }
}
