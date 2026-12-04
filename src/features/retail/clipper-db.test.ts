// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
const db = new PGlite();
const owner = "11111111-1111-4111-8111-111111111111",
  other = "22222222-2222-4222-8222-222222222222";
beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated;create role service_role bypassrls;create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to authenticated,service_role;grant usage on schema public to authenticated,service_role,anon;
 insert into auth.users values ('${owner}'),('${other}');`);
  await db.exec(
    readFileSync(
      "supabase/migrations/20261204092934_offer_clipper_account.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/20261204100610_offer_clipper_shopping_assistant.sql",
      "utf8",
    ),
  );
  await db.exec(`insert into public.offer_clipper_connections(user_id,token_hash,expires_at) values ('${owner}',repeat('a',64),now()+interval '1 day'),('${other}',repeat('b',64),now()-interval '1 day');
 insert into public.offer_clipper_offers(user_id,offer_key,entry) values ('${owner}',repeat('c',64),'{}'),('${other}',repeat('d',64),'{}');`);
}, 20000);
afterAll(async () => {
  await db.close();
});
describe("offer clipper SQL isolation", () => {
  it("keeps hashes private and authenticated users scoped to their own rows", async () => {
    await db.exec(
      `set role authenticated; select set_config('request.jwt.claim.sub','${owner}',false);`,
    );
    const q = await db.query("select user_id from public.offer_clipper_offers");
    expect(q.rows).toEqual([{ user_id: owner }]);
    await expect(
      db.query("select token_hash from public.offer_clipper_connections"),
    ).rejects.toThrow();
    await expect(
      db.query(
        "select * from public.authenticate_offer_clipper(repeat('a',64))",
      ),
    ).rejects.toThrow();
    await db.exec("reset role;");
  });
  it("rejects expired tokens and enforces per-token request quota", async () => {
    await db.exec("set role service_role;");
    expect(
      (
        await db.query(
          "select * from public.authenticate_offer_clipper(repeat('b',64))",
        )
      ).rows,
    ).toEqual([]);
    expect(
      (
        await db.query<{ allowed: boolean }>(
          "select * from public.authenticate_offer_clipper(repeat('a',64))",
        )
      ).rows[0]?.allowed,
    ).toBe(true);
    await db.exec(
      "update public.offer_clipper_connections set request_count=60 where token_hash=repeat('a',64)",
    );
    expect(
      (
        await db.query<{ allowed: boolean }>(
          "select * from public.authenticate_offer_clipper(repeat('a',64))",
        )
      ).rows[0]?.allowed,
    ).toBe(false);
    await db.exec("reset role;");
  });
  it("old connecting tokens retain offer-only permissions and AI requires explicit scope", async () => {
    const scopes = await db.query<{
      garage_access: boolean;
      ai_access: boolean;
    }>(
      "select garage_access,ai_access from public.offer_clipper_connections where token_hash=repeat('a',64)",
    );
    expect(scopes.rows[0]).toEqual({ garage_access: false, ai_access: false });
    const denied = await db.query<{ allowed: boolean }>(
      `select public.consume_clipper_ai('${owner}',repeat('a',64)) as allowed`,
    );
    expect(denied.rows[0]?.allowed).toBe(false);
    await db.exec(
      `update public.offer_clipper_connections set garage_access=true,ai_access=true where user_id='${owner}'`,
    );
    expect(
      (
        await db.query<{ allowed: boolean }>(
          `select public.consume_clipper_ai('${owner}',repeat('a',64)) as allowed`,
        )
      ).rows[0]?.allowed,
    ).toBe(true);
    expect(
      (
        await db.query<{ allowed: boolean }>(
          `select public.consume_clipper_ai('${owner}',repeat('a',64)) as allowed`,
        )
      ).rows[0]?.allowed,
    ).toBe(false);
  });
  it("retains history, target and watch across price observations", async () => {
    await db.exec("set role service_role");
    const key = "f".repeat(64);
    const first = {
      price: 100,
      checkedAt: "2026-12-04T00:00:00.000Z",
      target: null,
      history: [{ price: 100, at: "2026-12-04T00:00:00.000Z" }],
    };
    const second = {
      price: 80,
      checkedAt: "2026-12-04T01:00:00.000Z",
      target: null,
      history: [{ price: 80, at: "2026-12-04T01:00:00.000Z" }],
    };
    await db.query("select public.save_clipper_observation($1,$2,$3,$4,$5)", [
      owner,
      key,
      JSON.stringify(first),
      first.checkedAt,
      null,
    ]);
    await db.query("select public.configure_clipper_watch($1,$2,$3,$4)", [
      owner,
      key,
      90,
      true,
    ]);
    await db.query("select public.save_clipper_observation($1,$2,$3,$4,$5)", [
      owner,
      key,
      JSON.stringify(second),
      second.checkedAt,
      10,
    ]);
    const row = (
      await db.query(
        "select entry,watch_enabled,alert_kind,extra_costs from public.offer_clipper_offers where user_id=$1 and offer_key=$2",
        [owner, key],
      )
    ).rows[0];
    expect(row).toMatchObject({
      entry: { target: 90, history: [{ price: 100 }, { price: 80 }] },
      watch_enabled: true,
      alert_kind: "target",
    });
    await db.query(
      "delete from public.offer_clipper_offers where user_id=$1 and offer_key=$2",
      [owner, key],
    );
    await db.exec("reset role");
  });
  it("blocks anonymous reads and enforces account capacity", async () => {
    await db.exec("set role anon");
    await expect(
      db.query("select * from public.offer_clipper_offers"),
    ).rejects.toThrow();
    await db.exec("reset role; set role service_role;");
    await db.exec(
      `insert into public.offer_clipper_offers(user_id,offer_key,entry) select '${owner}',lpad(to_hex(n),64,'0'),'{}'::jsonb from generate_series(1,99)n;`,
    );
    await expect(
      db.query(
        `insert into public.offer_clipper_offers(user_id,offer_key,entry) values ('${owner}',repeat('e',64),'{}')`,
      ),
    ).rejects.toThrow(/storage is full/);
    await db.exec(
      `insert into public.offer_clipper_offers(user_id,offer_key,entry) values ('${owner}',repeat('c',64),'{"updated":true}') on conflict(user_id,offer_key) do update set entry=excluded.entry;`,
    );
    expect(
      (
        await db.query<{ count: number }>(
          `select count(*)::int as count from public.offer_clipper_offers where user_id='${owner}'`,
        )
      ).rows[0]?.count,
    ).toBe(100);
  });
});
