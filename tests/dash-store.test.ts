import test from "node:test";
import assert from "node:assert/strict";
import { createDashStore, dashKey } from "../app/(app)/(shell)/dashboard/use-dash.ts";

function setup(key = dashKey("org_a", "user_a")) {
  const replies: ((response: Response) => void)[] = [];
  const store = createDashStore(key, () => new Promise<Response>((resolve) => replies.push(resolve)));
  const stop = store.subscribe(() => {});
  return { store, replies, stop };
}

test("dashboard subscriptions", async (t) => {
  Object.defineProperty(globalThis, "window", { value: new EventTarget(), configurable: true });
  const { store, replies, stop } = setup();
  t.after(stop);
  const second = store.subscribe(() => {});
  assert.equal(replies.length, 1);
  second();
  const fresh = store.reload();
  replies[1](Response.json({ value: 1 }));
  await fresh;
  const saved = store.read();
  assert.deepEqual(saved.data, { value: 1 });
  replies[0](Response.json({ value: 0 }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(store.read(), saved);
  stop();
  const leave = store.subscribe(() => {});
  t.after(leave);
  assert.equal(store.read(), saved);
  replies[2](Response.json({ value: 1 }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(store.read(), saved);
  const late = store.reload();
  leave();
  for (const key of [dashKey("org_b", "user_a"), dashKey("org_a", "user_b"), null]) {
    assert.notEqual(key, dashKey("org_a", "user_a"));
    const other = setup(key);
    other.stop();
    assert.equal(other.store.read().data, null);
  }
  replies[3](Response.json({ value: 2 }));
  await late;
  assert.equal(store.read(), saved);
  for (const status of [401, 403]) {
    const exit = store.subscribe(() => {});
    t.after(exit);
    store.setData(saved.data);
    const denied = store.reload();
    replies.at(-1)!(new Response(null, { status }));
    await denied;
    assert.deepEqual(store.read(), { data: null, failed: true });
    exit();
  }
  Reflect.deleteProperty(globalThis, "window");
});
