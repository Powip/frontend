import {
  LINK_CODE_PATTERN,
  LINK_CODE_STORAGE_KEY,
  LINK_CODE_TTL_MS,
  clearLinkCode,
  linkErrorMessage,
  takeLinkCode,
} from "../shopifyLinkCode";

// 43 caracteres base64url, como el código que genera el backend.
const CODE = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE";
const OTHER_CODE = "ZyXwVuTsRqPoNmLkJiHgFeDcBa9876543210_-ZyXwV";
const NOW = 1_800_000_000_000;

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: jest.fn((key: string) => data.get(key) ?? null),
    setItem: jest.fn((key: string, value: string) => {
      data.set(key, value);
    }),
    removeItem: jest.fn((key: string) => {
      data.delete(key);
    }),
  };
}

function fakeWindow(opts: { hash?: string; storage?: ReturnType<typeof fakeStorage> | null } = {}) {
  const storage = opts.storage === undefined ? fakeStorage() : opts.storage;
  const replaceState = jest.fn();
  const win = {
    location: { hash: opts.hash ?? "", pathname: "/shopify/vincular", search: "?x=1" },
    history: { replaceState },
    get sessionStorage() {
      if (storage === null) throw new Error("storage no disponible");
      return storage as unknown as Storage;
    },
  } as unknown as Pick<Window, "location" | "history" | "sessionStorage">;
  return { win, storage, replaceState };
}

const saved = (code: string, savedAt: number) => JSON.stringify({ code, savedAt });

describe("constantes", () => {
  it("el patrón acepta 43 caracteres base64url y nada más", () => {
    expect(LINK_CODE_STORAGE_KEY).toBe("powip.shopify.vincular");
    expect(LINK_CODE_TTL_MS).toBe(10 * 60_000);
    expect(LINK_CODE_PATTERN.test(CODE)).toBe(true);
    expect(LINK_CODE_PATTERN.test(CODE.slice(1))).toBe(false);
    expect(LINK_CODE_PATTERN.test(`${CODE}A`)).toBe(false);
    expect(LINK_CODE_PATTERN.test(`${CODE.slice(1)}+`)).toBe(false);
  });
});

describe("takeLinkCode", () => {
  it("toma el código del #, lo guarda y limpia la URL", () => {
    const { win, storage, replaceState } = fakeWindow({ hash: `#c=${CODE}` });

    expect(takeLinkCode(win, NOW)).toBe(CODE);

    expect(JSON.parse(storage!.data.get(LINK_CODE_STORAGE_KEY)!)).toEqual({ code: CODE, savedAt: NOW });
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalledWith(null, "", "/shopify/vincular?x=1");
  });

  it("el # nuevo reemplaza al guardado", () => {
    const storage = fakeStorage({ [LINK_CODE_STORAGE_KEY]: saved(OTHER_CODE, NOW - 1000) });
    const { win } = fakeWindow({ hash: `#c=${CODE}`, storage });

    expect(takeLinkCode(win, NOW)).toBe(CODE);
    expect(JSON.parse(storage.data.get(LINK_CODE_STORAGE_KEY)!).code).toBe(CODE);
  });

  it.each([["vacío", ""], ["solo #", "#"], ["c= corto", "#c=abc"], ["un carácter de más", `#c=${CODE}A`], ["otra clave", `#x=${CODE}`], ["caracteres inválidos", `#c=${CODE.slice(1)}+`]])(
    "ignora un # sin c= válido (%s)",
    (_name, hash) => {
      const { win, storage, replaceState } = fakeWindow({ hash });

      expect(takeLinkCode(win, NOW)).toBeNull();

      expect(storage!.setItem).not.toHaveBeenCalled();
      expect(replaceState).not.toHaveBeenCalled();
    },
  );

  it("con un # inválido devuelve el guardado vigente", () => {
    const storage = fakeStorage({ [LINK_CODE_STORAGE_KEY]: saved(CODE, NOW - 1000) });
    const { win, replaceState } = fakeWindow({ hash: "#c=abc", storage });

    expect(takeLinkCode(win, NOW)).toBe(CODE);
    expect(replaceState).not.toHaveBeenCalled();
  });

  it("devuelve el guardado si tiene menos de 10 min; vencido → null y lo borra", () => {
    const fresh = fakeStorage({ [LINK_CODE_STORAGE_KEY]: saved(CODE, NOW - (LINK_CODE_TTL_MS - 1)) });
    expect(takeLinkCode(fakeWindow({ storage: fresh }).win, NOW)).toBe(CODE);
    expect(fresh.removeItem).not.toHaveBeenCalled();

    const old = fakeStorage({ [LINK_CODE_STORAGE_KEY]: saved(CODE, NOW - LINK_CODE_TTL_MS) });
    expect(takeLinkCode(fakeWindow({ storage: old }).win, NOW)).toBeNull();
    expect(old.data.has(LINK_CODE_STORAGE_KEY)).toBe(false);
  });

  it.each([
    ["JSON roto", "{no es json"],
    ["sin código", JSON.stringify({ savedAt: NOW })],
    ["código mal formado", saved("corto", NOW)],
    ["sin fecha", JSON.stringify({ code: CODE })],
    ["fecha futura", saved(CODE, NOW + 60_000)],
  ])("un guardado mal formado se borra (%s)", (_name, raw) => {
    const storage = fakeStorage({ [LINK_CODE_STORAGE_KEY]: raw });

    expect(takeLinkCode(fakeWindow({ storage }).win, NOW)).toBeNull();
    expect(storage.data.has(LINK_CODE_STORAGE_KEY)).toBe(false);
  });

  it("si sessionStorage lanza, devuelve el del # y limpia la URL igual", () => {
    const storage = fakeStorage();
    storage.setItem.mockImplementation(() => {
      throw new Error("cuota llena");
    });
    const { win, replaceState } = fakeWindow({ hash: `#c=${CODE}`, storage });
    expect(takeLinkCode(win, NOW)).toBe(CODE);
    expect(replaceState).toHaveBeenCalledWith(null, "", "/shopify/vincular?x=1");

    const sinAcceso = fakeWindow({ hash: `#c=${CODE}`, storage: null });
    expect(takeLinkCode(sinAcceso.win, NOW)).toBe(CODE);
    expect(sinAcceso.replaceState).toHaveBeenCalledTimes(1);
  });

  it("si sessionStorage lanza y no hay #, devuelve null", () => {
    const storage = fakeStorage();
    storage.getItem.mockImplementation(() => {
      throw new Error("sin acceso");
    });
    expect(takeLinkCode(fakeWindow({ storage }).win, NOW)).toBeNull();
    expect(takeLinkCode(fakeWindow({ storage: null }).win, NOW)).toBeNull();
  });

  it("usa Date.now() si no se le pasa la hora", () => {
    const spy = jest.spyOn(Date, "now").mockReturnValue(NOW);
    try {
      const { win, storage } = fakeWindow({ hash: `#c=${CODE}` });
      takeLinkCode(win);
      expect(JSON.parse(storage!.data.get(LINK_CODE_STORAGE_KEY)!).savedAt).toBe(NOW);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("clearLinkCode", () => {
  it("borra el guardado y no falla si el storage lanza", () => {
    const storage = fakeStorage({ [LINK_CODE_STORAGE_KEY]: saved(CODE, NOW) });
    clearLinkCode(storage);
    expect(storage.data.has(LINK_CODE_STORAGE_KEY)).toBe(false);

    expect(() =>
      clearLinkCode({
        removeItem: () => {
          throw new Error("sin acceso");
        },
      }),
    ).not.toThrow();
  });
});

describe("linkErrorMessage", () => {
  const failure = (status: number, message?: unknown) => ({ response: { status, data: message === undefined ? {} : { message } } });
  const GENERIC = "No pudimos vincular la tienda. Inténtalo de nuevo.";

  it("410: el código venció o ya se usó", () => {
    expect(linkErrorMessage(failure(410, "Código inválido"))).toBe(
      "El código venció o ya se usó. Vuelve a Shopify y toca «Vincular con mi cuenta de Powip» otra vez.",
    );
  });

  it("403, 404, 409 y 503: el mensaje del backend, string o el primero del arreglo", () => {
    expect(linkErrorMessage(failure(403, "Esa tienda es de otra empresa."))).toBe("Esa tienda es de otra empresa.");
    expect(linkErrorMessage(failure(404, "No encontramos ese almacén."))).toBe("No encontramos ese almacén.");
    expect(linkErrorMessage(failure(409, "Abre la app en Shopify."))).toBe("Abre la app en Shopify.");
    expect(linkErrorMessage(failure(503, ["No pudimos verificar el almacén.", "otro"]))).toBe("No pudimos verificar el almacén.");
  });

  it("403 sin mensaje utilizable, 400, red y cualquier otra cosa: el texto general", () => {
    expect(linkErrorMessage(failure(403))).toBe(GENERIC);
    expect(linkErrorMessage(failure(403, ""))).toBe(GENERIC);
    expect(linkErrorMessage(failure(403, []))).toBe(GENERIC);
    expect(linkErrorMessage(failure(403, [42]))).toBe(GENERIC);
    expect(linkErrorMessage(failure(400, ["code must be a string"]))).toBe(GENERIC);
    expect(linkErrorMessage(failure(500, "boom"))).toBe(GENERIC);
    expect(linkErrorMessage(new Error("Network Error"))).toBe(GENERIC);
    expect(linkErrorMessage(null)).toBe(GENERIC);
    expect(linkErrorMessage(undefined)).toBe(GENERIC);
    expect(linkErrorMessage("texto")).toBe(GENERIC);
  });
});
