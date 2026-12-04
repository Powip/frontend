import axiosAuth from "@/lib/axiosAuth";
import { changeFailedAttempts, setChargeType, setOrderCourierCost } from "../courierLiquidationsService";

// FEAT-39 T5 — ms-courier valida estricto (forbidNonWhitelisted): un campo de más es un 400.
jest.mock("@/lib/axiosAuth", () => ({ __esModule: true, default: { post: jest.fn(), patch: jest.fn() } }));
jest.mock("@/lib/gateway", () => ({ GATEWAY: { courier: "http://courier" } }));

const post = jest.mocked(axiosAuth.post);
const patch = jest.mocked(axiosAuth.patch);
const base = `${(process.env.NEXT_PUBLIC_API_COURIER || "http://courier").replace(/\/$/, "")}/courier-liquidations/company/c1/guides/g1`;
beforeEach(() => {
  jest.clearAllMocks();
  post.mockResolvedValue({ data: { ok: true } });
  patch.mockResolvedValue({ data: { ok: true } });
});

it("«+1 intento» manda solo { delta }", async () => {
  await changeFailedAttempts("c1", "g1", "o1", 1);
  expect(post).toHaveBeenCalledWith(`${base}/orders/o1/failed-attempts`, { delta: 1 });
  await changeFailedAttempts("c1", "g1", "o1", -1);
  expect(post).toHaveBeenLastCalledWith(`${base}/orders/o1/failed-attempts`, { delta: -1 });
});

it("el costo del pedido manda solo { cost } (null vuelve al calculado)", async () => {
  await setOrderCourierCost("c1", "g1", "o1", 15.5);
  expect(patch).toHaveBeenCalledWith(`${base}/orders/o1/cost`, { cost: 15.5 });
  await setOrderCourierCost("c1", "g1", "o1", null);
  expect(patch).toHaveBeenLastCalledWith(`${base}/orders/o1/cost`, { cost: null });
});

it("con tipo B o C no se manda costCollection aunque venga en el cuerpo", async () => {
  await setChargeType("c1", "g1", { chargeType: "B", costCollection: "APARTE" });
  expect(patch).toHaveBeenCalledWith(`${base}/charge-type`, { chargeType: "B" });
  await setChargeType("c1", "g1", { chargeType: "A", codSubtype: "todo", costCollection: "APARTE" });
  expect(patch).toHaveBeenLastCalledWith(`${base}/charge-type`, { chargeType: "A", codSubtype: "todo", costCollection: "APARTE" });
});
