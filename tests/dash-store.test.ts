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

test("pages share one request and keep the same snapshot across an unchanged refresh", async (t) => {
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

for (const status of [401, 402, 403]) {
  test(`dashboard clears saved data on ${status}`, async (t) => {
    const { store, replies, reply } = setup(t);
    await reply(0, 1);
    const denied = store.reload();
    replies[1](new Response(null, { status }));
    await denied;
    assert.deepEqual(store.read(), { data: null, failed: true });
  });
}

test("idle tabs never poll and activity only refreshes stale data once", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"] });
  const { replies, reply, stop } = setup(t);
  await reply(0, 1);
  t.mock.timers.tick(119_999);
  window.dispatchEvent(new Event("keydown"));
  assert.equal(replies.length, 1);
  t.mock.timers.tick(1);
  window.dispatchEvent(new Event("pointerdown"));
  window.dispatchEvent(new Event("scroll"));
  assert.equal(replies.length, 2);
  await reply(1, 2);
  t.mock.timers.tick(3_600_000);
  assert.equal(replies.length, 2);
  window.dispatchEvent(new Event("focus"));
  assert.equal(replies.length, 3);
  await reply(2, 3);
  stop();
  t.mock.timers.tick(120_000);
  window.dispatchEvent(new Event("focus"));
  assert.equal(replies.length, 3);
});

test("hidden tabs defer changes and refresh once on return", async (t) => {
  const page = Object.assign(new EventTarget(), { hidden: true });
  Object.defineProperty(globalThis, "document", { value: page, configurable: true });
  t.after(() => Reflect.deleteProperty(globalThis, "document"));
  const { replies, reply } = setup(t);
  assert.equal(replies.length, 0);
  page.hidden = false;
  page.dispatchEvent(new Event("visibilitychange"));
  await reply(0, 1);
  page.hidden = true;
  window.dispatchEvent(new Event("staffscout:changed"));
  assert.equal(replies.length, 1);
  page.hidden = false;
  page.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("focus"));
  assert.equal(replies.length, 2);
  await reply(1, 2);
  window.dispatchEvent(new Event("staffscout:changed"));
  assert.equal(replies.length, 3);
});

test("an unchanged dashboard costs an empty 304, and a local change always asks for the full copy", async (t) => {
  const asked: (string | undefined)[] = [];
  Object.defineProperty(globalThis, "window", { value: new EventTarget(), configurable: true });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const store = createDashStore(member, (async (_url: string, init?: RequestInit) => {
    const tag = (init?.headers as Record<string, string> | undefined)?.["If-None-Match"];
    asked.push(tag);
    return tag === '"a"' ? new Response(null, { status: 304 }) : Response.json({ value: 1 }, { headers: { ETag: '"a"' } });
  }) as typeof fetch);
  const stop = store.subscribe(() => {});
  t.after(() => {
    stop();
    Reflect.deleteProperty(globalThis, "window");
  });
  await settle();
  const saved = store.read();
  await store.reload();
  assert.equal(store.read(), saved, "the same snapshot, not an error or an empty page");
  store.setData((d) => d && { ...d });
  await store.reload();
  assert.deepEqual(asked, [undefined, '"a"', undefined]);
});
