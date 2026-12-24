// One way of reaching a member who asked to be reminded. Add another (say, WhatsApp) as a file that
// exports a Channel, and list it in lib/notify/daily.ts; nothing else needs to know.
export type Note = { title: string; body: string; url: string };
export type Reach = { userId: string; orgId: string; dailyEmail: boolean; pushes: PushSub[] };
export type PushSub = { endpoint: string; keys: { p256dh: string; auth: string } };
export type Channel = {
  name: string;
  /** Set up on this deployment. */
  ready(): boolean;
  /** The member asked for this one. */
  wants(r: Reach): boolean;
  /** True when at least one message was accepted. */
  send(r: Reach, note: Note): Promise<boolean>;
};
