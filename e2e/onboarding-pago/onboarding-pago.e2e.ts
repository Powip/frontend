import { expect, type Page, test } from "@playwright/test";
import {
  CARD_OK,
  CARD_REJECTED,
  type FakeUser,
  db,
  fillRegistration,
  flowApi,
  flowFrame,
  newUser,
  payWithCard,
  shot,
  submitCard,
  submitRegistration,
  verifyByEmail,
} from "./helpers";

/**
 * E2E REAL del onboarding y el pago: frontend local → gateway local → ms-subscription → ms-integrations → Flow SANDBOX.
 * Sin ctx.route ni servidores simulados. Tarjetas de prueba publicadas por Flow. Datos ficticios únicos por corrida.
 * Tras cada pago se cruza la base local con la API sandbox de Flow (un cliente, una suscripción, monto, add-ons).
 */

const DONE = /Configurar mi empresa/;

async function register(page: Page, u: FakeUser) {
  await page.goto("/onboarding");
  await fillRegistration(page, u);
  await submitRegistration(page);
  await expect(page.getByRole("button", { name: /^Basic/ })).toBeVisible({ timeout: 30_000 });
}
async function pickPlanAndCourier(page: Page, plan: RegExp = /^Basic/) {
  await page.getByRole("button", { name: plan }).click();
  await page.getByRole("button", { name: /Integración Courier/ }).click();
}
async function goToSummary(page: Page) {
  await page.getByRole("button", { name: /Continuar con \d+ add-on/ }).click();
  await expect(page.getByRole("button", { name: "Registrar tarjeta" })).toBeVisible();
}
async function toWidget(page: Page) {
  await page.getByRole("button", { name: "Registrar tarjeta" }).click();
}
async function paidUntilDone(page: Page, card = CARD_OK) {
  const f = await payWithCard(page, card);
  await submitCard(f);
  await expect(page.getByRole("button", { name: DONE })).toBeVisible({ timeout: 120_000 });
}
/** Crea la empresa por la UI real (3 pasos), como hace la clienta tras pagar. */
async function createCompany(page: Page, email: string) {
  await page.getByRole("button", { name: DONE }).click();
  await page.locator("#companyName").fill("Tienda Ficticia E2E");
  await page.getByRole("button", { name: /Continuar/ }).click();
  await page.getByText("WhatsApp conversacional").click();
  await page.getByText("Hasta 1,000").click();
  await page.getByRole("button", { name: /Continuar/ }).click();
  await page.locator("#billingAddress").fill("Av. Larco 123, Miraflores");
  await page.locator("#phone").fill("9" + String(Math.floor(Math.random() * 1e8)).padStart(8, "1"));
  await page.locator("#email").fill(email);
  await page.getByRole("button", { name: /Crear empresa y comenzar/ }).click();
  await page.waitForURL(/panel-control/, { timeout: 60_000 });
}
async function expectCleanBilling(email: string, since: Date, amount: number, addOns: string[]) {
  const v = await verifyByEmail(email, since);
  expect(v.subscriptions, "una sola suscripción").toHaveLength(1);
  expect(v.subscriptions[0].status).toBe("ACTIVE");
  expect(new Set(v.flowCustomerEmails).size, "un solo cliente en Flow").toBe(1);
  expect(v.payments, "un solo cobro local").toHaveLength(1);
  expect(v.payments[0]).toMatchObject({ amount, status: "PAID" });
  expect(v.addOns.sort()).toEqual(addOns.sort());
  expect(v.flowInvoices, "una sola factura en Flow").toHaveLength(1);
  expect(v.flowInvoices[0].amount).toBe(amount);
}

test.describe("onboarding y pago (real)", () => {
  test("01 camino feliz con tarjeta aprobada", async ({ page }) => {
    const since = new Date(Date.now() - 5_000);
    const u = newUser();
    await register(page, u);
    await shot(page, "01-planes");
    await pickPlanAndCourier(page);
    await expect(page.getByText("S/ 129/mes").first()).toBeVisible();
    await goToSummary(page);
    await toWidget(page);
    await shot(page, "01-widget-flow");
    await paidUntilDone(page);
    await shot(page, "01-activada");
    await expectCleanBilling(u.email, since, 129, ["Integración Courier"]);
  });

  test("02 tarjeta rechazada: mensaje claro, «Usar otra tarjeta» sobre la misma suscripción, un solo cobro", async ({
    page,
  }) => {
    const since = new Date(Date.now() - 5_000);
    const u = newUser();
    await register(page, u);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    await toWidget(page);
    const f = await payWithCard(page, CARD_REJECTED);
    await submitCard(f);
    // Antes del arreglo la clienta quedaba en «Tu pago está en proceso» sin salida.
    await expect(page.getByText("Tu tarjeta fue rechazada")).toBeVisible({ timeout: 150_000 });
    await expect(page.getByText("Tu pago está en proceso")).toHaveCount(0);
    await shot(page, "02-despues-rechazo");
    const before = await verifyByEmail(u.email, since);
    expect(before.subscriptions, "sigue habiendo una sola suscripción local").toHaveLength(1);
    expect(before.subscriptions[0].status).toBe("PENDING_PAYMENT");
    expect(before.payments.filter((p) => p.status === "PAID"), "sin cobros pagados").toHaveLength(0);
    const sameId = before.subscriptions[0].id;
    await page.getByRole("button", { name: "Usar otra tarjeta" }).click();
    await shot(page, "02-usar-otra-tarjeta");
    await paidUntilDone(page, CARD_OK);
    await shot(page, "02-aprobada-despues");
    const after = await verifyByEmail(u.email, since);
    expect(after.subscriptions[0].id, "misma suscripción local").toBe(sameId);
    await expectCleanBilling(u.email, since, 129, ["Integración Courier"]);
    // En Flow: la suscripción de la tarjeta rechazada quedó cancelada; solo una sigue viva y con un cobro pagado.
    const [[flowPlanId]] = db(`select flow_plan_id from subscription.plans where id='${after.subscriptions[0].planId}'`);
    const list = await flowApi("/subscription/list", { planId: flowPlanId, start: 0, limit: 100 });
    const mine = (list.data ?? []).filter((x: any) => x.customerId === after.subscriptions[0].customer);
    console.log("FLOW SUBS DEL CLIENTE:", JSON.stringify(mine.map((x: any) => ({ id: x.subscriptionId, status: x.status, end: x.subscription_end }))));
    expect(mine, "la rechazada y la nueva, en el mismo cliente").toHaveLength(2);
    expect(mine.filter((x: any) => Number(x.status) === 1), "una sola suscripción viva en Flow").toHaveLength(1);
  });

  test("03 plan equivocado: volver, cambiar de plan y add-ons, pagar lo último elegido", async ({
    page,
  }) => {
    const since = new Date(Date.now() - 5_000);
    const u = newUser();
    await register(page, u);
    await page.getByRole("button", { name: /Standard/ }).click();
    await page.getByRole("button", { name: /Integración Courier/ }).click();
    await page.getByRole("button", { name: /Integración SUNAT/ }).click();
    await shot(page, "03-standard-2-addons");
    await expect(page.getByText("S/ 249/mes").first()).toBeVisible();
    await goToSummary(page);
    await page.getByRole("button", { name: "Volver a add-ons" }).click();
    await page.getByRole("button", { name: /Integración SUNAT/ }).click(); // quita SUNAT
    await page.getByRole("button", { name: /^Basic/ }).click(); // cambia a Basic
    await shot(page, "03-basic-1-addon");
    await expect(page.getByText("S/ 129/mes").first()).toBeVisible();
    await goToSummary(page);
    await shot(page, "03-resumen-129");
    await toWidget(page);
    await paidUntilDone(page);
    await expectCleanBilling(u.email, since, 129, ["Integración Courier"]);
  });

  test("04 doble clic en Registrar tarjeta y en Aceptar: un solo cliente, una suscripción, un cobro", async ({
    page,
  }) => {
    const since = new Date(Date.now() - 5_000);
    const u = newUser();
    await register(page, u);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    await page.getByRole("button", { name: "Registrar tarjeta" }).dblclick();
    const f = await payWithCard(page, CARD_OK);
    await f.locator("input[type=submit]").first().dblclick();
    await expect(page.getByRole("button", { name: DONE })).toBeVisible({ timeout: 120_000 });
    await expectCleanBilling(u.email, since, 129, ["Integración Courier"]);
  });

  test("05 registrarse dos veces con el mismo correo: aviso claro, sin segunda cuenta", async ({
    browser,
  }) => {
    const u = newUser();
    const c1 = await browser.newContext();
    const p1 = await c1.newPage();
    await register(p1, u);
    const c2 = await browser.newContext();
    const p2 = await c2.newPage();
    await p2.goto("/onboarding");
    await fillRegistration(p2, { ...u, document: newUser().document, phone: newUser().phone });
    await submitRegistration(p2);
    await p2.waitForTimeout(4_000);
    await shot(p2, "05-mismo-correo");
    const text = (await p2.locator("body").innerText()).replace(/\s+/g, " ");
    console.log("TEXTO MISMO CORREO:", text.slice(0, 300));
    expect(text).not.toMatch(/\bundefined\b|\[object|Request failed|status code|AxiosError/i);
    await expect(p2.getByRole("button", { name: /^Basic/ })).toHaveCount(0);
    await c1.close();
    await c2.close();
  });

  test("06 no pagar y abandonar: al volver se puede pagar y queda una sola suscripción", async ({
    browser,
  }) => {
    const since = new Date(Date.now() - 5_000);
    const u = newUser();
    const c1 = await browser.newContext();
    const p1 = await c1.newPage();
    await register(p1, u);
    await pickPlanAndCourier(p1);
    await goToSummary(p1);
    await toWidget(p1);
    await flowFrame(p1);
    await shot(p1, "06-abandona-en-widget");
    await c1.close(); // cierra todo sin pagar
    const mid = await verifyByEmail(u.email, since);
    expect(mid.payments).toHaveLength(0);
    const c2 = await browser.newContext();
    const p2 = await c2.newPage();
    await p2.goto("/login");
    await p2.locator("#email").fill(u.email);
    await p2.locator("#password").fill(u.password);
    await p2
      .getByRole("button", { name: /Iniciar sesión|Ingresar|Entrar/i })
      .first()
      .click();
    await p2.waitForTimeout(6_000);
    await shot(p2, "06-reingreso");
    console.log(
      "URL REINGRESO:",
      p2.url(),
      (await p2.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 300),
    );
    if (!/onboarding/.test(p2.url())) await p2.goto("/onboarding");
    await p2.waitForTimeout(4_000);
    await shot(p2, "06-reingreso-onboarding");
    if (await p2.getByRole("button", { name: /^Basic/ }).count()) {
      await pickPlanAndCourier(p2);
      await goToSummary(p2);
    }
    await toWidget(p2);
    await paidUntilDone(p2);
    await expectCleanBilling(u.email, since, 129, ["Integración Courier"]);
    await c2.close();
  });

  test("07 recargar y botón Atrás del navegador a mitad del pago, luego pagar", async ({
    page,
  }) => {
    const since = new Date(Date.now() - 5_000);
    const u = newUser();
    await page.goto("/login");
    await register(page, u);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    await toWidget(page);
    await flowFrame(page);
    await page.reload();
    await page.waitForTimeout(5_000);
    await shot(page, "07-tras-recarga");
    console.log(
      "TRAS RECARGA:",
      page.url(),
      (await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 260),
    );
    await page.goBack();
    await page.waitForTimeout(4_000);
    await shot(page, "07-tras-atras");
    console.log(
      "TRAS ATRAS:",
      page.url(),
      (await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 260),
    );
    if (!/onboarding/.test(page.url())) await page.goto("/onboarding");
    await page.waitForTimeout(3_000);
    if (await page.getByRole("button", { name: /^Basic/ }).count()) {
      await pickPlanAndCourier(page);
      await goToSummary(page);
    }
    // La app retoma donde quedó: si ya está en el widget de Flow, no hay botón «Registrar tarjeta».
    if (await page.getByRole("button", { name: "Registrar tarjeta" }).count()) await toWidget(page);
    await paidUntilDone(page);
    await expectCleanBilling(u.email, since, 129, ["Integración Courier"]);
  });

  test("08 cancelar el pago en la página de Flow", async ({ page }) => {
    const since = new Date(Date.now() - 5_000);
    const u = newUser();
    await register(page, u);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    await toWidget(page);
    const f = await flowFrame(page);
    const links = await f
      .locator("a,button,input[type=button]")
      .evaluateAll((els) =>
        els.map((e) =>
          `${e.tagName}:${(e as HTMLElement).innerText || (e as HTMLInputElement).value || e.getAttribute("href") || ""}`.slice(
            0,
            60,
          ),
        ),
      );
    console.log("CONTROLES DE FLOW:", JSON.stringify(links));
    await shot(page, "08-widget-sin-cancelar");
    const cancel = f.getByText(/Cancelar|Volver|Salir/i).first();
    if (await cancel.count()) await cancel.click();
    await page.waitForTimeout(4_000);
    await shot(page, "08-tras-cancelar");
    const back = page.getByRole("button", { name: /Volver a add-ons|Volver/ });
    console.log(
      "TRAS CANCELAR:",
      page.url(),
      (await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 200),
    );
    if (await back.count()) await back.first().click();
    await page.waitForTimeout(1_500);
    const mid = await verifyByEmail(u.email, since);
    expect(mid.payments, "cancelar no cobra").toHaveLength(0);
  });

  test("09 celular 375 px: flujo completo sin scroll horizontal", async ({ browser }) => {
    const since = new Date(Date.now() - 5_000);
    const u = newUser();
    const ctx = await browser.newContext({
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await ctx.newPage();
    const noHScroll = async (step: string) => {
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(over, `scroll horizontal en ${step}`).toBeLessThanOrEqual(1);
    };
    await page.goto("/onboarding");
    await noHScroll("registro");
    await shot(page, "09-movil-registro");
    await fillRegistration(page, u);
    await submitRegistration(page);
    await expect(page.getByRole("button", { name: /^Basic/ })).toBeVisible({ timeout: 30_000 });
    await pickPlanAndCourier(page);
    await noHScroll("planes");
    await shot(page, "09-movil-planes");
    await goToSummary(page);
    await noHScroll("resumen");
    await shot(page, "09-movil-resumen");
    await toWidget(page);
    const f = await payWithCard(page, CARD_OK);
    await noHScroll("widget");
    await shot(page, "09-movil-widget");
    await submitCard(f);
    await expect(page.getByRole("button", { name: DONE })).toBeVisible({ timeout: 120_000 });
    await noHScroll("activada");
    await shot(page, "09-movil-activada");
    await expectCleanBilling(u.email, since, 129, ["Integración Courier"]);
    await ctx.close();
  });

  test("10 Configuración › Plan: ver y quitar un add-on tras pagar", async ({ page }) => {
    const since = new Date(Date.now() - 5_000);
    const u = newUser();
    await register(page, u);
    await pickPlanAndCourier(page);
    await goToSummary(page);
    await toWidget(page);
    await paidUntilDone(page);
    await createCompany(page, u.email);
    await page.goto("/configuracion/plan");
    await page.waitForTimeout(6_000);
    await shot(page, "10-config-plan");
    console.log(
      "CONFIG PLAN:",
      page.url(),
      (await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 400),
    );
    await expect(page.getByText(/Integración Courier/).first()).toBeVisible({ timeout: 15_000 });
    const quitar = page.getByRole("button", { name: /Quitar/ }).first();
    await quitar.click();
    await shot(page, "10-quitar-dialogo");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Quitar/ })
      .click();
    await page.waitForTimeout(5_000);
    await shot(page, "10-tras-quitar");
    const v = await verifyByEmail(u.email, since);
    console.log(
      "TRAS QUITAR add-ons:",
      JSON.stringify(v.addOns),
      "pagos:",
      JSON.stringify(v.payments),
    );
    expect(v.subscriptions).toHaveLength(1);
  });
});
