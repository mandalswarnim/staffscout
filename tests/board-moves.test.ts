import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { applyMoves, createMover } from "../components/app/board-moves.ts";
import { createDashStore, dashKey } from "../app/(app)/(shell)/dashboard/use-dash.ts";
import type { Lead } from "../lib/types.ts";

type Status = Lead["status"];
type Row = { id: string; status: Status; contactedAt?: string };
const tick = () => new Promise((resolve) => setImmediate(resolve));

// The real shared store, with the server's answers held until the test gives them.
async function setup(t: TestContext) {
  Object.defineProperty(globalThis, "window", { value: new EventTarget(), configurable: true });
  const refreshes: ((response: Response) => void)[] = [];
  const store = createDashStore(dashKey("org", "user"), () => new Promise<Response>((r) => refreshes.push(r)));
  const stop = store.subscribe(() => {});
  t.after(() => {
    stop();
    Reflect.deleteProperty(globalThis, "window");
  });

  const answer = async (index: number, status: Status) => {
    refreshes[index](Response.json({ pipeline: [{ id: "a", status }] }));
    await tick();
  };
  const rows = () => (store.read().data as unknown as { pipeline: Row[] }).pipeline;
  const sends: { status: Status; reply: (ok: boolean) => void }[] = [];
  const mover = createMover(
    (_id, status) => new Promise((reply) => sends.push({ status, reply })),
    (id, status) => {
      store.setData((d) => d && { ...d, pipeline: applyMoves(d.pipeline, new Map([[id, status]])) });
      void store.reload();
    },
  );
  await answer(0, "new");
  const shown = () => applyMoves(rows(), mover.read())[0].status;
  const reply = async (index: number, ok: boolean) => {
    sends[index].reply(ok);
    await tick();
  };
  return { store, mover, refreshes, answer, rows, sends, shown, reply };
}

test("a move shows at once and stays when the server accepts it", async (t) => {
  const { mover, shown, rows, reply } = await setup(t);
  const done = mover.move("a", "contacted");
  assert.equal(shown(), "contacted");
  assert.equal(rows()[0].status, "new");
  await tick();
  await reply(0, true);
  assert.equal(await done, true);
  assert.equal(shown(), "contacted");
  assert.equal(rows()[0].status, "contacted");
  assert.equal(mover.read().size, 0);
});

test("a refused move goes back", async (t) => {
  const { mover, shown, reply } = await setup(t);
  const done = mover.move("a", "won");
  await tick();
  await reply(0, false);
  assert.equal(await done, false);
  assert.equal(shown(), "new");
});

test("a refresh already in flight cannot snap the card back", async (t) => {
  const { store, mover, shown, reply, answer, refreshes } = await setup(t);
  void store.reload();
  const stale = refreshes.length - 1;
  void mover.move("a", "contacted");
  await tick();
  await answer(stale, "new");
  assert.equal(shown(), "contacted", "while the move is still being sent");

  void store.reload();
  const older = refreshes.length - 1;
  await reply(0, true);
  await answer(older, "new");
  assert.equal(shown(), "contacted", "after the server has accepted it");
  await answer(refreshes.length - 1, "contacted");
  assert.equal(shown(), "contacted");
});

test("two quick moves are sent in order and the last one wins", async (t) => {
  const { mover, shown, sends, reply } = await setup(t);
  const first = mover.move("a", "contacted");
  const second = mover.move("a", "replied");
  assert.equal(shown(), "replied");
  await tick();
  assert.equal(sends.length, 1, "the second waits for the first");
  await reply(0, true);
  assert.equal(shown(), "replied");
  await reply(1, true);
  assert.deepEqual([await first, await second], [true, true]);
  assert.equal(shown(), "replied");
});

test("when the second of two moves fails, the card returns to the first", async (t) => {
  const { mover, shown, reply } = await setup(t);
  void mover.move("a", "contacted");
  const second = mover.move("a", "replied");
  await tick();
  await reply(0, true);
  await reply(1, false);
  assert.equal(await second, false);
  assert.equal(shown(), "contacted");
});

test("a failure that a later move replaces is not reported", async (t) => {
  const { mover, shown, reply } = await setup(t);
  const first = mover.move("a", "contacted");
  const second = mover.move("a", "replied");
  await tick();
  await reply(0, false);
  assert.equal(await first, true);
  assert.equal(shown(), "replied");
  await reply(1, false);
  assert.equal(await second, false);
  assert.equal(shown(), "new");
});

test("newly contacted hides the old follow-up date", () => {
  const rows: Row[] = [{ id: "a", status: "replied", contactedAt: "2026-01-01" }];
  assert.equal(applyMoves(rows, new Map([["a", "contacted"]]))[0].contactedAt, undefined);
  assert.equal(rows[0].contactedAt, "2026-01-01");
});
