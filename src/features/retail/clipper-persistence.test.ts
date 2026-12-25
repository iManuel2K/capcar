// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";

const admin = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
const user = vi.hoisted(() => ({ current: vi.fn(), guard: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => admin }));
vi.mock("@/lib/supabase/current-user", () => ({ currentUser: user.current }));
vi.mock("@/lib/api/guard", async (original) => ({
  ...(await original<typeof import("@/lib/api/guard")>()),
  guardProductApi: user.guard,
}));
import {
  GET as accountGet,
  POST as accountPost,
} from "@/app/api/clipper/account/route";
import { GET as session } from "@/app/api/clipper/session/route";
import { POST as save } from "@/app/api/clipper/save/route";
import { clipperHash } from "./clipper-server";

const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const token = "cc_" + "A".repeat(43);
function request(path: string, body?: unknown, credential?: string) {
  return new Request("https://capcar.dev/api/clipper/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Origin: "https://capcar.dev",
      "Content-Type": "application/json",
      ...(credential ? { Authorization: "Bearer " + credential } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

it("persists a browser-paired eBay offer for the signed-in owner only", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to authenticated,service_role;
      grant usage on schema public to authenticated,service_role,anon;
      insert into auth.users values ('${owner}'),('${other}');`);
    for (const migration of [
      "20261204092934_offer_clipper_account.sql",
      "20261204100610_offer_clipper_shopping_assistant.sql",
      "20261205174002_clipper_private_research.sql",
    ])
      await db.exec(readFileSync(`supabase/migrations/${migration}`, "utf8"));
    await db.exec("set role service_role");

    // Only the Supabase transport and signed-in identity are fixtures. The route
    // handlers, request validation, token hashing and SQL functions are real.
    async function jsonRows(sql: string, values: unknown[]) {
      const { rows } = await db.query<{ value: Record<string, unknown> }>(
        `select to_jsonb(q) as value from (${sql}) q`,
        values,
      );
      return rows.map(({ value }) => value);
    }
    admin.rpc.mockImplementation(
      async (name: string, args: Record<string, unknown>) => {
        if (name === "authenticate_offer_clipper")
          return {
            data: await jsonRows(
              "select * from public.authenticate_offer_clipper($1)",
              [args.p_token_hash],
            ),
            error: null,
          };
        expect(name).toBe("save_clipper_observation");
        await db.query(
          "select public.save_clipper_observation($1,$2,$3,$4,$5)",
          [
            args.p_user,
            args.p_key,
            JSON.stringify(args.p_entry),
            args.p_at,
            args.p_extra,
          ],
        );
        return { data: null, error: null };
      },
    );
    admin.from.mockImplementation((table: string) => {
      expect(["offer_clipper_connections", "offer_clipper_offers"]).toContain(
        table,
      );
      return {
        upsert: async (row: Record<string, unknown>, options: unknown) => {
          expect(table).toBe("offer_clipper_connections");
          expect(options).toEqual({ onConflict: "user_id" });
          const columns = Object.keys(row);
          expect(columns.every((column) => /^[a-z_]+$/.test(column))).toBe(
            true,
          );
          await db.query(
            `insert into public.offer_clipper_connections (${columns.join(",")}) values (${columns.map((_, i) => `$${i + 1}`).join(",")}) on conflict (user_id) do update set ${columns
              .filter((column) => column !== "user_id")
              .map((column) => `${column}=excluded.${column}`)
              .join(",")}`,
            Object.values(row),
          );
          return { error: null };
        },
        select: (columns: string) => {
          expect(columns).toMatch(/^[a-z_,]+$/);
          return {
            eq: (column: string, id: string) => {
              expect(column).toBe("user_id");
              const query = `select ${columns} from public.${table} where user_id=$1`;
              return {
                maybeSingle: async () => ({
                  data: (await jsonRows(query, [id]))[0] ?? null,
                  error: null,
                }),
                order: (key: string, options: unknown) => {
                  expect(key).toBe("saved_at");
                  expect(options).toEqual({ ascending: false });
                  return {
                    limit: async (n: number) => ({
                      data: await jsonRows(
                        `${query} order by saved_at desc limit $2`,
                        [id, n],
                      ),
                      error: null,
                    }),
                  };
                },
              };
            },
          };
        },
      };
    });
    user.guard.mockResolvedValue({ ok: true, userId: owner });
    user.current.mockResolvedValue({ id: owner });
    const paired = await accountPost(
      request("account", {
        action: "pair",
        hash: clipperHash(token),
        garageAccess: true,
      }),
    );
    expect(paired.status).toBe(200);
    const approval = await paired.json();
    expect(approval).toMatchObject({ paired: true });
    expect(approval).not.toHaveProperty("token");
    const connected = await session(request("session", undefined, token));
    expect(connected.status).toBe(200);
    expect(await connected.json()).toMatchObject({ connected: true });

    const saved = await save(
      request(
        "save",
        {
          url: "https://www.ebay.de/itm/123456789012?var=456&utm_source=fixture",
          title: "BMW E90 wheels",
          price: "249.99",
          currency: "EUR",
          shipping: "0",
        },
        token,
      ),
    );
    expect(saved.status).toBe(200);
    const { key } = await saved.json();
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    const account = await accountGet();
    expect(account.status).toBe(200);
    expect(await account.json()).toMatchObject({
      connected: true,
      garageAccess: true,
      offers: [
        {
          offer_key: key,
          entry: {
            title: "BMW E90 wheels",
            url: "https://www.ebay.de/itm/123456789012?var=456",
            price: 249.99,
            currency: "EUR",
            shipping: 0,
          },
        },
      ],
    });
    user.current.mockResolvedValue({ id: other });
    const otherAccount = await accountGet();
    expect(otherAccount.status).toBe(200);
    expect(await otherAccount.json()).toMatchObject({
      connected: false,
      offers: [],
    });

    // Confirm the exact saved row is also protected by the database's RLS.
    await db.exec("reset role; set role authenticated");
    for (const [id, expected] of [
      [other, []],
      [owner, [{ offer_key: key }]],
    ]) {
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
        id,
      ]);
      expect(
        (await db.query("select offer_key from public.offer_clipper_offers"))
          .rows,
      ).toEqual(expected);
    }
  } finally {
    await db.close();
  }
}, 20000);
