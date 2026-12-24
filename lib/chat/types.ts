// lib/chat/types.ts: the contract between the agent and the chat UIs. Change only by agreement.
export type QuickReply = { label: string; send: string };
export type Reply = {
  /** 1 to 3 short messages, shown as separate bubbles. */
  parts: string[];
  /** Up to 3 next steps: shown as buttons. */
  quick?: QuickReply[];
  /** For logs and the evaluation script; never shown to users. */
  meta?: { action?: string; model?: string; tokensIn?: number; tokensOut?: number; ms?: number };
};
export type StreamEvent =
  | { type: "status"; text: string }
  | { type: "delta"; text: string }
  | { type: "done"; reply: Reply }
  | { type: "error"; text: string };
