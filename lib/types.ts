import type { ReasonKind } from "./reason.ts";
import type { Outcome } from "./replies.ts";

export type JobAd = {
  id: string;
  title: string;
  company: string;
  location: string;
  created: string; // ISO date
  url?: string;
  salary?: string;
  description?: string;
  lat?: number;
  lon?: number;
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
  subject?: string; // the email subject, when the agency edited it
  contact?: Contact;
  draftedBy?: string; // model and latency of the last draft; empty for the template
  owner?: string; // Clerk user id of the team member who first worked the lead
  // From the nightly venue store (absent on leads from a live search):
  venueId?: string;
  postcode?: string;
  lat?: number;
  lon?: number;
  signals?: Signal[];
  people?: Person[]; // who to ask for, with where the name came from
  known?: Contact; // contact details a source already gave; merged into `contact` on lookup
  limitedCompany?: boolean;
  /** Confirmed at Companies House as a hospitality business. */
  verified?: boolean;
  /** An event staffing firm that is hiring: the agency would supply it as a subcontractor. */
  subcontract?: boolean;
  contactedAt?: string; // ISO: when it was last contacted, for follow-ups (lib/followup.ts)
  followUps?: number; // follow-ups sent since the first message
  followUpAt?: string | null; // the member's own choice of when to follow up; null for never
  /**
   * Messages the member says they sent from their own email, newest last (at most 10). `reason` is why
   * it said it was writing; `followUp` is 0 for a first message, 1 for the first follow-up...
   */
  sends?: { at: string; by: string; to?: string; subject: string; text: string; reason?: ReasonKind; followUp?: number }[];
  /**
   * What the venue said, newest last (at most 10): the outcome only, never its words. `sentAt` is the
   * message it answered; `reason` and `followUp` are copied from that message.
   */
  replies?: { at: string; by: string; outcome: Outcome; sentAt?: string; reason?: ReasonKind; followUp?: number }[];
  /** When to look at this venue again after a reply ("not now": in a month). Any stage move clears it. */
  checkInAt?: string;
  /** They asked this agency not to email them: no address is shown for this venue. */
  doNotEmail?: { at: string; emails: string[] };
  /** The venue pointed the member to this address, so the next message says so. */
  referred?: boolean;
  /** Why the current draft says it is writing. */
  draftReason?: ReasonKind;
  /** The names the current draft was written with, so a change in Settings can reach it. */
  signedAs?: { name: string; senderName: string };
};

// Why a venue may need staff. `ref` is the source's own id, so a signal is stored once.
export type Signal = {
  kind: "hiring" | "new" | "event" | "venue"; // venue: a standing event place (conference centre, nightclub...)
  source: "adzuna" | "reed" | "fsa" | "companies-house" | "skiddle" | "osm" | "ticketmaster" | "website"; // website: a job on the venue's own site
  ref: string;
  title: string; // job title, "Awaiting first hygiene inspection", event name...
  at: string; // ISO: when posted / registered / when the event happens
  observed?: true;
  url?: string;
};

/** Someone to ask for. `email` is their own work address when the page shows it; `url` the page they were found on. */
export type Person = { name: string; role: string; source: string; email?: string; url?: string };

// One real venue, merged from every source that mentions it. Public business data shared by
// all agencies (not tenant data): it only becomes an agency's lead when they pitch it.
export type Venue = {
  capacity?: number;
  firstObserved?: Record<string, string>;
  mapWebsite?: string;
  mapEmail?: string; // unverified, never copied into a lead
  id: string;
  name: string;
  nameKey: string; // normalised name used to match the same venue across sources
  sector: Lead["sector"];
  address?: string;
  postcode?: string;
  outcode?: string; // postcode district, e.g. "W1F"
  lat?: number;
  lon?: number;
  /** "premises" when a source gave the venue's own address; "office" for a company's registered office. */
  placeFrom?: "premises" | "office" | "area";
  companyNumber?: string;
  /** Matched to an active company at Companies House. Emailing a sole trader or partnership needs consent (PECR). */
  limitedCompany?: boolean;
  /** The company's SIC codes at Companies House, and what they say it does (lib/rivals.ts). */
  sic?: string[];
  business?: "hospitality" | "agency" | "other";
  /** Another staffing, recruitment or guarding business: never a lead. */
  rival?: boolean;
  /** An event staffing firm: a lead only while it advertises for staff, to supply as a subcontractor. */
  subcontract?: boolean;
  contact?: Contact;
  people?: Person[];
  signals: Signal[];
  firstSeen: string;
  updatedAt: string;
  score?: number; // as of the last save, for ordering
  hunterAt?: string; // ISO: when Hunter was last asked about this venue (lib/hunter.ts)
};

export type Contact = {
  failure?: "robots" | "refused" | "timeout" | "other";
  central?: true; // explicitly applicable group inbox
  mailDomain?: string; // only the domain, so suppression cannot leak an address
  emailUrl?: string;
  retryAt?: string;
  website?: string;
  email?: string; // the best address for offering staff
  /** Every usable address found, best first (hiring inbox, named managers, the venue's own inbox), at most 5. */
  emails?: string[];
  phone?: string;
  instagram?: string;
  /** The venue's LinkedIn company page, when its own website links to it. */
  linkedin?: string;
  checkedAt?: string; // when the nightly job last researched it; a lookup in chat is then skipped
  v?: number; // the research version that found it (lib/enrich.ts RESEARCH_VERSION)
  /** Where the email came from when not the venue's own pages: published under its domain and found
   *  by Hunter, or a named manager's address that Hunter verified. */
  via?: "hunter" | "verified-guess";
  /** Hunter's check of `email`. "unsure": a catch-all domain or an unknown answer. */
  verified?: { email: string; status: "valid" | "unsure"; at: string };
};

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
};

// One agency: a Clerk organization plus its billing state.
export type Org = Profile & {
  id: string;
  trialEndsAt: string; // ISO date
  createdAt?: string;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  subStatus?: string; // Stripe subscription status
  priceId?: string; // the Stripe price they pay, which decides the plan (lib/plans.ts)
  periodStart?: string; // ISO date: start of the current billing period
  periodEnd?: string; // ISO date
  endsAt?: string; // ISO date: they cancelled, and it stops then
  nextPriceId?: string; // the price they move to at the end of the period, when a cheaper plan is booked
  cardFirst?: boolean; // joined once subscriptions were open: the free trial starts when they add a card
  trialRefused?: boolean; // that person or card had already had a free trial, so theirs was cancelled
};
