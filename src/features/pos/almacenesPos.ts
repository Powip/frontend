import type { SaleContext } from "@/services/saleContextService";

export interface OpcionAlmacenPos {
  id: string;
  name: string;
  /** Tienda dueña del almacén (la que aparece en el contexto de venta). */
  storeId: string;
}

export interface GruposAlmacenesPos {
  /** Activos de la tienda elegida (dueña). */
  propios: OpcionAlmacenPos[];
  /** Activos vinculados a la tienda elegida aunque sean de otra tienda de la empresa. */
  vinculados: OpcionAlmacenPos[];
  /** Resto de almacenes activos de la empresa, para elegir cualquiera. */
  otros: OpcionAlmacenPos[];
}

/**
 * Reparte los almacenes que la empresa puede usar en el punto de venta.
 * Cada almacén sale una sola vez, en el primer grupo que lo recibe.
 * Sin tienda elegida, todos van a «otros».
 */
export function gruposAlmacenesPos(
  contexto: Pick<SaleContext, "inventories" | "linkedInventories"> | undefined,
  storeId: string,
): GruposAlmacenesPos {
  const inventarios = contexto?.inventories ?? [];
  const vinculados = contexto?.linkedInventories ?? [];
  const usados = new Set<string>();
  const sinRepetir = (lista: OpcionAlmacenPos[]) =>
    lista.filter((i) => {
      if (usados.has(i.id)) return false;
      usados.add(i.id);
      return true;
    });
  const propios = sinRepetir(
    storeId
      ? inventarios
          .filter((i) => i.storeId === storeId)
          .map((i) => ({ id: i.id, name: i.name, storeId: i.storeId }))
      : [],
  );
  const enlazados = sinRepetir(
    storeId
      ? vinculados
          .filter((i) => i.storeId === storeId)
          .map((i) => ({ id: i.id, name: i.name, storeId: i.storeId }))
      : [],
  );
  const otros = sinRepetir(
    inventarios
      .filter((i) => !storeId || i.storeId !== storeId)
      .map((i) => ({ id: i.id, name: i.name, storeId: i.storeId })),
  );
  return { propios, vinculados: enlazados, otros };
}
