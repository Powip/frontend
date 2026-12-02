/**
 * Tests: reintento de los bloques del superadmin — sin reintento ante 401/403/404, uno ante el resto.
 */
import { retrySuperadmin } from "../useSuperadminData";

const http = (status: number) => ({ response: { status } });

it.each([401, 403, 404])("no reintenta ante %i", (status) => {
  expect(retrySuperadmin(0, http(status))).toBe(false);
});

it("reintenta una vez ante un 500 o un corte de red", () => {
  expect(retrySuperadmin(0, http(500))).toBe(true);
  expect(retrySuperadmin(0, new Error("Network Error"))).toBe(true);
  expect(retrySuperadmin(1, http(500))).toBe(false);
});
