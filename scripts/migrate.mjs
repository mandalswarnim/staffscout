// Applies db/schema.sql to DATABASE_URL. Every statement is idempotent, so it runs on each deploy
// (see the vercel-build script). A production build without a database fails here, on purpose,
// rather than deploying an app that cannot start.
import { readFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) {
  if (process.env.VERCEL_ENV === "production" || process.argv.includes("--required")) {
    console.error("DATABASE_URL is not set: cannot migrate.");
    process.exit(1);
  }
  console.warn("DATABASE_URL is not set: skipping migration.");
  process.exit(0);
}
const sql = neon(url);
const statements = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8")
  .replace(/--.*$/gm, "")
  .split(/;\s*$/m)
  .map((s) => s.trim())
  .filter(Boolean);
for (const s of statements) await sql.query(s);
console.log(`Database schema up to date (${statements.length} statements).`);
