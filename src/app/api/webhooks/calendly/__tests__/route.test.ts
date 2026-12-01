/**
 * @jest-environment node
 *
 * FEAT-23 — el webhook de Calendly solo acepta lo que firma Calendly. Antes aceptaba cualquier POST y escribía en
 * `leads` con la service role.
 */
import { createHmac } from "node:crypto";
import { createAdminClient } from "@/utils/supabase/admin";
import { POST } from "../route";

jest.mock("@/utils/supabase/admin", () => ({ createAdminClient: jest.fn() }));
const adminClient = createAdminClient as jest.MockedFunction<typeof createAdminClient>;

const KEY = "clave-de-firma-de-calendly";
const body = JSON.stringify({
  event: "invitee.created",
  payload: {
    invitee: { name: "Ana", email: "ana@correo.test", questions_and_answers: [] },
    event_type: { name: "Demo" },
    start_time: "2026-12-01T15:00:00Z",
  },
});
const now = () => Math.floor(Date.now() / 1000);
const sign = (text: string, t: number, key = KEY) =>
  `t=${t},v1=${createHmac("sha256", key).update(`${t}.${text}`).digest("hex")}`;
const call = (text: string, signature?: string) =>
  POST(
    new Request("https://app.test/api/webhooks/calendly", {
      method: "POST",
      body: text,
      headers: signature ? { "Calendly-Webhook-Signature": signature } : {},
    }),
  );

describe("POST /api/webhooks/calendly", () => {
  const inserted: Array<{ table: string; row: unknown }> = [];
  beforeEach(() => {
    inserted.length = 0;
    process.env.CALENDLY_WEBHOOK_SIGNING_KEY = KEY;
    adminClient.mockReset();
    adminClient.mockReturnValue({
      from: (table: string) => ({
        insert: (row: unknown) => {
          inserted.push({ table, row });
          const result = { data: { id: "log-1" }, error: null };
          return Object.assign(Promise.resolve(result), { select: () => ({ single: async () => result }) });
        },
        update: () => ({ eq: async () => ({ error: null }) }),
      }),
    } as unknown as ReturnType<typeof createAdminClient>);
  });
  afterEach(() => {
    delete process.env.CALENDLY_WEBHOOK_SIGNING_KEY;
    jest.restoreAllMocks();
  });

  it("con la firma de Calendly guarda el lead", async () => {
    const response = await call(body, sign(body, now()));
    expect(response.status).toBe(200);
    expect(inserted.map((i) => i.table)).toEqual(["webhook_logs", "leads"]);
  });

  it.each([
    ["sin firma", () => undefined],
    ["firmado con otra clave", () => sign(body, now(), "otra")],
    ["con la firma de otro cuerpo", () => sign("{}", now())],
    ["con una firma de hace 10 minutos", () => sign(body, now() - 600)],
    ["con una firma del futuro", () => sign(body, now() + 600)],
    ["con un header mal formado", () => "v1=zz"],
    ["con una firma de otro largo", () => `t=${now()},v1=abcd`],
  ])("%s → 401 y no escribe nada", async (_caso, signature) => {
    const response = await call(body, signature());
    expect(response.status).toBe(401);
    expect(adminClient).not.toHaveBeenCalled();
  });

  it("sin la clave configurada → 503 y no escribe nada (nunca se valida contra una clave vacía)", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    delete process.env.CALENDLY_WEBHOOK_SIGNING_KEY;
    const response = await call(body, sign(body, now(), ""));
    expect(response.status).toBe(503);
    expect(adminClient).not.toHaveBeenCalled();
  });

  it("si la base falla → 500 sin el detalle del error", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    adminClient.mockImplementation(() => {
      throw new Error("permission denied for table leads");
    });
    const response = await call(body, sign(body, now()));
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("permission denied");
  });
});
