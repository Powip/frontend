/** Subir imagen usa axiosAuth. */
import axiosAuth from "@/lib/axiosAuth";
import { uploadImage } from "@/services/uploadService";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { post: jest.fn() } }));
const client = axiosAuth as unknown as { post: jest.Mock };

describe("uploadImage", () => {
  const file = new File(["x"], "foto.png", { type: "image/png" });
  beforeEach(() => client.post.mockReset());

  it("sube con axiosAuth y devuelve la URL tal cual la manda el servidor", async () => {
    client.post.mockResolvedValue({ data: "https://res.cloudinary.test/foto.png" });
    await expect(uploadImage(file)).resolves.toBe("https://res.cloudinary.test/foto.png");
    const [url, body, config] = client.post.mock.calls[0];
    expect(url).toMatch(/\/cloudinary\/uploadImage$/);
    expect((body as FormData).get("file")).toBeInstanceOf(File);
    // Sin esto axios parsearía el texto como JSON y cambiaría lo que hoy recibe quien llama.
    expect(config.transformResponse[0]('"con comillas"')).toBe('"con comillas"');
  });

  it.each([
    ['{"message":"Archivo muy grande"}', "Archivo muy grande"],
    ["Error plano", "Error plano"],
  ])("ante un error muestra el mensaje del servidor (%s)", async (data, message) => {
    client.post.mockRejectedValue({ isAxiosError: true, response: { status: 413, data } });
    await expect(uploadImage(file)).rejects.toThrow(message);
  });

  it("sin respuesta del servidor relanza el error original", async () => {
    client.post.mockRejectedValue(new Error("Network Error"));
    await expect(uploadImage(file)).rejects.toThrow("Network Error");
  });
});
