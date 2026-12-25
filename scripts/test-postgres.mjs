// Runs the Postgres and transfer-budget tests on a throwaway local database: `npm run test:pg`.
// Needs Postgres on this machine (LOCAL_PG_URL, default postgres://127.0.0.1:5432/postgres).
// Neon's driver speaks SQL over HTTP, so this answers that protocol in front of the local database
// and counts the bytes sent back, which is what Neon bills as network transfer. Never uses Neon.
import http from "node:http";
import { spawn } from "node:child_process";
import pg from "pg";

const base = new URL(process.env.LOCAL_PG_URL || "postgres://127.0.0.1:5432/postgres");
if (!["127.0.0.1", "localhost", "[::1]"].includes(base.hostname)) {
  console.error("LOCAL_PG_URL must be a database on this machine.");
  process.exit(1);
}
base.username ||= process.env.USER ?? "";
const name = `staffscout_test_${process.pid}`;
const admin = new pg.Client({ connectionString: base.href });
await admin.connect();
await admin.query(`create database ${name}`);
const own = new URL(base);
own.pathname = `/${name}`;
const pool = new pg.Pool({ connectionString: own.href, max: 10 });
pool.on("error", () => {}); // an idle connection cut off when the database is dropped at the end

let bytes = 0;
const text = { getTypeParser: () => (v) => v };
async function run(client, q) {
  const r = await client.query({ text: q.query, values: q.params ?? [], rowMode: "array", types: text });
  return { command: r.command, rowCount: r.rowCount, rows: r.rows, rowAsArray: true, fields: r.fields.map((f) => ({ name: f.name, dataTypeID: f.dataTypeID })) };
}
const server = http.createServer(async (req, res) => {
  if (req.url === "/bytes") return res.end(String(bytes));
  let body = "";
  for await (const chunk of req) body += chunk;
  const q = JSON.parse(body);
  const client = await pool.connect();
  try {
    let out;
    if (q.queries) {
      out = { results: [] };
      await client.query("begin");
      for (const one of q.queries) out.results.push(await run(client, one));
      await client.query("commit");
    } else out = await run(client, q);
    const json = JSON.stringify(out);
    bytes += Buffer.byteLength(json);
    res.setHeader("content-type", "application/json");
    res.end(json);
  } catch (e) {
    await client.query("rollback").catch(() => {});
    res.statusCode = 400;
    res.end(JSON.stringify({ message: e.message, code: e.code }));
  } finally {
    client.release();
  }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const local = `http://127.0.0.1:${server.address().port}`;
const url = "postgresql://local:local@local.localhost/test"; // only its shape matters: every query goes to `local`
const node = (args, env) =>
  new Promise((ok) => {
    const child = spawn(process.execPath, ["--no-warnings", "--import", "./scripts/local-neon.mjs", ...args], { stdio: "inherit", env: { ...process.env, LOCAL_NEON: local, ...env } });
    child.on("exit", (code) => ok(code ?? 1));
  });
let code = 1;
try {
  code = await node(["scripts/migrate.mjs", "--required"], { DATABASE_URL: url });
  // Twice: every deploy runs the schema again.
  code ||= await node(["scripts/migrate.mjs", "--required"], { DATABASE_URL: url });
  // The founder's usage report runs against an empty database.
  code ||= await node(["--experimental-strip-types", "scripts/usage.ts"], { DATABASE_URL: url });
  // And with fictional messages and replies, some saved before reasons were recorded.
  const lead = (id, data) => pool.query("insert into leads (org_id, id, data) values ('org_usage', $1, $2)", [id, JSON.stringify({ id, status: "contacted", ...data })]);
  await pool.query("insert into orgs (id, name, trial_ends_at) values ('org_usage', 'Usage Test', now())");
  await lead("u1", { sector: "hotel", sends: [{ at: "2026-12-01", reason: "hiring", followUp: 0, text: "x" }, { at: "2026-12-04", reason: "hiring", followUp: 1, text: "x" }], replies: [{ at: "2026-12-05", sentAt: "2026-12-04", outcome: "rates" }] });
  await lead("u2", { sector: "events", sends: [{ at: "2026-12-02", text: "x" }] });
  await lead("u3", { sector: "events" });
  code ||= await node(["--experimental-strip-types", "scripts/usage.ts"], { DATABASE_URL: url });
  await pool.query("delete from leads where org_id = 'org_usage'");
  await pool.query("delete from orgs where id = 'org_usage'");
  code ||= await node(["--experimental-strip-types", "--test", "--test-concurrency=1", "tests/postgres.test.ts", "tests/transfer.test.ts"], { DATABASE_URL: "", TEST_DATABASE_URL: url });
} finally {
  server.close();
  await pool.end();
  await admin.query(`drop database ${name} with (force)`);
  await admin.end();
}
process.exit(code);
