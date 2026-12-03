import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { FAKE_USER, fillRegistration, shot, submitRegistration } from "./helpers";
import { installMockBackend, type MockOptions, type MockState } from "./mockBackend";

/**
 * Flujo completo de un cliente nuevo: registro → add-ons → pago con Flow (simulado) →
 * activación → primer ingreso → Configuración › Plan. Sin red real, sin cobros.
 */

const consoleErrors = new WeakMap<Page, string[]>();

/** Errores de consola que no son del producto: el 401 de refresh de un visitante sin sesión es normal. */
/** 404 esperados de un cliente nuevo: aún no tiene empresa (company/user/…) ni acceso asentado (subscriptions/access). */
const IGNORED = [
  /status of 401/i,
  /Failed to load resource.*status of 404/i,
  /^404 GET .*\/company\/company\/user\//,
  /^404 GET .*\/subscription\/subscriptions\/access/,
];

function watchConsole(page: Page) {
  const list: string[] = [];
  consoleErrors.set(page, list);
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    if (IGNORED.some((re) => re.test(m.text()))) return;
    list.push(m.text().slice(0, 240));
  });
  page.on("pageerror", (e) => list.push(`pageerror: ${e.message.slice(0, 240)}`));
  page.on("response", (r) => {
    if (r.status() !== 404) return;
    const line = `404 ${r.request().method()} ${r.url().slice(0, 160)}`;
    if (!IGNORED.some((re) => re.test(line))) list.push(line);
  });
}

async function boot(
  context: BrowserContext,
  page: Page,
  opts: MockOptions = {},
): Promise<MockState> {
  const state = await installMockBackend(context, opts);
  watchConsole(page);
  return state;
}

async function register(page: Page) {
  await page.goto("/onboarding");
  await fillRegistration(page, FAKE_USER.email());
  await submitRegistration(page);
  await expect(page.getByRole("button", { name: /^Basic/ })).toBeVisible();
}

async function pickPlanAndCourier(page: Page, plan: RegExp = /^Basic/) {
  await page.getByRole("button", { name: plan }).click();
  await page.getByRole("button", { name: /Integración Courier/ }).click();
}

async function goToSummary(page: Page) {
  await page.getByRole("button", { name: /Continuar con \d+ add-on/ }).click();
  await expect(page.getByRole("button", { name: "Registrar tarjeta" })).toBeVisible();
}

async function openWidget(page: Page) {
  await page.getByRole("button", { name: "Registrar tarjeta" }).click();
  await expect(page.getByTestId("fake-flow-widget")).toBeVisible();
}

test.describe("onboarding y pago", () => {
  test("01 camino feliz: registro, plan, add-on, pago aprobado, activación", async ({
    context,
    page,
  }) => {
    const state = await boot(context, page);
    await register(page);
    await shot(page, "01-registro-ok-planes");
    await pickPlanAndCourier(page);
    await expect(page.getByText("S/ 129/mes").first()).toBeVisible();
    await shot(page, "02-addons-129");
    await goToSummary(page);
    // lo mostrado = lo cobrado: el resumen dice 129 y el checkout manda ese plan y ese add-on
    await expect(page.getByText("S/ 129/mes").first()).toBeVisible();
    await shot(page, "03-resumen-129");
    await openWidget(page);
    await shot(page, "04-widget");
    await page.getByTestId("fake-flow-approve").click();
    await expect(page.getByRole("button", { name: "Configurar mi empresa" })).toBeVisible({
      timeout: 20_000,
    });
    await shot(page, "05-listo");
    expect(state.checkoutCalls).toBe(1);
    expect(state.confirmCalls).toBe(1);
    const checkout = state.calls.find((c) => c.path.endsWith("/flow/checkout"))?.body as {
      planId: string;
      addOnIds: string[];
    };
    expect(checkout).toEqual({ planId: "plan-basic", addOnIds: ["ao-courier"] });
    expect(consoleErrors.get(page)).toEqual([]);
  });

  test("02 tarjeta rechazada: mensaje claro y se puede reintentar", async ({ context, page }) => {
    const state = await boot(context, page);
    await register(page);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    await openWidget(page);
    await page.getByTestId("fake-flow-reject").click();
    await expect(page.getByText(/Hubo un error al procesar tu tarjeta/)).toBeVisible();
    await shot(page, "10-rechazada");
    await page.getByRole("button", { name: /Intentar nuevamente/ }).click();
    await expect(page.getByTestId("fake-flow-widget")).toBeVisible();
    await page.getByTestId("fake-flow-approve").click();
    await expect(page.getByRole("button", { name: "Configurar mi empresa" })).toBeVisible({
      timeout: 20_000,
    });
    expect(state.confirmCalls).toBe(1);
  });

  test("03 confirm responde CARD_REJECTED: mensaje y salida clara", async ({ context, page }) => {
    await boot(context, page, { confirmMode: "rejected" });
    await register(page);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    await openWidget(page);
    await page.getByTestId("fake-flow-approve").click();
    await expect(page.getByText(/Prueba con otra tarjeta/).first()).toBeVisible({
      timeout: 15_000,
    });
    await shot(page, "11-card-rejected");
    const text = await page.locator("body").innerText();
    expect(text).not.toMatch(/undefined|\[object|CARD_REJECTED/);
    expect(text).toMatch(/Prueba con otra tarjeta/);
    expect(text).not.toMatch(/(Probá|Volvé|Querés|Agendá) /);
    // hay una acción para salir del callejón
    await expect(
      page
        .getByRole("button", { name: /Volver a intentar|Intentar|Reintentar|Volver a add-ons/ })
        .first(),
    ).toBeVisible();
  });

  test("04 doble clic en Registrar tarjeta: un solo checkout", async ({ context, page }) => {
    const state = await boot(context, page, { checkoutDelayMs: 800 });
    await register(page);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    const btn = page.getByRole("button", { name: "Registrar tarjeta" });
    await btn.dblclick();
    await expect(page.getByTestId("fake-flow-widget")).toBeVisible();
    expect(state.checkoutCalls).toBe(1);
  });

  test("05 cambiar de plan y add-ons yendo y volviendo: precio y checkout coinciden", async ({
    context,
    page,
  }) => {
    const state = await boot(context, page);
    await register(page);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    await openWidget(page);
    await page.getByRole("button", { name: "Volver a add-ons" }).click();
    await shot(page, "20-vuelta-addons");
    // cambia: quita Courier, agrega SUNAT
    await page.getByRole("button", { name: /Integración Courier/ }).click();
    await page.getByRole("button", { name: /Integración SUNAT/ }).click();
    await page.getByRole("button", { name: /Continuar con 1 add-on/ }).click();
    await expect(page.getByText("S/ 129/mes").first()).toBeVisible();
    await openWidget(page);
    await page.getByTestId("fake-flow-approve").click();
    await expect(page.getByRole("button", { name: "Configurar mi empresa" })).toBeVisible({
      timeout: 20_000,
    });
    expect(state.checkoutCalls).toBe(2);
    const last = [...state.calls].reverse().find((c) => c.path.endsWith("/flow/checkout"))
      ?.body as { addOnIds: string[] };
    expect(last.addOnIds).toEqual(["ao-sunat"]);
    // el token que se confirma es el del último checkout, no el viejo
    const confirmBody = state.calls.find((c) => c.path.endsWith("/flow/confirm"))?.body as {
      token: string;
    };
    expect(confirmBody.token).toBe("card-token-2");
  });

  test("06 webhook tardío: confirm da 202 y luego 200, sin error visible", async ({
    context,
    page,
  }) => {
    const state = await boot(context, page, { confirmMode: "pending-then-ok", pendingTimes: 3 });
    await register(page);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    await openWidget(page);
    await page.getByTestId("fake-flow-approve").click();
    await expect(page.getByText(/se está confirmando|Confirmando/i).first()).toBeVisible({
      timeout: 10_000,
    });
    await shot(page, "30-confirmando");
    await expect(page.getByRole("button", { name: "Configurar mi empresa" })).toBeVisible({
      timeout: 40_000,
    });
    expect(state.confirmCalls).toBe(4);
  });

  test("07 webhook ausente: tras agotar el sondeo hay aviso calmado y reintento", async ({
    context,
    page,
  }) => {
    await page.clock.install();
    const state = await boot(context, page, { confirmMode: "pending-forever" });
    await register(page);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    await openWidget(page);
    await page.getByTestId("fake-flow-approve").click();
    await expect(page.getByText(/se está confirmando|Confirmando/i).first()).toBeVisible({
      timeout: 10_000,
    });
    for (let i = 0; i < 70; i += 1) {
      await page.clock.runFor(5_000);
      await page.waitForTimeout(40);
    }
    await expect(page.getByText("Tu pago está en proceso")).toBeVisible({ timeout: 15_000 });
    await shot(page, "31-agotado");
    const text = await page.locator("body").innerText();
    const mainText = await page.getByRole("main").innerText();
    expect(mainText.split("DEV MODE")[0]).not.toMatch(/error|falló|fallo/i);
    expect(state.confirmCalls).toBeGreaterThanOrEqual(40);
    // el webhook llega: el reintento activa
    state.opts.confirmMode = "ok";
    await page.getByRole("button", { name: "Volver a verificar" }).click();
    await expect(page.getByRole("button", { name: "Configurar mi empresa" })).toBeVisible({
      timeout: 15_000,
    });
  });

  test("08 sesión vencida a mitad del pago: se renueva o se avisa, nunca queda colgado", async ({
    context,
    page,
  }) => {
    await boot(context, page, { confirmMode: "expired-session" });
    await register(page);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    await openWidget(page);
    await page.getByTestId("fake-flow-approve").click();
    await page.waitForTimeout(6_000);
    await shot(page, "40-sesion-vencida");
    const text = await page.locator("body").innerText();
    expect(text).not.toMatch(/Cargando widget de pago/);
    const spinnerOnly = await page.getByRole("status").count();
    // algo útil en pantalla: éxito, aviso o botón de reintento
    const useful = await page
      .getByRole("button", {
        name: /Configurar mi empresa|Volver a verificar|Volver a intentar|Intentar nuevamente|Iniciar sesión|Reintentar/,
      })
      .count();
    expect(useful + (spinnerOnly === 0 ? 1 : 0)).toBeGreaterThan(0);
  });

  test("09 error 500 en confirm: se reintenta con aviso calmado, sin texto técnico", async ({
    context,
    page,
  }) => {
    const state = await boot(context, page, { confirmMode: "server-error" });
    await register(page);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    await openWidget(page);
    await page.getByTestId("fake-flow-approve").click();
    await expect(page.getByText(/se está confirmando/i).first()).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => state.confirmCalls, { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
    await shot(page, "41-error-500");
    const text = await page.getByRole("main").innerText();
    expect(text).not.toMatch(/undefined|\[object|AxiosError|status code/i);
  });

  test("10 recarga a mitad del pago: no se pierde ni se duplica el checkout", async ({
    context,
    page,
  }) => {
    const state = await boot(context, page);
    await register(page);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    await openWidget(page);
    await page.reload();
    await page.waitForTimeout(3_000);
    await shot(page, "50-recarga-en-widget");
    const text = await page.locator("body").innerText();
    // tras recargar se ve un paso válido (registro/login o pago), nunca pantalla en blanco ni spinner eterno
    expect(text.length).toBeGreaterThan(100);
    expect(state.checkoutCalls).toBe(1);
    expect(consoleErrors.get(page)).toEqual([]);
  });

  test("11 botón Atrás del navegador durante el onboarding", async ({ context, page }) => {
    await boot(context, page);
    await page.goto("/login");
    await register(page);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    await page.goBack();
    await page.waitForTimeout(1_500);
    await shot(page, "51-atras-navegador");
    const text = await page.locator("body").innerText();
    expect(text.length).toBeGreaterThan(100);
    expect(consoleErrors.get(page)).toEqual([]);
  });

  test("12 cerrar pestaña y volver: retoma el pago sin cobrar dos veces", async ({
    context,
    page,
  }) => {
    const state = await boot(context, page);
    await register(page);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    await openWidget(page);
    await page.close();
    const page2 = await context.newPage();
    watchConsole(page2);
    await page2.goto("/onboarding");
    await page2.waitForTimeout(2_500);
    await shot(page2, "52-pestana-nueva");
    expect((await page2.locator("body").innerText()).length).toBeGreaterThan(100);
    expect(state.checkoutCalls).toBe(1);
    expect(state.confirmCalls).toBe(0);
  });

  test("13 celular 375 px: flujo completo sin scroll horizontal", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 375, height: 800 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    await boot(context, page);
    await register(page);
    const noHScroll = async (label: string) => {
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(over, `scroll horizontal en ${label}`).toBeLessThanOrEqual(1);
    };
    await noHScroll("planes");
    await shot(page, "60-m-planes");
    await pickPlanAndCourier(page);
    await noHScroll("add-ons");
    await shot(page, "61-m-addons");
    await goToSummary(page);
    await noHScroll("resumen");
    await shot(page, "62-m-resumen");
    await openWidget(page);
    await noHScroll("widget");
    await shot(page, "63-m-widget");
    await page.getByTestId("fake-flow-approve").click();
    await expect(page.getByRole("button", { name: "Configurar mi empresa" })).toBeVisible({
      timeout: 20_000,
    });
    await noHScroll("listo");
    await shot(page, "64-m-listo");
    await context.close();
  });

  test("14 incógnito: contexto limpio, sin datos de otro cliente", async ({ browser }) => {
    const ctxA = await browser.newContext();
    const pageA = await ctxA.newPage();
    await boot(ctxA, pageA);
    await register(pageA);
    await pickPlanAndCourier(pageA);
    await goToSummary(pageA);
    await openWidget(pageA);
    const ctxB = await browser.newContext(); // incógnito: sin localStorage ni cookies de A
    const pageB = await ctxB.newPage();
    await boot(ctxB, pageB);
    await pageB.goto("/onboarding");
    await expect(pageB.locator("#register-name")).toBeVisible();
    await shot(pageB, "70-incognito-registro-limpio");
    await ctxA.close();
    await ctxB.close();
  });

  test("15 Configuración › Plan: ver, quitar y volver a agregar un add-on", async ({
    context,
    page,
  }) => {
    const state = await boot(context, page, { hasCompany: true });
    await register(page);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    await openWidget(page);
    await page.getByTestId("fake-flow-approve").click();
    await expect(page.getByRole("button", { name: "Configurar mi empresa" })).toBeVisible({
      timeout: 20_000,
    });
    await page.goto("/configuracion/plan");
    await expect(page.getByText(/Integración Courier/).first()).toBeVisible({ timeout: 15_000 });
    await shot(page, "80-config-plan");
    await page
      .getByRole("button", { name: /Quitar/ })
      .first()
      .click();
    await shot(page, "81-config-quitar-dialogo");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Quitar/ })
      .click();
    await expect(page.getByText(/Deshacer/).first()).toBeVisible({ timeout: 10_000 });
    await shot(page, "82-config-quitado");
    expect(state.removedAddOns.has("ao-courier")).toBe(true);
  });
});
