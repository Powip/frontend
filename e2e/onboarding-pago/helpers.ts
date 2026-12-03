import type { Page } from "@playwright/test";

export const SHOTS = process.env.ONBOARDING_E2E_SHOTS ?? "";

export async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

export const FAKE_USER = {
  name: "Prueba",
  surname: "Ficticia",
  document: "12345678",
  phone: "987654321",
  district: "Miraflores",
  address: "Av. Larco 123",
  email: () => `cliente.e2e.${Date.now()}@mailinator.com`,
  password: "Prueba-2026!",
};

/** Rellena el registro en sus 3 pasos y crea la cuenta. */
export async function fillRegistration(page: Page, email: string) {
  await page.locator("#register-name").fill(FAKE_USER.name);
  await page.locator("#register-surname").fill(FAKE_USER.surname);
  await page.locator("#register-document").fill(FAKE_USER.document);
  await page.locator("#register-phone").fill(FAKE_USER.phone);
  await page.getByRole("button", { name: /Continuar/ }).click();
  await page.locator("#register-district").fill(FAKE_USER.district);
  await page.locator("#register-address").fill(FAKE_USER.address);
  await page.getByRole("button", { name: /Continuar/ }).click();
  await page.locator("#register-email").fill(email);
  await page.locator("#register-password").fill(FAKE_USER.password);
  await page.locator("#register-confirm").fill(FAKE_USER.password);
}

export async function submitRegistration(page: Page) {
  await page.getByRole("button", { name: /Crear cuenta/ }).click();
}
