import type { BrowserContext, Route } from "@playwright/test";

/**
 * Backend simulado del onboarding y el pago (sin Flow real, sin cobros).
 * Se instala con `ctx.route` sobre el contexto del navegador: no toca ningún servicio local.
 * Los planes locales no tienen flowPlanId, por eso el checkout real no se puede usar en local.
 */

export const PLANS = [
  { id: "plan-basic", name: "Basic", description: "Plan Basic", price: 99, durationInDays: 30 },
  { id: "plan-medium", name: "Medium", description: "Plan Medium", price: 149, durationInDays: 30 },
  {
    id: "plan-basic-annual",
    name: "Basic Anual",
    description: "Plan Basic anual",
    price: 799,
    durationInDays: 365,
  },
];

export const ADD_ONS = [
  {
    id: "ao-courier",
    code: "courier",
    name: "Integración Courier",
    description: "Courier",
    amount: 30,
    annualAmount: 360,
    currency: "PEN",
    active: true,
  },
  {
    id: "ao-marketplace",
    code: "marketplace",
    name: "Integración Marketplace",
    description: "Marketplace",
    amount: 30,
    annualAmount: 360,
    currency: "PEN",
    active: true,
  },
  {
    id: "ao-sunat",
    code: "sunat",
    name: "Integración SUNAT",
    description: "SUNAT",
    amount: 30,
    annualAmount: 360,
    currency: "PEN",
    active: true,
  },
];

/** Cómo responde /flow/confirm. */
export type ConfirmMode =
  | "ok" // 200 con la suscripción activa
  | "pending-then-ok" // 202 `pendingTimes` veces y luego 200
  | "pending-forever" // siempre 202 (webhook ausente)
  | "rejected" // 422 CARD_REJECTED
  | "expired-session" // 401 una vez
  | "server-error"; // 500

export interface MockOptions {
  /** Cliente que ya configuró su empresa (primer ingreso hecho). */
  hasCompany?: boolean;
  confirmMode?: ConfirmMode;
  pendingTimes?: number;
  confirmDelayMs?: number;
  checkoutDelayMs?: number;
  checkoutError?: { status: number; code: string } | null;
  /** Si es true, /subscriptions/me ya devuelve ACTIVE aunque confirm no haya llegado (webhook llegó). */
  webhookActivates?: boolean;
}

export interface MockState {
  opts: Required<MockOptions>;
  calls: { method: string; path: string; body?: unknown; at: number }[];
  users: Map<string, { id: string; email: string; password: string; name: string }>;
  checkout: { subscriptionId: string; planId: string; addOnIds: string[]; token: string } | null;
  subscription: Record<string, unknown> | null;
  tokenCounter: number;
  confirmCalls: number;
  checkoutCalls: number;
  activeToken: string | null;
  /** Add-ons dados de baja en Configuración › Plan (id → último día). */
  removedAddOns: Map<string, string>;
  addedAddOns: Set<string>;
  planChangeTo: string | null;
  /** Quien hizo login: la cookie de refresh simulada devuelve su token. */
  sessionUserId: string | null;
}

/** El front manda cookies (withCredentials): CORS exige el origen exacto y allow-credentials. */
const CORS = {
  "access-control-allow-origin": process.env.ONBOARDING_E2E_URL ?? "http://localhost:3095",
  "access-control-allow-credentials": "true",
  "access-control-allow-headers": "authorization,content-type",
  "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
};

function b64(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj)).toString("base64url");
}

export function fakeJwt(user: { id: string; email: string; name: string }, ttlSec = 3600): string {
  const now = Math.floor(Date.now() / 1000);
  return [
    b64({ alg: "none", typ: "JWT" }),
    b64({
      id: user.id,
      email: user.email,
      name: user.name,
      surname: "Prueba",
      role: "ADMINISTRADOR",
      permissions: [],
      iat: now,
      exp: now + ttlSec,
    }),
    "sig",
  ].join(".");
}

export function newState(opts: MockOptions = {}): MockState {
  return {
    opts: {
      confirmMode: opts.confirmMode ?? "ok",
      pendingTimes: opts.pendingTimes ?? 2,
      confirmDelayMs: opts.confirmDelayMs ?? 0,
      checkoutDelayMs: opts.checkoutDelayMs ?? 0,
      checkoutError: opts.checkoutError ?? null,
      webhookActivates: opts.webhookActivates ?? false,
    },
    calls: [],
    users: new Map(),
    checkout: null,
    subscription: null,
    tokenCounter: 0,
    confirmCalls: 0,
    checkoutCalls: 0,
    activeToken: null,
    removedAddOns: new Map(),
    addedAddOns: new Set(),
    planChangeTo: null,
    sessionUserId: null,
  };
}

function json(route: Route, status: number, body: unknown) {
  return route.fulfill({
    status,
    headers: { ...CORS, "content-type": "application/json" },
    body: body === undefined ? "" : JSON.stringify(body),
  });
}

function activeSubscription(state: MockState) {
  const c = state.checkout;
  const plan = PLANS.find((p) => p.id === c?.planId) ?? PLANS[0];
  const addOns = ADD_ONS.filter((a) => c?.addOnIds.includes(a.id)).map((a) => ({
    code: a.code,
    name: a.name,
    amount: plan.durationInDays >= 365 ? a.annualAmount : a.amount,
  }));
  return {
    id: c?.subscriptionId ?? "sub-1",
    status: "ACTIVE",
    gateway: "FLOW",
    autoRenewal: true,
    startDate: new Date().toISOString().slice(0, 10),
    endDate: null,
    plan: { id: plan.id, name: plan.name, price: plan.price, durationInDays: plan.durationInDays },
    addOns,
  };
}

/** Instala todas las rutas simuladas y devuelve el estado para inspeccionar llamadas. */
export async function installMockBackend(
  ctx: BrowserContext,
  opts: MockOptions = {},
): Promise<MockState> {
  const state = newState(opts);

  // 1) Registro (ms-auth vía proxy 3999) y login (proxy de la app, mismo origen).
  await ctx.route(/\/api\/v1\/auth\/register/, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const body = req.postDataJSON() as { email: string; password: string; name: string };
    state.calls.push({
      method: "POST",
      path: "/auth/register",
      body: { ...body, password: "***" },
      at: Date.now(),
    });
    if ([...state.users.values()].some((u) => u.email === body.email)) {
      return json(route, 409, { message: "El correo ya está registrado" });
    }
    const id = `user-${state.users.size + 1}-e2e`;
    state.users.set(id, { id, email: body.email, password: body.password, name: body.name });
    return json(route, 201, { userId: id });
  });

  await ctx.route(/\/api\/auth\/login$/, async (route) => {
    const body = route.request().postDataJSON() as { email: string; password: string };
    state.calls.push({ method: "POST", path: "/api/auth/login", at: Date.now() });
    const user = [...state.users.values()].find(
      (u) => u.email === body.email && u.password === body.password,
    );
    if (!user) return json(route, 401, { message: "Bad credentials" });
    state.sessionUserId = user.id;
    return json(route, 200, { accessToken: fakeJwt(user) });
  });

  await ctx.route(/\/api\/auth\/(refresh|whoami)$/, (route) => {
    const user = state.sessionUserId ? state.users.get(state.sessionUserId) : undefined;
    if (!user) return json(route, 401, { message: "sin sesión" });
    return json(route, 200, { accessToken: fakeJwt(user) });
  });
  await ctx.route(/\/api\/auth\/logout$/, (route) => json(route, 200, {}));

  // 2) Gateway: todo lo desconocido responde vacío, lo de suscripción es simulado.
  await ctx.route(/localhost:4084\//, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const record = (body?: unknown) =>
      state.calls.push({ method: req.method(), path, body, at: Date.now() });

    if (path === "/subscription/plans") return json(route, 200, PLANS);
    if (path === "/subscription/add-ons") return json(route, 200, ADD_ONS);

    if (path === "/subscription/subscriptions/flow/checkout") {
      const body = req.postDataJSON() as { planId: string; addOnIds: string[] };
      record(body);
      state.checkoutCalls += 1;
      if (state.opts.checkoutDelayMs)
        await new Promise((r) => setTimeout(r, state.opts.checkoutDelayMs));
      const err = state.opts.checkoutError;
      if (err) return json(route, err.status, { code: err.code, error: err.code });
      if (state.subscription)
        return json(route, 409, { code: "ALREADY_SUBSCRIBED", error: "ALREADY_SUBSCRIBED" });
      state.tokenCounter += 1;
      state.activeToken = `card-token-${state.tokenCounter}`;
      state.checkout = {
        subscriptionId: state.checkout?.subscriptionId ?? "sub-e2e-1",
        planId: body.planId,
        addOnIds: body.addOnIds,
        token: state.activeToken,
      };
      return json(route, 200, {
        subscriptionId: state.checkout.subscriptionId,
        status: "PENDING_PAYMENT",
        redirectUrl: "https://sandbox.flow.cl/app/web/pay-card.php?token=redirect-e2e",
        cardToken: state.activeToken,
      });
    }

    if (path === "/subscription/subscriptions/flow/confirm") {
      const body = req.postDataJSON() as { token: string };
      record(body);
      state.confirmCalls += 1;
      if (state.opts.confirmDelayMs)
        await new Promise((r) => setTimeout(r, state.opts.confirmDelayMs));
      const n = state.confirmCalls;
      switch (state.opts.confirmMode) {
        case "rejected":
          return json(route, 422, { code: "CARD_REJECTED", error: "CARD_REJECTED" });
        case "server-error":
          return json(route, 500, { error: "boom" });
        case "expired-session":
          if (n === 1) return json(route, 401, { message: "expired" });
          break;
        case "pending-forever":
          return json(route, 202, { status: "CARD_PENDING" });
        case "pending-then-ok":
          if (n <= state.opts.pendingTimes) return json(route, 202, { status: "CARD_PENDING" });
          break;
        default:
          break;
      }
      state.subscription = activeSubscription(state);
      return json(route, 200, state.subscription);
    }

    if (path === "/subscription/subscriptions/me") {
      record();
      if (!state.subscription && state.opts.webhookActivates && state.checkout) {
        state.subscription = activeSubscription(state);
      }
      return json(route, 200, state.subscription);
    }

    if (path.startsWith("/subscription/subscriptions/billing")) {
      record(req.method() === "GET" ? undefined : req.postDataJSON?.());
      return handleBilling(route, req.method(), path, state);
    }

    if (path === "/subscription/subscriptions/access") return json(route, 404, {});
    if (/\/company\/company\/user\//.test(path)) {
      return opts.hasCompany
        ? json(route, 200, {
            id: "co-1",
            name: "Tienda Ficticia SAC",
            user_id: "user-1-e2e",
            stores: [],
            onboarding_sales_channels: ["WhatsApp conversacional"],
            monthly_order_volume: "UP_TO_1000",
          })
        : json(route, 404, {});
    }
    return json(route, 404, {});
  });

  // 3) Widget de Flow simulado: dos botones controlan la tarjeta (aprobada o rechazada).
  await ctx.route(/flow-1\.1\.0\.min\.js/, (route) =>
    route.fulfill({
      status: 200,
      headers: { "content-type": "application/javascript" },
      body: `
window.Flow = function () {
  var pending;
  return {
    elements: function () {
      return {
        create: function () {
          return {
            mount: function (sel, token) {
              var el = document.querySelector(sel);
              el.innerHTML =
                '<div data-testid="fake-flow-widget"><p>Widget Flow simulado (token ' + token + ')</p>' +
                '<button type="button" data-testid="fake-flow-approve">Tarjeta aprobada</button> ' +
                '<button type="button" data-testid="fake-flow-reject">Tarjeta rechazada</button></div>';
              el.querySelector('[data-testid=fake-flow-approve]').onclick = function () { pending.resolve(); };
              el.querySelector('[data-testid=fake-flow-reject]').onclick = function () { pending.reject(new Error('rejected')); };
            }
          };
        }
      };
    },
    handleCardSubscribed: function () {
      return new Promise(function (resolve, reject) { pending = { resolve: resolve, reject: reject }; });
    }
  };
};`,
    }),
  );

  // 4) Cualquier otro host externo (Flow redirect, analítica) se corta para que no haya red real.
  await ctx.route(/sandbox\.flow\.cl\/app\/web/, (route) =>
    route.fulfill({
      status: 200,
      headers: { "content-type": "text/html" },
      body: '<html><body><h1 data-testid="flow-redirect">Flow simulado</h1></body></html>',
    }),
  );

  return state;
}

const IN_30 = () => new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);

function billingBody(state: MockState) {
  const sub = state.subscription as ReturnType<typeof activeSubscription> | null;
  if (!sub) return null;
  const owned = new Set([...(state.checkout?.addOnIds ?? []), ...state.addedAddOns]);
  const addOns = ADD_ONS.filter((a) => owned.has(a.id)).map((a) => ({
    id: a.id,
    code: a.code,
    name: a.name,
    amount: a.amount,
    endsOn: state.removedAddOns.get(a.id) ?? null,
  }));
  const keep = addOns.filter((a) => !a.endsOn).reduce((n, a) => n + a.amount, 0);
  const planPrice =
    PLANS.find((p) => p.id === (state.planChangeTo ?? sub.plan.id))?.price ?? sub.plan.price;
  return {
    mode: "FLOW_ACTIVE",
    isOwner: true,
    currency: "PEN",
    plan: sub.plan,
    paidUntil: IN_30(),
    nextChargeDate: IN_30(),
    nextChargeTotal: sub.plan.price + keep,
    firstChargeDate: null,
    pendingPlan: state.planChangeTo
      ? {
          planId: state.planChangeTo,
          name: PLANS.find((p) => p.id === state.planChangeTo)?.name,
          price: planPrice,
          startsOn: IN_30(),
        }
      : null,
    addOns,
    payments: [
      { date: new Date().toISOString().slice(0, 10), amount: sub.plan.price, status: "PAID" },
    ],
    availablePlans: PLANS.filter((p) => p.durationInDays === sub.plan.durationInDays),
    availableAddOns: ADD_ONS.filter((a) => !owned.has(a.id) || state.removedAddOns.has(a.id)).map(
      (a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        description: a.description,
        amount: a.amount,
      }),
    ),
  };
}

function handleBilling(route: Route, method: string, path: string, state: MockState) {
  const rest = path.replace("/subscription/subscriptions/billing", "");
  const addOnMatch = rest.match(/^\/add-ons\/?(.*)$/);
  if (method === "GET" && rest === "") return json(route, 200, billingBody(state));
  if (addOnMatch && method === "DELETE") {
    state.removedAddOns.set(addOnMatch[1], IN_30());
    return json(route, 200, billingBody(state));
  }
  if (rest === "/add-ons" && method === "POST") {
    const { addOnId } = route.request().postDataJSON() as { addOnId: string };
    state.removedAddOns.delete(addOnId);
    state.addedAddOns.add(addOnId);
    return json(route, 200, billingBody(state));
  }
  if (rest === "/change-plan/preview") {
    return json(route, 200, {
      direction: "UP",
      balance: 25,
      currency: "PEN",
      startsOn: null,
      nextChargeTotal: null,
    });
  }
  if (rest === "/change-plan" && method === "POST") {
    state.planChangeTo = (route.request().postDataJSON() as { planId: string }).planId;
    return json(route, 200, billingBody(state));
  }
  return json(route, 404, {});
}
