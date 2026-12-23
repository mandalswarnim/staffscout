import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { createDashStore, dashKey } from "../app/(app)/(shell)/dashboard/use-dash.ts";

const member = dashKey("org_a", "user_a");

function setup(t: TestContext) {
  Object.defineProperty(globalThis, "window", { value: new EventTarget(), configurable: true });
  const replies: ((response: Response) => void)[] = [];
  const store = createDashStore(member, () => new Promise<Response>((resolve) => replies.push(resolve)));
  const stop = store.subscribe(() => {});
  t.after(() => {
    stop();
    Reflect.deleteProperty(globalThis, "window");
  });

  async function reply(index: number, value: number) {
    replies[index](Response.json({ value }));
    await new Promise((resolve) => setImmediate(resolve));
  }
  return { store, replies, stop, reply };
}

test("pages share one poll and keep the same snapshot across an unchanged refresh", async (t) => {
  const { store, replies, stop, reply } = setup(t);
  const second = store.subscribe(() => {});
  second();
  assert.equal(replies.length, 1);
  await reply(0, 1);
  const saved = store.read();
  assert.deepEqual(saved.data, { value: 1 });
  stop();
  const leave = store.subscribe(() => {});
  try {
    assert.equal(store.read(), saved);
    await reply(1, 1);
    assert.equal(store.read(), saved);
  } finally {
    leave();
  }
});

test("late dashboard responses cannot overwrite newer data", async (t) => {
  const { store, reply } = setup(t);
  void store.reload();
  await reply(1, 2);
  await reply(0, 1);
  assert.deepEqual(store.read().data, { value: 2 });
});

test("changing agency or user starts empty and invalidates outstanding requests", async (t) => {
  const { store, stop, reply } = setup(t);
  await reply(0, 1);
  void store.reload();
  stop();
  for (const key of [dashKey("org_b", "user_a"), dashKey("org_a", "user_b"), null]) {
    assert.notEqual(key, member);
    assert.equal(createDashStore(key).read().data, null);
  }
  await reply(1, 2);
  assert.deepEqual(store.read().data, { value: 1 });
});

for (const status of [401, 403]) {
  test(`dashboard clears saved data on ${status}`, async (t) => {
    const { store, replies, reply } = setup(t);
    await reply(0, 1);
    const denied = store.reload();
    replies[1](new Response(null, { status }));
    await denied;
    assert.deepEqual(store.read(), { data: null, failed: true });
  });
}
