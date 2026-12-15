import {
  EmbeddedSignupCancelledError,
  SIMULATED_EMBEDDED_SIGNUP_CODE,
  SIMULATED_FACEBOOK_LOGIN_TOKEN,
  launchEmbeddedSignup,
  launchFacebookLogin,
  parseEmbeddedSignupMessage,
  resetFacebookSdkForTests,
} from "@/lib/metaEmbeddedSignup";

const base = { appId: "123", configId: "cfg", apiVersion: "v26.0", simulated: false };

afterEach(() => {
  delete window.FB;
  resetFacebookSdkForTests();
});

describe("parseEmbeddedSignupMessage", () => {
  it("lee waba_id y phone_number_id del evento FINISH de facebook.com", () => {
    const data = JSON.stringify({
      type: "WA_EMBEDDED_SIGNUP",
      event: "FINISH",
      data: { waba_id: "w1", phone_number_id: "p1" },
    });
    expect(parseEmbeddedSignupMessage("https://www.facebook.com", data)).toEqual({
      wabaId: "w1",
      phoneNumberId: "p1",
    });
  });

  it("lee waba_ids cuando Meta comparte varias cuentas", () => {
    const data = { type: "WA_EMBEDDED_SIGNUP", event: "FINISH", data: { waba_ids: ["w1", "w2", 3] } };
    expect(parseEmbeddedSignupMessage("https://www.facebook.com", data)).toMatchObject({ wabaIds: ["w1", "w2"] });
  });

  it("ignora otros orígenes, otros tipos y eventos sin terminar", () => {
    const ok = { type: "WA_EMBEDDED_SIGNUP", event: "FINISH", data: { waba_id: "w" } };
    expect(parseEmbeddedSignupMessage("https://evil.com", ok)).toBeNull();
    expect(parseEmbeddedSignupMessage("https://facebook.com.evil.com", ok)).toBeNull();
    expect(parseEmbeddedSignupMessage("https://www.facebook.com", { type: "OTHER" })).toBeNull();
    expect(
      parseEmbeddedSignupMessage("https://www.facebook.com", { ...ok, event: "CANCEL" }),
    ).toBeNull();
    expect(parseEmbeddedSignupMessage("https://www.facebook.com", "no-json")).toBeNull();
  });
});

describe("launchEmbeddedSignup", () => {
  it("en modo simulador no carga Meta y devuelve el código fijo", async () => {
    await expect(launchEmbeddedSignup({ ...base, simulated: true })).resolves.toEqual({
      code: SIMULATED_EMBEDDED_SIGNUP_CODE,
    });
    expect(document.getElementById("facebook-jssdk")).toBeNull();
  });

  it("sin appId o configId falla con mensaje claro", async () => {
    await expect(launchEmbeddedSignup({ ...base, configId: null })).rejects.toThrow(
      /Falta configurar la app de Meta/,
    );
  });

  it("abre FB.login con la configuración y junta los ids del mensaje", async () => {
    const login = jest.fn((cb: (r: unknown) => void) => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://www.facebook.com",
          data: JSON.stringify({
            type: "WA_EMBEDDED_SIGNUP",
            event: "FINISH",
            data: { waba_id: "w9", phone_number_id: "p9" },
          }),
        }),
      );
      cb({ authResponse: { code: "CODE-1" } });
    });
    const init = jest.fn();
    window.FB = { init, login } as never;
    await expect(launchEmbeddedSignup(base)).resolves.toEqual({
      code: "CODE-1",
      wabaId: "w9",
      phoneNumberId: "p9",
    });
    expect(init).toHaveBeenCalledWith(expect.objectContaining({ appId: "123", version: "v26.0" }));
    expect(login.mock.calls[0][1]).toMatchObject({
      config_id: "cfg",
      response_type: "code",
      override_default_response_type: true,
    });
  });

  it("si la persona cierra la ventana lanza EmbeddedSignupCancelledError", async () => {
    window.FB = { init: jest.fn(), login: (cb: (r: unknown) => void) => cb({ authResponse: null }) } as never;
    await expect(launchEmbeddedSignup(base)).rejects.toBeInstanceOf(EmbeddedSignupCancelledError);
  });
});

describe("launchFacebookLogin (Instagram y Messenger)", () => {
  it("en modo simulador no carga Meta y devuelve un token de usuario simulado", async () => {
    await expect(launchFacebookLogin({ ...base, simulated: true })).resolves.toBe(SIMULATED_FACEBOOK_LOGIN_TOKEN);
    expect(SIMULATED_FACEBOOK_LOGIN_TOKEN.startsWith("sim-user-short")).toBe(true);
    expect(document.getElementById("facebook-jssdk")).toBeNull();
  });

  it("usa el flujo implícito de la config de token de usuario: sin response_type y devuelve el accessToken", async () => {
    const login = jest.fn((cb: (r: unknown) => void) => cb({ authResponse: { accessToken: "EAAB-user-token" } }));
    window.FB = { init: jest.fn(), login } as never;
    await expect(launchFacebookLogin(base)).resolves.toBe("EAAB-user-token");
    const options = login.mock.calls[0][1] as Record<string, unknown>;
    expect(options).toEqual({ config_id: "cfg" });
    expect(options).not.toHaveProperty("response_type");
    expect(options).not.toHaveProperty("override_default_response_type");
  });

  it("si Meta solo devuelve un code (sin accessToken) lo trata como ventana cerrada", async () => {
    window.FB = {
      init: jest.fn(),
      login: (cb: (r: unknown) => void) => cb({ authResponse: { code: "CODE-1" } }),
    } as never;
    await expect(launchFacebookLogin(base)).rejects.toBeInstanceOf(EmbeddedSignupCancelledError);
  });

  it("si la persona cierra la ventana lanza EmbeddedSignupCancelledError", async () => {
    window.FB = { init: jest.fn(), login: (cb: (r: unknown) => void) => cb({ authResponse: null }) } as never;
    await expect(launchFacebookLogin(base)).rejects.toBeInstanceOf(EmbeddedSignupCancelledError);
  });

  it("sin appId o configId falla con mensaje claro", async () => {
    await expect(launchFacebookLogin({ ...base, appId: null })).rejects.toThrow(/Falta configurar la app de Meta/);
  });
});
