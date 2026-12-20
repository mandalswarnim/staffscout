import type { StreamEvent } from "./types.ts";

const SORRY = "Sorry, something went wrong there. Try again in a moment.";

/**
 * A server-sent events response: one `data: <StreamEvent JSON>` per event, ending with `done` or
 * `error`. `work` gets the function to emit events with; if it throws before `done`, an error ends it.
 */
export function eventStream(work: (emit: (e: StreamEvent) => void) => Promise<unknown>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      let ended = false;
      const emit = (e: StreamEvent) => {
        if (!open || ended) return;
        if (e.type === "done" || e.type === "error") ended = true;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {
          open = false; // the browser went away
        }
      };
      try {
        await work(emit);
      } catch {
        emit({ type: "error", text: SORRY });
      }
      if (!ended) emit({ type: "error", text: SORRY });
      if (open) controller.close();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
