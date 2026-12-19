import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { schemaStatements } from "../scripts/schema-statements.mjs";

test("the deployment migration sends the entire quota function in one query", () => {
  const statements = schemaStatements(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
  const functions = statements.filter((s: string) => s.startsWith("create or replace function reserve_usage"));
  assert.equal(functions.length, 1);
  assert.match(functions[0], /return true;\s*end;\s*\$\$;$/);
  assert.throws(() => schemaStatements("select $$unfinished;"));
});
