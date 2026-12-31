import { mapWithLimit } from "../mapWithLimit";

it("nunca pasa del límite y respeta el orden", async () => {
  let active = 0;
  let peak = 0;
  const result = await mapWithLimit([5, 1, 4, 2, 3, 0, 6], 3, async (n) => {
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, n));
    active--;
    return n * 10;
  });
  expect(peak).toBe(3);
  expect(result).toEqual([50, 10, 40, 20, 30, 0, 60]);
});

it("si uno falla, rechaza y no empieza los que faltan", async () => {
  const worker = jest.fn(async (n: number) => {
    if (n === 1) throw new Error("falló");
    return n;
  });
  await expect(mapWithLimit([1, 2, 3, 4, 5, 6], 2, worker)).rejects.toThrow("falló");
  expect(worker.mock.calls.length).toBeLessThan(6);
});

it("sin elementos no llama a nada", async () => {
  const worker = jest.fn();
  await expect(mapWithLimit([], 4, worker)).resolves.toEqual([]);
  expect(worker).not.toHaveBeenCalled();
});

it("al guardar, intenta todos aunque uno falle, y rechaza al final", async () => {
  const worker = jest.fn(async (n: number) => {
    if (n === 1) throw new Error("falló");
    return n;
  });
  await expect(mapWithLimit([1, 2, 3, 4, 5, 6], 2, worker, { keepGoing: true })).rejects.toThrow("falló");
  expect(worker).toHaveBeenCalledTimes(6);
});
