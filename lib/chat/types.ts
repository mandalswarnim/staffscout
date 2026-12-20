// lib/chat/types.ts: the contract between the agent and the chat UIs. Change only by agreement.
export type QuickReply = { label: string; send: string };
export type Reply = {
  /** 1 to 3 short messages, shown as separate bubbles in iMessage and in the app. */
  parts: string[];
  /** Up to 3 next steps: buttons in the app, numbered options in iMessage. */
  quick?: QuickReply[];
  /** For logs and the evaluation script; never shown to users. */
  meta?: { action?: string; model?: string; tokensIn?: number; tokensOut?: number; ms?: number };
};
export type StreamEvent =
  | { type: "status"; text: string }
  | { type: "delta"; text: string }
  | { type: "done"; reply: Reply }
  | { type: "error"; text: string };
