import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Frame, Page } from "@playwright/test";

/**
 * Ayudas del e2e REAL del onboarding: backend local real + Flow sandbox real.
 * Nada se simula. Las claves se leen en tiempo de ejecución de archivos locales (nunca se guardan en el repo).
 */

export const SHOTS = process.env.ONBOARDING_E2E_SHOTS ?? "";

export async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

/** Tarjetas de prueba publicadas por Flow (Perú, recurrentes): https://developers.flow.cl/docs/credentials */
export const CARD_OK = "5293138086430769";
export const CARD_REJECTED = "4551708161768059";

const rnd = (n: number) => String(Math.floor(Math.random() * 9 * 10 ** (n - 1)) + 10 ** (n - 1));

/** Datos ficticios únicos por corrida: Java ms-auth rechaza DNI/celular repetidos y dominios sin correo. */
export function newUser() {
  return {
    name: "Prueba",
    surname: "Ficticia",
    document: rnd(8),
    phone: `9${rnd(8)}`,
    district: "Miraflores",
    address: "Av. Larco 123",
    email: `powip.e2e.${Date.now()}${rnd(3)}@mailinator.com`,
    password: "Prueba-2026!",
  };
}
export type FakeUser = ReturnType<typeof newUser>;

export async function fillRegistration(page: Page, u: FakeUser) {
  await page.locator("#register-name").fill(u.name);
  await page.locator("#register-surname").fill(u.surname);
  await page.locator("#register-document").fill(u.document);
  await page.locator("#register-phone").fill(u.phone);
  await page.getByRole("button", { name: /Continuar/ }).click();
  await page.locator("#register-district").fill(u.district);
  await page.locator("#register-address").fill(u.address);
  await page.getByRole("button", { name: /Continuar/ }).click();
  await page.locator("#register-email").fill(u.email);
  await page.locator("#register-password").fill(u.password);
  await page.locator("#register-confirm").fill(u.password);
}

export async function submitRegistration(page: Page) {
  await page.getByRole("button", { name: /Crear cuenta/ }).click();
}

/** Marco del widget real de Flow (iframe de sandbox.flow.cl). */
export async function flowFrame(page: Page, timeout = 30_000): Promise<Frame> {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const f = page.frames().find((fr) => /sandbox\.flow\.cl.*subscribe-card/.test(fr.url()));
    if (f) {
      await f.locator("#card-number,[name=card-number]").first().waitFor({ timeout: 15_000 });
      return f;
    }
    await page.waitForTimeout(500);
  }
  throw new Error("No apareció el widget real de Flow");
}

/** Escribe la tarjeta en el widget real de Flow y envía. */
export async function payWithCard(page: Page, card: string) {
  const f = await flowFrame(page);
  await f.locator("#card-name,[name=card-name]").first().fill("Prueba Ficticia");
  await f.locator("#card-number,[name=card-number]").first().fill(card);
  await f.locator("#card-expiry,[name=card-expiry]").first().fill("12 / 30");
  await f.locator("#card-cvc,[name=card-cvc]").first().fill("123");
  return f;
}

export async function submitCard(f: Frame) {
  await f.locator("input[type=submit]").first().click();
}

// ---------------------------------------------------------------- base local real
const SECRETS =
  process.env.E2E_SUBS_ENV ?? "C:/Users/USUARIO/.orca/bots/toto/local-secrets/ms-subscription.env";
const INTEG_ENV =
  process.env.E2E_INTEGRATIONS_ENV ??
  "C:/Users/USUARIO/Documents/PowipClaude/proyectos/powip/ms-integrations/.env";

function envFile(path: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

/** Consulta de solo lectura a la base local (psql dentro del contenedor de Postgres). */
export function db(sql: string): string[][] {
  const e = envFile(SECRETS);
  const out = execFileSync(
    "docker",
    [
      "exec",
      "-e",
      `PGPASSWORD=${e.DATASOURCE_PASSWORD}`,
      "ms-integrations-postgres-1",
      "psql",
      "-U",
      e.DATASOURCE_USERNAME,
      "-d",
      "powip_db",
      "-At",
      "-F",
      "|",
      "-c",
      sql,
    ],
    { encoding: "utf8" },
  );
  return out
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("|"));
}

// ---------------------------------------------------------------- Flow sandbox real
export async function flowApi(path: string, params: Record<string, string | number> = {}) {
  const e = envFile(INTEG_ENV);
  const base = e.FLOW_BASE_URL || e.FLOW_API_URL || "https://sandbox.flow.cl/api";
  if (!/sandbox/.test(base)) throw new Error("Flow NO es sandbox: se aborta");
  const all: Record<string, string> = {
    apiKey: e.FLOW_API_KEY,
    ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
  };
  const keys = Object.keys(all).sort();
  const toSign = keys.map((k) => k + all[k]).join("");
  const s = createHmac("sha256", e.FLOW_SECRET_KEY).update(toSign).digest("hex");
  const qs = new URLSearchParams({ ...all, s }).toString();
  const r = await fetch(`${base}${path}?${qs}`);
  return (await r.json()) as any;
}

export interface Verified {
  subscriptions: {
    id: string;
    status: string;
    planId: string;
    customer: string;
    flowSub: string;
  }[];
  payments: { amount: number; status: string; ref: string }[];
  addOns: string[];
  flowCustomerEmails: string[];
  flowInvoices: { amount: number; status: number }[];
}

/**
 * Cruza base local y Flow sandbox para un correo: suscripciones creadas desde `since`
 * cuyo cliente en Flow tiene ese correo.
 */
export async function verifyByEmail(email: string, since: Date): Promise<Verified> {
  const p = (n: number) => String(n).padStart(2, "0");
  const ts = `${since.getFullYear()}-${p(since.getMonth() + 1)}-${p(since.getDate())} ${p(since.getHours())}:${p(since.getMinutes())}:${p(since.getSeconds())}`;
  const rows = db(
    `select id,status,plan_id,coalesce(external_customer_id,''),coalesce(external_subscription_id,'') from subscription.subscriptions where created_at >= '${ts}' order by created_at`,
  );
  const mine: Verified = {
    subscriptions: [],
    payments: [],
    addOns: [],
    flowCustomerEmails: [],
    flowInvoices: [],
  };
  for (const [id, status, planId, customer, flowSub] of rows) {
    if (!customer) continue;
    const c = await flowApi("/customer/get", { customerId: customer });
    if (c.email !== email) continue;
    mine.subscriptions.push({ id, status, planId, customer, flowSub });
    mine.flowCustomerEmails.push(c.email);
    for (const [amount, st, ref] of db(
      `select amount,status,transaction_reference from subscription.subscription_payments where subscription_id='${id}'`,
    ))
      mine.payments.push({ amount: Number(amount), status: st, ref });
    for (const [name] of db(
      `select name from subscription.subscription_add_ons where subscription_id='${id}' and end_date is null`,
    ))
      mine.addOns.push(name);
    if (flowSub) {
      const s = await flowApi("/subscription/get", { subscriptionId: flowSub });
      for (const inv of s.invoices ?? [])
        mine.flowInvoices.push({ amount: Number(inv.amount), status: inv.status });
    }
  }
  return mine;
}
