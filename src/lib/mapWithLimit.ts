/**
 * Como `Promise.all(items.map(worker))`, pero con a lo sumo `limit` pedidos a la vez: una guía o una selección grande no
 * lanza decenas de consultas juntas contra la base. Respeta el orden. Si uno falla rechaza: al leer no empieza más; al
 * guardar (`keepGoing`) intenta todos igual, para que un pedido con problemas no frene a los demás.
 */
export async function mapWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>,
  { keepGoing = false }: { keepGoing?: boolean } = {},
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const errors: unknown[] = [];
  const lane = async () => {
    while (next < items.length && (keepGoing || !errors.length)) {
      const index = next++;
      try {
        results[index] = await worker(items[index]);
      } catch (error) {
        errors.push(error);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, lane));
  if (errors.length) throw errors[0];
  return results;
}
