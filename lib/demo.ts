import { handle } from "./brain.ts";
import { db, memoryDb } from "./db.ts";
import { hashUser, redact } from "./privacy.ts";

// Only sample search results and pipeline state persist between commands.
// The demo agent never gets a reference to the shared agency store.
export async function demoReply(token: string, text: string, store = db()) {
  const id = hashUser("demo-session:" + token);
  const org = await store.ensureOrg("demo", "Demo Staffing");
  const local = memoryDb();
  const previous = await store.demoState(id);
  if (previous) {
    await local.saveSearch("demo", "demo", previous.search);
    for (const lead of previous.pipeline) await local.saveLead("demo", lead);
  }
  const reply = await handle({ org, userId: "demo", demo: true }, redact(text), local);
  await store.saveDemoState(id, {
    search: await local.getSearch("demo", "demo"),
    pipeline: await local.pipeline("demo"),
  });
  return reply;
}
