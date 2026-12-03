/** @jest-environment node */
import { NextRequest } from "next/server";
import { GET } from "../route";
import { IDENTITY_COOKIE, signIdentity } from "@/lib/server/trackingIdentity";

const LANDING = "https://www.powip.lat";

function call(origin: string | null, cookie?: string) {
  return GET(
    new NextRequest("https://app.powip.lat/api/auth/whoami", {
      headers: {
        ...(origin ? { origin } : {}),
        ...(cookie ? { cookie: `${IDENTITY_COOKIE}=${cookie}` } : {}),
      },
    }),
  );
}

describe("GET /api/auth/whoami", () => {
  const env = { ...process.env };
  beforeEach(() => {
    process.env.TRACKING_IDENTITY_SECRET = "s".repeat(40);
    process.env.NEXT_PUBLIC_LANDING_URL = LANDING;
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it("returns a signed assertion for an allowed origin with a valid identity cookie", async () => {
    const cookie = signIdentity({ userId: "u-1", email: "a@b.pe" }, Math.floor(Date.now() / 1000) + 600)!;
    const res = await call(LANDING, cookie);
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(LANDING);
    expect(res.headers.get("access-control-allow-credentials")).toBe("true");
    const { w } = await res.json();
    expect(w).toMatch(/^v1\./);
  });

  it("answers null without a session and refuses foreign or missing origins", async () => {
    expect((await (await call(LANDING)).json()).w).toBeNull();
    const cookie = signIdentity({ userId: "u-1", email: null }, Math.floor(Date.now() / 1000) + 600)!;
    const foreign = await call("https://evil.example", cookie);
    expect(foreign.status).toBe(403);
    expect(foreign.headers.get("access-control-allow-origin")).toBeNull();
    expect((await call(null, cookie)).status).toBe(403);
  });

  it("ignores a tampered cookie and emits nothing without the secret", async () => {
    expect((await (await call(LANDING, "v1.x.y")).json()).w).toBeNull();
    const cookie = signIdentity({ userId: "u-1", email: null }, Math.floor(Date.now() / 1000) + 600)!;
    delete process.env.TRACKING_IDENTITY_SECRET;
    expect((await (await call(LANDING, cookie)).json()).w).toBeNull();
  });
});
