import { test } from "node:test";
import assert from "node:assert/strict";
import { readReply } from "../components/app/ask-stream.ts";

function stream(data: string) {
  return new Response(new ReadableStream({
    start(controller) {
      for (const byte of new TextEncoder().encode(data)) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  }), { headers: { "Content-Type": "text/event-stream; charset=utf-8" } });
}

test("SSE survives split UTF-8, CRLF, comments and a final frame without a separator", async () => {
  const updates: unknown[] = [];
  const reply = await readReply(stream(': ping\r\n\r\ndata: {"type":"status","text":"Looking"}\r\n\r\ndata: {"type":"delta","text":"Café"}\n\ndata: {"type":"done","reply":{"parts":["Café","Ready"]}}'), e => updates.push(e));
  assert.deepEqual(updates, [{ type: "status", text: "Looking" }, { type: "delta", text: "Café" }]);
  assert.deepEqual(reply.parts, ["Café", "Ready"]);
});

test("both JSON formats work and interrupted streams never report success", async () => {
  for (const reply of ["Hello", { parts: ["Hello"] }])
    assert.deepEqual(await readReply(Response.json({ reply }), () => {}), { parts: ["Hello"] });
  await assert.rejects(readReply(stream('data: {"type":"delta","text":"Hi"}\n\n'), () => {}), /Incomplete/);
  await assert.rejects(readReply(stream('data: {"type":"error","text":"Wait"}\n\n'), () => {}), /Wait/);
});
