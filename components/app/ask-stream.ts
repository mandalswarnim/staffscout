import type { Reply, StreamEvent } from "../../lib/chat/types.ts";

export class ChatError extends Error {}

function finalReply(reply: Reply | string): Reply {
  const result = typeof reply === "string" ? { parts: [reply] } : reply;
  if (!Array.isArray(result?.parts) || !result.parts.length ||
      !result.parts.every(part => typeof part === "string" && part.trim())) throw new Error("Missing reply");
  return result;
}

export async function readReply(response: Response, update: (event: StreamEvent) => void): Promise<Reply> {
  if (response.status === 429) throw new ChatError("Lots of messages at once. Give it a minute, then try again.");
  if (!response.ok) throw new Error("Chat unavailable");
  if (!response.headers.get("content-type")?.includes("text/event-stream") || !response.body)
    return finalReply((await response.json()).reply);

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += value ?? "";
      if (done) buffer += "\n\n";
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop()!;
      for (const frame of frames) {
        if (frame.trimStart().startsWith("{")) return finalReply(JSON.parse(frame).reply);
        const data = frame.split(/\r?\n/).filter(line => line.startsWith("data:"))
          .map(line => line.slice(5).trimStart()).join("\n");
        if (!data) continue;
        const event: StreamEvent = JSON.parse(data);
        if (event.type === "done") return finalReply(event.reply);
        if (event.type === "error") throw new ChatError(event.text);
        if (event.type === "status" || event.type === "delta") update(event);
      }
      if (done) throw new Error("Incomplete reply");
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function ask(text: string, update: (event: StreamEvent) => void) {
  const post = (accept: string) => fetch("/api/app/brain", {
    method: "POST", headers: { "Content-Type": "application/json", Accept: accept },
    body: JSON.stringify({ text }), signal: AbortSignal.timeout(35000),
  });
  const response = await post("text/event-stream");
  // Retry only a rejected format. A broken stream may already have executed an email or stage change.
  return readReply([406, 415].includes(response.status) ? await post("application/json") : response, update);
}
