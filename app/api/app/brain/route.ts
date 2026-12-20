import { chat } from "@/lib/chat/index.ts";
import { asText } from "@/lib/chat/format.ts";
import { eventStream } from "@/lib/chat/sse.ts";
import { session, unauthorized } from "@/lib/session.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// The dashboard chat: the same agent as iMessage, for the signed-in member's agency.
// POST { text }.
// - With `Accept: text/event-stream`: server-sent events, one `data: <StreamEvent JSON>` per event
//   (status while working, delta for words the AI writes), ending with `done` (or `error`).
// - Otherwise JSON { reply: Reply, text, ms }, where text is the parts joined by a blank line.
export async function POST(req: Request) {
  const me = await session();
  if (!me) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const text = String(body?.text ?? "").slice(0, 500);
  const t0 = Date.now();

  if (!(req.headers.get("accept") ?? "").includes("text/event-stream")) {
    const reply = await chat(me, text);
    return Response.json({ reply, text: asText(reply), ms: Date.now() - t0 });
  }

  return eventStream((emit) => chat(me, text, { onEvent: emit }));
}
