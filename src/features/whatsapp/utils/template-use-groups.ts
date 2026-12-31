import { WHATSAPP_TEMPLATE_USAGES } from "@/features/whatsapp/enums/whatsapp.enums";

/**
 * CRM v16 · cap. 20.3: filtro «por uso» de la biblioteca de plantillas. El uso no se guarda
 * en la plantilla: se deduce de quién la usa (reglas de avisos, envíos programados y las
 * reglas y difusiones de Ventas por chat). Una plantilla puede estar en varios usos.
 */
export const TEMPLATE_USE_GROUPS = [
  "avisos",
  "seguimientos",
  "difusiones",
  "cobranza",
  "cod",
] as const;
export type TemplateUseGroup = (typeof TEMPLATE_USE_GROUPS)[number];
export type TemplateUseFilter = TemplateUseGroup | "all";

export const TEMPLATE_USE_FILTERS: { value: TemplateUseFilter; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "avisos", label: "Avisos de envío" },
  { value: "seguimientos", label: "Seguimientos" },
  { value: "difusiones", label: "Difusiones" },
  { value: "cobranza", label: "Cobranza" },
  { value: "cod", label: "Confirmación COD" },
];

/** Uso según la regla de avisos que tiene asignada la plantilla (clave de wa_rules). */
export function ruleKeyToUseGroup(key: string): TemplateUseGroup | null {
  if (key === WHATSAPP_TEMPLATE_USAGES.COD_BALANCE) return "cobranza";
  if (key === WHATSAPP_TEMPLATE_USAGES.SCHEDULED_ONLY) return "difusiones";
  return (Object.values(WHATSAPP_TEMPLATE_USAGES) as string[]).includes(key) ? "avisos" : null;
}

/** Uso según el objetivo de una regla de seguimiento del CRM. */
export function crmObjectiveToUseGroup(objective: string): TemplateUseGroup {
  return objective === "collection" ? "cobranza" : "seguimientos";
}

export type TemplateUseIndex = {
  byId: Map<string, Set<TemplateUseGroup>>;
  byName: Map<string, Set<TemplateUseGroup>>;
};

export const emptyTemplateUseIndex = (): TemplateUseIndex => ({
  byId: new Map(),
  byName: new Map(),
});

function add(map: Map<string, Set<TemplateUseGroup>>, key: string, group: TemplateUseGroup) {
  const set = map.get(key) ?? new Set<TemplateUseGroup>();
  set.add(group);
  map.set(key, set);
}

export const addUseById = (index: TemplateUseIndex, id: string, group: TemplateUseGroup) =>
  add(index.byId, id, group);
export const addUseByName = (index: TemplateUseIndex, name: string, group: TemplateUseGroup) =>
  add(index.byName, name.trim().toLowerCase(), group);

/** Usos de una plantilla (por id en el Core y por nombre en el CRM). */
export function templateUseGroups(
  index: TemplateUseIndex,
  template: { id: string; name: string },
): Set<TemplateUseGroup> {
  const out = new Set<TemplateUseGroup>(index.byId.get(template.id) ?? []);
  for (const g of index.byName.get(template.name.trim().toLowerCase()) ?? []) out.add(g);
  return out;
}
