import { StrictMode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import axiosAuth from "@/lib/axiosAuth";
import { LINK_CODE_STORAGE_KEY } from "@/lib/shopifyLinkCode";
import { useShopifyBillingClaim } from "../useShopifyBillingClaim";

jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { post: jest.fn() } }));

const CODE = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCdE";
const PRICING_URL = "https://admin.shopify.com/store/tienda-uno/charges/powip/pricing_plans";

const post = jest.mocked(axiosAuth.post);

function httpError(status: number, message?: unknown) {
  return Object.assign(new Error(`Request failed with status code ${status}`), {
    response: { status, data: message === undefined ? {} : { message } },
  });
}

type Props = { code: string | null; enabled: boolean; onActivated?: () => Promise<unknown> };

function setup(opts: { code?: string | null; enabled?: boolean; onActivated?: () => Promise<unknown>; strict?: boolean } = {}) {
  const onActivated = opts.onActivated ?? jest.fn().mockResolvedValue(true);
  const kinds: string[] = [];
  const rendered = renderHook(
    (props: Props) => {
      const value = useShopifyBillingClaim({
        code: props.code,
        enabled: props.enabled,
        onActivated: props.onActivated ?? onActivated,
      });
      kinds.push(value.state.kind);
      return value;
    },
    {
      initialProps: { code: opts.code === undefined ? CODE : opts.code, enabled: opts.enabled ?? true } as Props,
      ...(opts.strict ? { wrapper: StrictMode } : {}),
    },
  );
  return { ...rendered, onActivated, kinds };
}

beforeEach(() => {
  jest.clearAllMocks();
  window.sessionStorage.clear();
});

describe("useShopifyBillingClaim", () => {
  it("sin código o deshabilitado: idle y no llama", async () => {
    const withoutCode = setup({ code: null });
    const disabled = setup({ enabled: false });

    expect(withoutCode.result.current.state).toEqual({ kind: "idle" });
    expect(disabled.result.current.state).toEqual({ kind: "idle" });
    await act(async () => {});
    expect(post).not.toHaveBeenCalled();
  });

  it("manda solo el código a /shopify/app/billing/claim y mientras responde está en checking", async () => {
    post.mockReturnValue(new Promise(() => {}));
    const { result, kinds } = setup();

    expect(result.current.state).toEqual({ kind: "checking" });
    // Nunca pasa por idle: quien lo usa no ve un cuadro vacío antes del aviso.
    expect(kinds).not.toContain("idle");
    expect(post).toHaveBeenCalledTimes(1);
    const [url, body] = post.mock.calls[0];
    expect(url).toMatch(/\/shopify\/app\/billing\/claim$/);
    expect(body).toStrictEqual({ code: CODE });
  });

  it("required false → not_required", async () => {
    post.mockResolvedValue({ data: { required: false, active: false, pricingUrl: null } });
    const { result, onActivated } = setup();

    await waitFor(() => expect(result.current.state).toEqual({ kind: "not_required" }));
    expect(onActivated).not.toHaveBeenCalled();
  });

  it("un 404 del reclamo (el servicio todavía no lo tiene) → not_required", async () => {
    post.mockRejectedValue(httpError(404, "Cannot POST /shopify/app/billing/claim"));
    const { result } = setup();

    await waitFor(() => expect(result.current.state).toEqual({ kind: "not_required" }));
  });

  it("required true y active false → needs_plan con pricingUrl", async () => {
    post.mockResolvedValue({ data: { required: true, active: false, pricingUrl: PRICING_URL } });
    const { result, onActivated } = setup();

    await waitFor(() => expect(result.current.state).toEqual({ kind: "needs_plan", pricingUrl: PRICING_URL }));
    expect(onActivated).not.toHaveBeenCalled();
  });

  it("needs_plan sin pricingUrl lo deja en null", async () => {
    post.mockResolvedValue({ data: { required: true, active: false } });
    const { result } = setup();

    await waitFor(() => expect(result.current.state).toEqual({ kind: "needs_plan", pricingUrl: null }));
  });

  it("active true → onActivated una vez y activated", async () => {
    post.mockResolvedValue({ data: { required: true, active: true, pricingUrl: PRICING_URL } });
    const onActivated = jest.fn().mockResolvedValue(true);
    const { result } = setup({ onActivated });

    await waitFor(() => expect(result.current.state).toEqual({ kind: "activated" }));
    expect(onActivated).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("onActivated devuelve false → error", async () => {
    post.mockResolvedValue({ data: { required: true, active: true, pricingUrl: PRICING_URL } });
    const { result } = setup({ onActivated: jest.fn().mockResolvedValue(false) });

    await waitFor(() =>
      expect(result.current.state).toEqual({
        kind: "error",
        message: "No pudimos actualizar tu sesión. Recarga la página.",
        expired: false,
      }),
    );
  });

  it("onActivated que falla → el mismo error", async () => {
    post.mockResolvedValue({ data: { required: true, active: true, pricingUrl: PRICING_URL } });
    const { result } = setup({ onActivated: jest.fn().mockRejectedValue(new Error("sin sesión")) });

    await waitFor(() =>
      expect(result.current.state).toEqual({
        kind: "error",
        message: "No pudimos actualizar tu sesión. Recarga la página.",
        expired: false,
      }),
    );
  });

  it("410 → borra el código guardado y error expired", async () => {
    window.sessionStorage.setItem(LINK_CODE_STORAGE_KEY, JSON.stringify({ code: CODE, savedAt: Date.now() }));
    post.mockRejectedValue(httpError(410, "Gone"));
    const { result } = setup();

    await waitFor(() => expect(result.current.state.kind).toBe("error"));
    expect(window.sessionStorage.getItem(LINK_CODE_STORAGE_KEY)).toBeNull();
    expect(result.current.state).toEqual({
      kind: "error",
      message: "El código venció o ya se usó. Vuelve a Shopify y toca «Vincular con mi cuenta de Powip» otra vez.",
      expired: true,
    });
  });

  it("409 con message → error con ese texto; retry vuelve a llamar", async () => {
    const message = "Tu usuario ya tiene una empresa en Powip: vincula la tienda desde la app de Powip en Shopify.";
    post.mockRejectedValueOnce(httpError(409, message));
    post.mockResolvedValueOnce({ data: { required: true, active: false, pricingUrl: PRICING_URL } });
    const { result } = setup();

    await waitFor(() => expect(result.current.state).toEqual({ kind: "error", message, expired: false }));
    expect(post).toHaveBeenCalledTimes(1);

    act(() => result.current.retry());

    await waitFor(() => expect(result.current.state).toEqual({ kind: "needs_plan", pricingUrl: PRICING_URL }));
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("503 sin message, un error de red o un 500 → el texto genérico", async () => {
    const generic = "No pudimos revisar tu plan de Shopify. Inténtalo de nuevo.";
    for (const failure of [httpError(503), new Error("Network Error"), httpError(500, "Internal server error")]) {
      post.mockReset();
      post.mockRejectedValue(failure);
      const { result, unmount } = setup();

      await waitFor(() => expect(result.current.state).toEqual({ kind: "error", message: generic, expired: false }));
      unmount();
    }
  });

  it("una respuesta con varios mensajes usa el primero", async () => {
    post.mockRejectedValue(httpError(503, ["No pudimos verificar tu plan de Shopify.", "otro"]));
    const { result } = setup();

    await waitFor(() =>
      expect(result.current.state).toEqual({
        kind: "error",
        message: "No pudimos verificar tu plan de Shopify.",
        expired: false,
      }),
    );
  });

  it("el estado no guarda el código", async () => {
    post.mockRejectedValue(httpError(410));
    const { result } = setup();

    await waitFor(() => expect(result.current.state.kind).toBe("error"));
    expect(JSON.stringify(result.current.state)).not.toContain(CODE);
  });

  describe("una sola llamada por código", () => {
    const ACTIVE = { data: { required: true, active: true, pricingUrl: PRICING_URL } };

    it("en StrictMode (monta, desmonta y vuelve a montar) llama una vez", async () => {
      post.mockResolvedValue(ACTIVE);
      const { result, onActivated } = setup({ strict: true });

      await waitFor(() => expect(result.current.state).toEqual({ kind: "activated" }));
      expect(post).toHaveBeenCalledTimes(1);
      expect(onActivated).toHaveBeenCalledTimes(1);
    });

    it("al cambiar onActivated en otro render no vuelve a llamar", async () => {
      post.mockResolvedValue(ACTIVE);
      const { result, rerender, onActivated } = setup();
      await waitFor(() => expect(result.current.state).toEqual({ kind: "activated" }));

      const nextOnActivated = jest.fn().mockResolvedValue(true);
      rerender({ code: CODE, enabled: true, onActivated: nextOnActivated });
      await act(async () => {});

      expect(result.current.state).toEqual({ kind: "activated" });
      expect(post).toHaveBeenCalledTimes(1);
      expect(onActivated).toHaveBeenCalledTimes(1);
      expect(nextOnActivated).not.toHaveBeenCalled();
    });

    it("si se deshabilita y se vuelve a habilitar con el plan ya activado, no repite ni el reclamo ni onActivated", async () => {
      post.mockResolvedValue(ACTIVE);
      const { result, rerender, onActivated } = setup();
      await waitFor(() => expect(result.current.state).toEqual({ kind: "activated" }));

      rerender({ code: CODE, enabled: false });
      expect(result.current.state).toEqual({ kind: "idle" });
      rerender({ code: CODE, enabled: true });
      await act(async () => {});

      expect(result.current.state).toEqual({ kind: "activated" });
      expect(post).toHaveBeenCalledTimes(1);
      expect(onActivated).toHaveBeenCalledTimes(1);
    });

    it("si se deshabilita y se vuelve a habilitar con la consulta en vuelo, sigue la misma", async () => {
      let resolveClaim: (value: unknown) => void = () => {};
      post.mockReturnValue(new Promise((resolve) => (resolveClaim = resolve)));
      const { result, rerender, onActivated } = setup();

      rerender({ code: CODE, enabled: false });
      rerender({ code: CODE, enabled: true });
      expect(result.current.state).toEqual({ kind: "checking" });
      await act(async () => {
        resolveClaim(ACTIVE);
      });

      await waitFor(() => expect(result.current.state).toEqual({ kind: "activated" }));
      expect(post).toHaveBeenCalledTimes(1);
      expect(onActivated).toHaveBeenCalledTimes(1);
    });

    it("sin plan o con un error, al volver a habilitarse consulta de nuevo", async () => {
      post.mockResolvedValueOnce({ data: { required: true, active: false, pricingUrl: PRICING_URL } });
      post.mockResolvedValueOnce(ACTIVE);
      const { result, rerender } = setup();
      await waitFor(() => expect(result.current.state.kind).toBe("needs_plan"));

      rerender({ code: CODE, enabled: false });
      rerender({ code: CODE, enabled: true });

      await waitFor(() => expect(result.current.state).toEqual({ kind: "activated" }));
      expect(post).toHaveBeenCalledTimes(2);
    });

    it("retry mientras revisa no manda otra consulta", async () => {
      post.mockReturnValue(new Promise(() => {}));
      const { result } = setup();

      act(() => result.current.retry());
      await act(async () => {});

      expect(result.current.state).toEqual({ kind: "checking" });
      expect(post).toHaveBeenCalledTimes(1);
    });

    it("retry solo actúa si el estado es error", async () => {
      post.mockResolvedValue({ data: { required: true, active: false, pricingUrl: PRICING_URL } });
      const { result } = setup();
      await waitFor(() => expect(result.current.state.kind).toBe("needs_plan"));

      act(() => result.current.retry());
      await act(async () => {});

      expect(result.current.state.kind).toBe("needs_plan");
      expect(post).toHaveBeenCalledTimes(1);
    });

    it("el reintento tras un fallo de la sesión vuelve a pedir y a renovar", async () => {
      post.mockResolvedValue(ACTIVE);
      const onActivated = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
      const { result } = setup({ onActivated });
      await waitFor(() => expect(result.current.state.kind).toBe("error"));

      act(() => result.current.retry());

      await waitFor(() => expect(result.current.state).toEqual({ kind: "activated" }));
      expect(post).toHaveBeenCalledTimes(2);
      expect(onActivated).toHaveBeenCalledTimes(2);
    });
  });
});
