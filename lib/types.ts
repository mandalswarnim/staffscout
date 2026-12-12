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
};

export type Contact = { website?: string; email?: string; phone?: string };

export type Turn = {
  at: string;
  user: string; // hashed id, never a phone number
  role: "user" | "agent";
  text: string;
};
