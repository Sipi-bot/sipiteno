import assert from "node:assert/strict";
import { getSql, ensureSchema } from "../api/_lib/pg.mjs";

const env = {
  SOS_SUPABASE_URL: "https://supabase.example.invalid",
  SOS_SUPABASE_KEY: "public-test",
  SOS_DB_KEY: "server-test",
  DATABASE_URL_POSTGRES_URL: "postgresql://unused.invalid/neon",
};
assert.equal(getSql({ DATABASE_URL_POSTGRES_URL: env.DATABASE_URL_POSTGRES_URL }), null);

const calls = [];
let fail = false;
const sql = getSql(env, async (url, init) => {
  calls.push({ url, body: JSON.parse(init.body) });
  if (fail) return new Response(JSON.stringify({ code: "42501", message: "secret details" }), { status: 403 });
  return Response.json([{ at: "2026-12-31T20:00:00+00:00", calls: 2 }]);
});
await ensureSchema(sql);
assert.equal(calls.length, 0);
const id = "quote ' and $1";
const rows = await sql`SELECT COUNT(*) AS calls FROM public.call_log WHERE route = ${id}`;
assert.equal(calls[0].url, "https://supabase.example.invalid/rest/v1/rpc/sos_sipiteno_pg");
assert.deepEqual(calls[0].body, {
  p_key: "server-test",
  p_query: "SELECT COUNT(*) AS calls FROM public.call_log WHERE route = $1",
  p_params: [id],
});
assert.ok(rows[0].at instanceof Date);
assert.equal(rows[0].calls, "2");
fail = true;
await assert.rejects(() => sql`SELECT 1 AS ok`, (e) => e.code === "42501" && !e.message.includes("secret details"));
console.log("supabase persistence tests passed");
