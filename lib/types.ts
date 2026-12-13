export type JobAd = {
  id: string;
  title: string;
  company: string;
  location: string;
  created: string; // ISO date
  url?: string;
  salary?: string;
  description?: string;
};

export type Lead = {
  id: string; // stable slug of the company name
  company: string;
  location: string;
  roles: string[]; // job titles they are hiring for
  adCount: number;
  newestAd: string; // ISO date
  sector: "hotel" | "restaurant" | "events" | "security" | "other";
  score: number; // 0-100
  why: string; // one-line reason, used as the pitch hook
  url?: string;
  status: "new" | "drafted" | "contacted" | "replied" | "meeting" | "won" | "lost";
  draft?: string;
  contact?: Contact;
  draftedBy?: string; // model and latency of the last draft; empty for the template
  owner?: string; // Clerk user id of the team member who first worked the lead
};

export type Contact = { website?: string; email?: string; phone?: string };

export type Turn = {
  at: string;
  user: string; // Clerk user id or "demo", never a phone number
  role: "user" | "agent";
  text: string;
};

// What goes into every pitch, email and call script. Set per agency in /settings.
export type Profile = {
  name: string;
  senderName: string;
  pitch: string;
  proof: string;
  replyTo: string;
  outreachLive: boolean;
};

// One agency: a Clerk organization plus its billing state.
export type Org = Profile & {
  id: string;
  trialEndsAt: string; // ISO date
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  subStatus?: string; // Stripe subscription status
  periodEnd?: string; // ISO date
};
