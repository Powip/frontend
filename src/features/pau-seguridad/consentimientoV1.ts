/**
 * Consentimiento de datos para Pau, versión 1. Mismo texto que ms-crm/docs/pau/consentimiento-v1.md.
 * BORRADOR: pendiente de aprobación de Jairo. Si cambia el texto, sube la versión.
 */
export const PAU_CONSENTIMIENTO_VERSION = "1";
export const PAU_CONSENTIMIENTO_BORRADOR = true;

export interface PauConsentimientoSeccion {
  titulo: string;
  parrafos?: string[];
  puntos?: string[];
}

export const PAU_CONSENTIMIENTO_V1: PauConsentimientoSeccion[] = [
  {
    titulo: "Qué es Pau",
    parrafos: [
      "Pau es un asistente que usa la empresa para atender su CRM (clientes, chats, ventas) y para consultar sus datos del negocio (pedidos, reportes, equipo). Pau trabaja con los datos que la empresa ya guarda en Powip.",
    ],
  },
  {
    titulo: "Qué datos usa Pau",
    puntos: [
      "Datos de clientes: nombre, teléfono, correo, dirección y mensajes del chat.",
      "Datos de pedidos y ventas de la empresa.",
      "Datos de su equipo que sean necesarios para una acción (por ejemplo, quién confirma un cambio).",
    ],
    parrafos: ["Pau no usa datos de otras empresas. Cada empresa tiene sus datos separados."],
  },
  {
    titulo: "Para qué se usan",
    puntos: [
      "Responder chats y consultas de la empresa.",
      "Registrar ventas y cambios de estado cuando la empresa lo pide.",
      "Mostrar reportes y dar apoyo sobre el negocio.",
    ],
  },
  {
    titulo: "Qué puede hacer Pau y qué no",
    puntos: [
      "Pau no cambia nada sin un botón de confirmación cuando la acción es sensible (dinero, pedidos, datos de clientes).",
      "Pau registra cada acción que intenta, con fecha, usuario y resultado. El registro no se borra.",
      "Pau no comparte datos de la empresa con terceros, salvo los servicios técnicos de Powip que la empresa ya usa (base de datos, mensajería y proveedor de IA), con los que Powip tiene contrato de confidencialidad.",
      "Las ventas por encima de S/ 600 no las cierra Pau. Pasan a una persona del equipo.",
    ],
  },
  {
    titulo: "Quién autoriza",
    parrafos: ["Solo el dueño o un administrador de la empresa puede firmar este consentimiento y revocarlo."],
  },
  {
    titulo: "Sin consentimiento firmado",
    parrafos: [
      "Si la empresa no firma este consentimiento, Pau no trabaja para esa empresa. Esto aplica a Pau principal y a Pau CRM.",
    ],
  },
  {
    titulo: "Prueba gratis",
    parrafos: [
      "La Pau principal tiene 3 días de prueba desde la fecha en que se firma este consentimiento. Pau CRM es de pago y no tiene prueba gratis.",
    ],
  },
  {
    titulo: "Revocar",
    parrafos: [
      "El dueño o administrador puede revocar el consentimiento en cualquier momento. Desde ese momento Pau deja de trabajar para la empresa.",
    ],
  },
];
