/** @jest-environment node */
import { proxyDinsidesCallback } from "../dinsidesOAuthProxy";

const STATE = "a".repeat(43);
const BACKEND_OK = "https://app.example/configuracion/integraciones/dinsides?conexion=ok";
const originalEnv = process.env;
const originalFetch = global.fetch;
const fetchMock = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  process.env = {
    ...originalEnv,
    NODE_ENV: "production",
    NEXT_PUBLIC_API_INTEGRATIONS: "https://api.example/integrations",
  };
  delete process.env.DINSIDES_API_INTEGRATIONS;
  global.fetch = fetchMock;
});
afterAll(() => {
  process.env = originalEnv;
  global.fetch = originalFetch;
});

const callback = (query: string) =>
  new Request(`https://www.powip.tech/api/couriers/dinsides/oauth/callback?${query}`);
const redirect = (location: string, status = 302) =>
  new Response(null, { status, headers: { location } });

describe("retorno OAuth de Dinsides", () => {
  it("pasa code, state e iss a ms-integrations y vuelve con conexion=ok", async () => {
    fetchMock.mockResolvedValue(redirect(BACKEND_OK));
    const response = await proxyDinsidesCallback(
      callback(`code=abc&state=${STATE}&iss=https%3A%2F%2Fapi-tiendas.dinsides.com`),
    );
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe(
      "https://api.example/integrations/dinsides/oauth/callback",
    );
    expect(url.searchParams.get("code")).toBe("abc");
    expect(url.searchParams.get("state")).toBe(STATE);
    expect(url.searchParams.get("iss")).toBe("https://api-tiendas.dinsides.com");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "manual", cache: "no-store" });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "/configuracion/integraciones/dinsides?conexion=ok",
    );
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("permiso denegado: vuelve con el motivo del backend", async () => {
    fetchMock.mockResolvedValue(
      redirect(
        "https://app.example/configuracion/integraciones/dinsides?conexion=error&motivo=permiso_denegado",
      ),
    );
    const response = await proxyDinsidesCallback(callback(`error=access_denied&state=${STATE}`));
    expect(response.headers.get("location")).toBe(
      "/configuracion/integraciones/dinsides?conexion=error&motivo=permiso_denegado",
    );
  });

  it.each([
    ["sin state", "code=abc"],
    ["state raro", "code=abc&state=corto"],
    ["parámetro extra", `code=abc&state=${STATE}&x=1`],
    ["code repetido", `code=a&code=b&state=${STATE}`],
    ["code y error juntos", `code=a&error=x&state=${STATE}`],
  ])("%s: no llama al backend", async (_name, query) => {
    const response = await proxyDinsidesCallback(callback(query));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toContain("conexion=error&motivo=enlace_invalido");
  });

  it("no sigue redirecciones del backend a otra pantalla ni muestra motivos raros", async () => {
    fetchMock.mockResolvedValue(redirect("https://malo.example/robar?conexion=ok"));
    const otra = await proxyDinsidesCallback(callback(`code=a&state=${STATE}`));
    expect(otra.headers.get("location")).toBe(
      "/configuracion/integraciones/dinsides?conexion=error&motivo=dinsides_error",
    );
    fetchMock.mockResolvedValue(
      redirect(
        "https://app.example/configuracion/integraciones/dinsides?conexion=error&motivo=<script>",
      ),
    );
    const raro = await proxyDinsidesCallback(callback(`code=a&state=${STATE}`));
    expect(raro.headers.get("location")).toBe(
      "/configuracion/integraciones/dinsides?conexion=error",
    );
  });

  it("backend caído o base local en producción: error sin romper", async () => {
    fetchMock.mockRejectedValue(new Error("caído"));
    const caido = await proxyDinsidesCallback(callback(`code=a&state=${STATE}`));
    expect(caido.headers.get("location")).toContain("motivo=dinsides_error");
    process.env.NEXT_PUBLIC_API_INTEGRATIONS = "http://localhost:3004";
    fetchMock.mockClear();
    const local = await proxyDinsidesCallback(callback(`code=a&state=${STATE}`));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(local.headers.get("location")).toContain("motivo=dinsides_error");
  });
});
