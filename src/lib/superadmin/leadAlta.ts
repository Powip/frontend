// FEAT-37 E2 (F8) — «Dar de alta» del CRM. Dos cosas: qué datos del lead se le pasan al alta completa y qué se le
// escribe al lead cuando el alta terminó. Lo segundo es lo que hacía `LeadActivationFlow` (que sigue en el repo sin
// uso hasta la limpieza): mismas rutas de `/api/superadmin/*`, mismos cuerpos, mismo orden; la diferencia es que un
// lead suelto (el CRM no tiene su activación a mano) la busca o la crea antes de cerrarla.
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

const ACTIVACIONES = "/api/superadmin/leads/activations";

/** El motivo que devolvió el servidor, o el texto del estado HTTP. */
async function motivoDe(res: Response): Promise<string> {
  const cuerpo = await res.json().catch(() => ({}));
  return cuerpo?.error || res.statusText || `HTTP ${res.status}`;
}

/** El id de la activación de ese lead, si ya existe. El servidor no tiene una ruta por lead: se lee la lista. */
async function buscarActivacion(leadId: string, token: string): Promise<string | null> {
  const res = await fetch(ACTIVACIONES, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Error al leer las activaciones: ${await motivoDe(res)}`);
  const cuerpo = await res.json().catch(() => ({}));
  const filas: LeadCrm[] = Array.isArray(cuerpo?.data) ? cuerpo.data : [];
  return filas.find((fila) => fila?.lead_id === leadId)?.id ?? null;
}

/** La activación de un lead suelto: la que ya tiene o, si no tiene, una nueva (a lo sumo una por lead). */
async function activacionDelLead(lead: LeadCrm, token: string): Promise<string> {
  const existente = await buscarActivacion(lead.id, token);
  if (existente) return existente;

  const res = await fetch(ACTIVACIONES, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      lead_id: lead.id,
      business_name: lead.business_name,
      contact_name: lead.contact_name,
      plan: lead.plan_interest,
      assigned_to: lead.assigned_to,
    }),
  });
  if (res.ok) {
    const cuerpo = await res.json().catch(() => ({}));
    if (cuerpo?.data?.id) return cuerpo.data.id;
    throw new Error("Error al crear la activación: la respuesta no trae el id");
  }
  // Otra pantalla la creó entre la lectura y este intento: se toma esa.
  if (res.status === 409) {
    const otra = await buscarActivacion(lead.id, token);
    if (otra) return otra;
  }
  throw new Error(`Error al crear la activación: ${await motivoDe(res)}`);
}

/**
 * Lo que se le escribe al lead después de un alta exitosa:
 * 1. Los pasos iniciales de onboarding de la empresa (`POST /businesses/:id/onboarding`). Si falla, solo se anota
 *    en la consola: no corta nada.
 * 2. La activación pasa a `alta_completa` (`PATCH /leads/activations/:id`; el servidor crea el registro de
 *    postventa y la actividad). Si falla, se lanza el error. Una fila de activación (trae `lead_id` o un `lead`
 *    adentro) usa su propio id; un lead suelto usa la activación que ya tiene o se le crea una (`GET` y `POST` de
 *    `/leads/activations`; si el `POST` dice 409 porque ya existe, se vuelve a leer y se usa esa).
 * 3. El lead pasa a `cerrado` y queda con su empresa (`PATCH /leads/:id`). Si falla, se lanza el error.
 * Sin token no se actualiza el estado del lead: solo el onboarding. Nada se borra.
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
  const esActivacion = Boolean(lead.lead_id || lead.lead);
  const leadId: string = esActivacion ? lead.lead?.id || lead.lead_id : lead.id;
  const activationId: string = esActivacion ? lead.id : await activacionDelLead(lead, token);

  const activationRes = await fetch(`${ACTIVACIONES}/${activationId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      activation_status: "alta_completa",
      activation_date: new Date().toISOString(),
      business_id: businessId,
    }),
  });
  if (!activationRes.ok) throw new Error(`Error al actualizar activación: ${await motivoDe(activationRes)}`);

  const leadRes = await fetch(`/api/superadmin/leads/${leadId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ pipeline_stage: "cerrado", business_id: businessId }),
  });
  // Si falla, el lead quedó sin su empresa: se lanza para que el usuario lo sepa (la activación ya quedó cerrada).
  if (!leadRes.ok) throw new Error(`Error al cerrar el lead: ${await motivoDe(leadRes)}`);
}
