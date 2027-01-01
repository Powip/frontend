import axiosAuth from "@/lib/axiosAuth";
import { confirmarVentaCod, getFichaCod, registrarPagoCod } from "../codService";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
const get = jest.mocked(axiosAuth.get);
const post = jest.mocked(axiosAuth.post);

it("ninguna llamada queda esperando para siempre; subir una captura tiene más tiempo", async () => {
  get.mockResolvedValue({ data: {} } as never);
  post.mockResolvedValue({ data: {} } as never);
  await getFichaCod("l1");
  expect(get).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ timeout: 20_000 }));
  await confirmarVentaCod("l1", { totalEsperado: 10 });
  expect(post).toHaveBeenLastCalledWith(expect.any(String), { totalEsperado: 10 }, { timeout: 45_000 });
  await registrarPagoCod("l1", { capturaId: "c", monto: 1, metodo: "YAPE" as never, operacion: "1", captura: new File(["x"], "x.png") });
  expect(post).toHaveBeenLastCalledWith(expect.any(String), expect.any(FormData), { timeout: 120_000 });
});

it("si una acción se queda sin respuesta, avisa que pudo haberse guardado", async () => {
  post.mockRejectedValue({ code: "ECONNABORTED" });
  await expect(confirmarVentaCod("l1", { totalEsperado: 10 })).rejects.toMatchObject({ response: { data: { message: expect.stringMatching(/Revisa si se guardó/) } } });
  post.mockRejectedValue({ code: "ERR_BAD_REQUEST", response: { status: 409, data: { message: "Ya está." } } });
  await expect(confirmarVentaCod("l1", { totalEsperado: 10 })).rejects.toMatchObject({ response: { data: { message: "Ya está." } } });
});
