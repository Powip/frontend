/**
 * @jest-environment node
 */
import { createAdminClient } from "@/utils/supabase/admin";
import { PATCH } from "../route";

jest.mock("@/utils/supabase/admin", () => ({ createAdminClient: jest.fn() }));

it("PATCH /leads/activations/:id no guarda la contraseña inicial", async () => {
  const updates: Record<string, unknown>[] = [];
  const chain = {
    update: (row: Record<string, unknown>) => {
      updates.push(row);
      return chain;
    },
    eq: () => chain,
    select: () => chain,
    single: async () => ({ data: { id: "act-1" }, error: null }),
    insert: async () => ({ error: null }),
  };
  (createAdminClient as jest.Mock).mockReturnValue({ from: () => chain });

  await PATCH(
    new Request("https://app.test/x", {
      method: "PATCH",
      body: JSON.stringify({ business_id: "b-1", temp_password: "987654321ana" }),
    }),
    { params: Promise.resolve({ id: "act-1" }) },
  );

  expect(updates[0]).toMatchObject({ business_id: "b-1" });
  expect(updates[0]).not.toHaveProperty("temp_password");
});
