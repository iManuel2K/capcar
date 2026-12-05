import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, test, expect } from "vitest";
const db = new PGlite();
const owner = "11111111-1111-4111-8111-111111111111",
  other = "22222222-2222-4222-8222-222222222222";
beforeAll(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;
 create table auth.users(id uuid primary key); insert into auth.users values ('${owner}'),('${other}');
 create table public.offer_clipper_connections(user_id uuid primary key);`);
  await db.exec(
    readFileSync(
      "supabase/migrations/20261205174002_clipper_private_research.sql",
      "utf8",
    ),
  );
}, 20000);
afterAll(() => db.close());
test("research is API-only, capped, private, and retry-safe", async () => {
  await db.exec("set role service_role");
  const id = "33333333-3333-4333-8333-333333333333";
  await db.query(
    "insert into offer_clipper_research(user_id,id,kind,payload) values($1,$2,'wishlist',$3)",
    [owner, id, { title: "Wheel" }],
  );
  await db.query(
    "insert into offer_clipper_research(user_id,id,kind,payload) values($1,$2,'wishlist',$3) on conflict do nothing",
    [owner, id, { title: "Retry" }],
  );
  await db.query(
    "insert into offer_clipper_research(user_id,id,kind,payload) values($1,$2,'wishlist',$3)",
    [other, id, { title: "Other wish" }],
  );
  await db.query(
    "insert into offer_clipper_research(user_id,id,kind,payload,created_at) select $1,gen_random_uuid(),'history',jsonb_build_object('query','q'||i),now()+i*interval '1 second' from generate_series(1,55) s(i)",
    [owner],
  );
  const result = await db.query<{ count: number }>(
    "select count(*)::int as count from offer_clipper_research where user_id=$1 and kind='history'",
    [owner],
  );
  expect(result.rows[0].count).toBe(50);
  expect(
    (
      await db.query(
        "select payload from offer_clipper_research where user_id=$1 and id=$2",
        [owner, id],
      )
    ).rows,
  ).toEqual([{ payload: { title: "Wheel" } }]);
  await db.query(
    "delete from offer_clipper_research where user_id=$1 and kind='history'",
    [owner],
  );
  expect(
    (
      await db.query(
        "select payload from offer_clipper_research where user_id=$1",
        [other],
      )
    ).rows,
  ).toEqual([{ payload: { title: "Other wish" } }]);
  await db.exec("reset role;set role authenticated");
  await expect(
    db.query("select * from offer_clipper_research"),
  ).rejects.toThrow();
  await expect(
    db.query("delete from offer_clipper_research"),
  ).rejects.toThrow();
  await db.exec("reset role;set role anon");
  await expect(
    db.query("select * from offer_clipper_research"),
  ).rejects.toThrow();
  await db.exec("reset role");
});
test("legacy connections do not grant research access", async () => {
  await db.query("insert into offer_clipper_connections(user_id) values($1)", [
    owner,
  ]);
  expect(
    (
      await db.query(
        "select research_access from offer_clipper_connections where user_id=$1",
        [owner],
      )
    ).rows,
  ).toEqual([{ research_access: false }]);
});
