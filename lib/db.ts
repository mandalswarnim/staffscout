import { createHash, randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import type { Lead, Org, Profile, Turn, Venue } from "./types.ts";
import type { QuickReply } from "./chat/types.ts";
import { km, type Point } from "./geo.ts";
import { foundSince, londonDay, trendOf, type Day } from "./overview.ts";
import { factsKey, factsOf, reachable } from "./venues.ts";

// All state, scoped by org. Postgres (Neon) when DATABASE_URL is set; otherwise an in-memory
// store for local development and tests. Production refuses to run without a database.

export type LinqProgress = { recipient?: string; remaining?: string[] };
export type Member = { userId: string; orgId: string };
/** An email the AI understood the member wants sent, waiting for their "yes" (10 minutes). */
export type PendingSend = { leadId: string; email: string; company: string; at: string };
/** The member's last change, which "undo" reverses within 10 minutes. */
export type UndoStep = { kind: "stage" | "draft" | "search"; at: string; label: string; lead?: Lead; leads?: Lead[] };
/**
 * A member's working state: their last list of venues (so "pitch 2" means their own list), the one
 * they're on, the quick replies last offered ("2" picks the second), a send awaiting "yes", and undo.
 */
export type Search = { leads: Lead[]; selected?: string; quick?: QuickReply[]; pending?: PendingSend; undo?: UndoStep };
/** The extra state kept beside the list, stored as one JSON column. */
const stateOf = (s: Search) => ({ quick: s.quick, pending: s.pending, undo: s.undo });
const searchOf = (s: Search): Search => ({ leads: s.leads, ...(s.selected ? { selected: s.selected } : {}), ...JSON.parse(JSON.stringify(stateOf(s))) });
export type Billing = { customerId?: string; subscriptionId?: string; status?: string; periodStart?: string | null; periodEnd?: string | null };

export interface Db {
  pruneDemo(): Promise<void>;
  reserveUsage(orgId: string, kind: string, since: Date, limit: number, client?: string): Promise<boolean>;
  /** The signed-in member's agency, recording their membership. Null when the agency has no row yet. */
  memberOrg(userId: string, orgId: string, role: string): Promise<Org | null>;
  ensureOrg(id: string, name?: string): Promise<Org>;
  getOrg(id: string): Promise<Org | null>;
  orgByCustomer(customerId: string): Promise<Org | null>;
  updateProfile(id: string, p: Partial<Profile>): Promise<void>;
  setBilling(id: string, b: Billing): Promise<void>;
  deleteOrg(id: string): Promise<void>;

  upsertMember(userId: string, orgId: string, role: string): Promise<void>;
  removeMember(userId: string, orgId: string): Promise<void>;
  removeUser(userId: string): Promise<void>;
  isLinked(userId: string, orgId: string): Promise<boolean>;
  unlink(userId: string, orgId: string): Promise<void>;
  createLinkCode(userId: string, orgId: string): Promise<string>;
  consumeLinkCode(code: string, handleHash: string, chatId?: string): Promise<Member | null>;
  memberByHandle(handleHash: string): Promise<Member | null>;
  /** Linq's chat id for a linked member (opaque, not a phone number); needed to text them first. */
  setChat(userId: string, orgId: string, chatId: string, handleHash: string): Promise<boolean>;
  setMorning(userId: string, orgId: string, on: boolean): Promise<void>;
  /** Linked members with a known chat who want the morning message. */
  morningMembers(): Promise<(Member & { chatId: string })[]>;

  getSearch(orgId: string, userId: string): Promise<Search>;
  saveSearch(orgId: string, userId: string, s: Search): Promise<void>;
  pipeline(orgId: string): Promise<Lead[]>;
  getLead(orgId: string, id: string): Promise<Lead | null>;
  saveLead(orgId: string, lead: Lead): Promise<void>;

  addTurn(orgId: string, t: Turn): Promise<void>;
  recentTurns(orgId: string, n: number): Promise<Turn[]>;
  /** The last n turns of one member, oldest first: the AI's short-term memory. */
  memberTurns(orgId: string, userId: string, n: number): Promise<Turn[]>;
  /** One LLM call's tokens and cost, for the global monthly budget. */
  addLlmSpend(s: { model: string; tokensIn: number; tokensOut: number; usd: number }): Promise<void>;
  llmSpendSince(since: Date): Promise<number>;
  addUsage(orgId: string, kind: string): Promise<void>;
  usageSince(orgId: string, kind: string, since: Date): Promise<number>;
  suppress(orgId: string, email: string): Promise<void>;
  isSuppressed(orgId: string, email: string): Promise<boolean>;
  /** True the first time an event id is seen, false on every retry. */
  firstTime(eventId: string): Promise<boolean>;
  /** Undoes firstTime, so a webhook that failed half way is handled again on retry. */
  forget(eventId: string): Promise<void>;
  claimLinq(id: string): Promise<LinqProgress | "busy" | "done">;
  saveLinq(id: string, progress: LinqProgress | null, release?: boolean): Promise<void>;

  // The venue store: public business data collected nightly and shared by every agency (not
  // tenant data, so not scoped by org). An agency's own copy lives in `leads` once they pitch it.
  venuesByKeys(nameKeys: string[]): Promise<Venue[]>;
  getVenue(id: string): Promise<Venue | null>;
  saveVenues(venues: Venue[]): Promise<void>;
  /** Venues within `radiusKm` of a point, best score first. Venues with no known place are left out. */
  venuesNear(p: Point, radiusKm: number, limit: number): Promise<Venue[]>;
  /** Counts over every London venue that needs staff, worked out in the database. */
  venueOverview(now: number): Promise<VenueOverview>;
  /** London venues ready to pitch, best score first. */
  readyVenues(o: ReadyQuery): Promise<Venue[]>;
  /** Venues that need staff and fit a role near a point: ready ones first, then best score. */
  searchVenues(o: VenueSearch): Promise<{ venues: Venue[]; total: number; hiring: number }>;
  /** The best-scored London venue whose name contains this name key. */
  venueNamed(key: string): Promise<Venue | null>;
  /** Short strings that change when what a member's dashboard shows changes. */
  dashRevision(orgId: string, userId: string): Promise<{ venues: string; mine: string }>;
  /** Every venue, `limit` at a time, in id order after `afterId`. */
  venuePage(afterId: string, limit: number): Promise<Venue[]>;
  deleteVenues(ids: string[]): Promise<void>;
  /** Whether the store answers, and when a venue was last saved (the nightly run saves hundreds). */
  status(): Promise<{ venuesSavedAt: string | null }>;
  /** Best-scored leads whose contact was never researched, not since `checkedBefore` (ISO), or by an older research `version`. */
  venuesToEnrich(checkedBefore: string, limit: number, version?: number): Promise<Venue[]>;
  /** Privacy objections: a venue (by name key) or a person (by name) is never collected again.
   *  Kind "email": an address that hard-bounced, never collected or emailed again. */
  optOut(kind: OptOut, value: string): Promise<void>;
  optOuts(kind: OptOut): Promise<Set<string>>;
  /** Takes an address off every venue that has it and marks those venues for research again. */
  dropEmail(email: string): Promise<number>;
}

export type OptOut = "venue" | "person" | "email" | "rival"; // rival: a staffing or guarding firm's name_key
const optKey = (value: string) => value.trim().toLowerCase();

export type VenueOverview = { leads: number; ready: number; found: number; trend: Day[] };
export type ReadyQuery = { limit: number; /** leave these venues out */ not?: string[]; /** only venues first seen, or with a job ad, since this ISO time */ since?: string };
export type VenueSearch = { near: Point; radiusKm: number; role: string; sector?: Venue["sector"]; limit: number };
/** How far from the centre a venue still counts as London. */
const LONDON_KM = 25;

const near = (list: Venue[], p: Point, radiusKm: number, limit: number) =>
  list
    .filter((v) => v.lat != null && v.lon != null && km(p, { lat: v.lat, lon: v.lon }) <= radiusKm)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.id.localeCompare(b.id))
    .slice(0, limit);

const TRIAL_DAYS = 14; // keep in step with PLAN.trialDays and db/schema.sql
const LINK_TTL_MS = 15 * 60_000;
// No 0/O or 1/I, so a code read off a screen is typed correctly.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newLinkCode(): string {
  const bytes = randomBytes(8);
  const c = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}
export const normaliseCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(.{4})(.{4})$/, "$1-$2");
const normEmail = (e: string) => e.trim().toLowerCase();

const blankOrg = (id: string, name = ""): Org => ({
  id,
  name,
  senderName: "",
  pitch: "",
  proof: "",
  replyTo: "",
  outreachLive: true,
  trialEndsAt: id === "demo" ? "9999-12-31T00:00:00.000Z" : new Date(Date.now() + TRIAL_DAYS * 86_400_000).toISOString(),
});

// ---------- In memory ----------
export function memoryDb(): Db {
  const orgs = new Map<string, Org>();
  const members = new Map<string, { role: string; handle?: string; chat?: string; morning?: boolean }>(); // key `${userId}|${orgId}`
  const codes = new Map<string, Member & { expires: number }>();
  const leads = new Map<string, Map<string, Lead>>();
  const searches = new Map<string, Search>();
  const turns = new Map<string, Turn[]>();
  const spend: { model: string; tokensIn: number; tokensOut: number; usd: number; at: number }[] = [];
  const usage: { client?: string; orgId: string; kind: string; at: number }[] = [];
  const suppressed = new Set<string>();
  const seen = new Set<string>();
  const pending = new Map<string, { at: number; progress: LinqProgress }>();
  const venues = new Map<string, Venue>();
  const optouts = new Set<string>();
  function revokeCodes(userId: string, orgId: string) {
    for (const [code, c] of codes) {
      if (c.userId === userId && c.orgId === orgId) codes.delete(code);
    }
  }
  const key = (a: string, b: string) => `${a}|${b}`;
  const clone = <T>(v: T): T => structuredClone(v);

  const inLondon = () => [...venues.values()].map((v) => ({ v, f: factsOf(v) })).filter(({ f }) => f.londonKm != null && f.londonKm <= LONDON_KM);
  const best = (a: Venue, b: Venue) => (b.score ?? 0) - (a.score ?? 0) || (a.id < b.id ? -1 : 1);
  const digest = (x: unknown) => createHash("md5").update(JSON.stringify(x) ?? "").digest("hex");

  return {
    async memberOrg(userId, orgId, role) {
      if (!orgs.has(orgId)) return null;
      await this.upsertMember(userId, orgId, role);
      return clone(orgs.get(orgId)!);
    },
    async ensureOrg(id, name) {
      if (!orgs.has(id)) orgs.set(id, blankOrg(id, name));
      else if (name && !orgs.get(id)!.name) orgs.get(id)!.name = name;
      return clone(orgs.get(id)!);
    },
    async getOrg(id) {
      return orgs.has(id) ? clone(orgs.get(id)!) : null;
    },
    async orgByCustomer(customerId) {
      for (const o of orgs.values()) if (o.stripeCustomerId === customerId) return clone(o);
      return null;
    },
    async updateProfile(id, p) {
      const o = orgs.get(id);
      if (o) Object.assign(o, p);
    },
    async setBilling(id, b) {
      const o = orgs.get(id);
      if (!o) return;
      if (b.customerId !== undefined) o.stripeCustomerId = b.customerId;
      if (b.subscriptionId !== undefined) o.stripeSubscriptionId = b.subscriptionId;
      if (b.status !== undefined) o.subStatus = b.status;
      if (b.periodStart !== undefined) o.periodStart = b.periodStart ?? undefined;
      if (b.periodEnd !== undefined) o.periodEnd = b.periodEnd ?? undefined;
    },
    async deleteOrg(id) {
      orgs.delete(id);
      leads.delete(id);
      turns.delete(id);
      for (const k of [...members.keys()]) if (k.endsWith(`|${id}`)) members.delete(k);
      for (const k of [...searches.keys()]) if (k.startsWith(`${id}|`)) searches.delete(k);
    },

    async upsertMember(userId, orgId, role) {
      const m = members.get(key(userId, orgId));
      members.set(key(userId, orgId), { ...m, role });
    },
    async removeMember(userId, orgId) {
      members.delete(key(userId, orgId));
    },
    async removeUser(userId) {
      for (const k of [...members.keys()]) if (k.startsWith(`${userId}|`)) members.delete(k);
    },
    async isLinked(userId, orgId) {
      return !!members.get(key(userId, orgId))?.handle;
    },
    async unlink(userId, orgId) {
      revokeCodes(userId, orgId);
      const m = members.get(key(userId, orgId));
      if (m) {
        delete m.handle;
        delete m.chat;
      }
    },
    async createLinkCode(userId, orgId) {
      revokeCodes(userId, orgId);
      const code = newLinkCode();
      codes.set(code, { userId, orgId, expires: Date.now() + LINK_TTL_MS });
      return code;
    },
    async consumeLinkCode(code, handleHash, chatId) {
      const c = codes.get(normaliseCode(code));
      codes.delete(normaliseCode(code));
      if (!c || c.expires < Date.now()) return null;
      const m = members.get(key(c.userId, c.orgId));
      if (!m) return null;
      for (const other of members.values()) {
        if (other.handle === handleHash) {
          delete other.handle;
          delete other.chat;
        }
      }
      m.handle = handleHash;
      m.chat = chatId;
      return { userId: c.userId, orgId: c.orgId };
    },
    async setChat(userId, orgId, chatId, handleHash) {
      const m = members.get(key(userId, orgId));
      if (!m || m.handle !== handleHash) return false;
      m.chat = chatId;
      return true;
    },
    async setMorning(userId, orgId, on) {
      const m = members.get(key(userId, orgId));
      if (m) m.morning = on;
    },
    async morningMembers() {
      return [...members]
        .filter(([, m]) => m.handle && m.chat && m.morning !== false)
        .map(([k, m]) => {
          const [userId, orgId] = k.split("|");
          return { userId, orgId, chatId: m.chat! };
        });
    },
    async memberByHandle(handleHash) {
      for (const [k, m] of members) {
        if (m.handle === handleHash) {
          const [userId, orgId] = k.split("|");
          return { userId, orgId };
        }
      }
      return null;
    },

    async getSearch(orgId, userId) {
      return clone(searches.get(key(orgId, userId)) ?? { leads: [] });
    },
    async saveSearch(orgId, userId, s) {
      searches.set(key(orgId, userId), clone(searchOf(s)));
    },
    async pipeline(orgId) {
      return clone([...(leads.get(orgId)?.values() ?? [])]);
    },
    async getLead(orgId, id) {
      const l = leads.get(orgId)?.get(id);
      return l ? clone(l) : null;
    },
    async saveLead(orgId, lead) {
      if (!leads.has(orgId)) leads.set(orgId, new Map());
      leads.get(orgId)!.set(lead.id, clone(lead));
    },

    async addTurn(orgId, t) {
      const list = turns.get(orgId) ?? [];
      list.push(t);
      turns.set(orgId, list.slice(-200));
    },
    async memberTurns(orgId, userId, n) {
      return clone((turns.get(orgId) ?? []).filter((t) => t.user === userId).slice(-n));
    },
    async addLlmSpend(x) {
      spend.push({ ...x, at: Date.now() });
    },
    async llmSpendSince(since) {
      return spend.filter((x) => x.at >= since.getTime()).reduce((sum, x) => sum + x.usd, 0);
    },
    async recentTurns(orgId, n) {
      return clone((turns.get(orgId) ?? []).slice(-n));
    },
    async pruneDemo() {
      for (const row of usage) if (row.client && row.at < Date.now() - 60000) delete row.client;
    },
    async reserveUsage(orgId, kind, since, limit, client) {
      // No await between checking and recording.
      const now = Date.now();
      const rows = usage.filter(u => u.orgId === orgId && u.kind === kind);
      if (rows.filter(u => u.at >= since.getTime()).length >= limit) return false;
      if (client && rows.filter(u => u.client === client && u.at >= now - 60000).length >= 10) return false;
      usage.push({ orgId, kind, at: now, client });
      return true;
    },
    async addUsage(orgId, kind) {
      usage.push({ orgId, kind, at: Date.now() });
    },
    async usageSince(orgId, kind, since) {
      return usage.filter((u) => u.orgId === orgId && u.kind === kind && u.at >= since.getTime()).length;
    },
    async suppress(orgId, email) {
      suppressed.add(key(orgId, normEmail(email)));
    },
    async isSuppressed(orgId, email) {
      return suppressed.has(key(orgId, normEmail(email)));
    },
    async claimLinq(id) {
      const row = pending.get(id);
      if (row && Date.now() - row.at < 60_000) return "busy";
      if (!row && seen.has(id)) return "done";
      seen.add(id);
      const progress = row?.progress ?? {};
      pending.set(id, { at: Date.now(), progress });
      return structuredClone(progress);
    },
    async saveLinq(id, progress, release) {
      if (!progress) pending.delete(id);
      else pending.set(id, { at: release ? 0 : Date.now(), progress: structuredClone(progress) });
    },
    async firstTime(eventId) {
      if (seen.has(eventId)) return false;
      seen.add(eventId);
      return true;
    },
    async forget(eventId) {
      pending.delete(eventId);
      seen.delete(eventId);
    },

    async venuesByKeys(nameKeys) {
      const want = new Set(nameKeys);
      return clone([...venues.values()].filter((v) => want.has(v.nameKey)));
    },
    async getVenue(id) {
      return venues.has(id) ? clone(venues.get(id)!) : null;
    },
    async saveVenues(list) {
      for (const v of list) venues.set(v.id, clone(v));
    },
    async venuesNear(p, radiusKm, limit) {
      return clone(near([...venues.values()], p, radiusKm, limit));
    },
    async venueOverview(now) {
      const leads = inLondon().filter(({ f }) => f.lead);
      const list = leads.map(({ v }) => v);
      return { leads: list.length, ready: leads.filter(({ f }) => f.ready).length, found: foundSince(list, now), trend: trendOf(list, now) };
    },
    async readyVenues({ limit, not = [], since }) {
      return clone(
        inLondon()
          .filter(({ v, f }) => f.ready && !not.includes(v.id) && (!since || v.firstSeen >= since || (f.kind === "hiring" && f.at! >= since)))
          .map(({ v }) => v)
          .sort(best)
          .slice(0, limit),
      );
    },
    async searchVenues({ near: p, radiusKm, role, sector, limit }) {
      const hits = [...venues.values()]
        .map((v) => ({ v, f: factsOf(v) }))
        .filter(({ v, f }) => f.lead && v.lat != null && v.lon != null && km(p, { lat: v.lat, lon: v.lon }) <= radiusKm && (role === "any" || f.roles.includes(role)) && (!sector || v.sector === sector))
        .sort((a, b) => Number(b.f.ready) - Number(a.f.ready) || best(a.v, b.v));
      return { venues: clone(hits.slice(0, limit).map(({ v }) => v)), total: hits.length, hiring: hits.filter(({ f }) => f.kind === "hiring").length };
    },
    async venueNamed(key) {
      return clone(inLondon().map(({ v }) => v).filter((v) => v.nameKey.includes(key)).sort(best)[0] ?? null);
    },
    async dashRevision(orgId, userId) {
      return {
        venues: digest([...venues.values()]),
        mine: digest([[...(leads.get(orgId)?.values() ?? [])], searches.get(key(orgId, userId)), !!members.get(key(userId, orgId))?.handle]),
      };
    },
    async venuePage(afterId, limit) {
      return clone([...venues.values()].filter((v) => v.id > afterId).sort((a, b) => (a.id < b.id ? -1 : 1)).slice(0, limit));
    },
    async status() {
      return { venuesSavedAt: [...venues.values()].map((v) => v.updatedAt).sort().at(-1) ?? null };
    },
    async deleteVenues(ids) {
      for (const id of ids) venues.delete(id);
    },
    async venuesToEnrich(checkedBefore, limit, version = 0) {
      return clone(
        [...venues.values()]
          .filter((v) => factsOf(v).lead && ((v.contact?.checkedAt ?? "") < checkedBefore || (v.contact?.v ?? 0) < version))
          .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.id.localeCompare(b.id))
          .slice(0, limit),
      );
    },
    async optOut(kind, value) {
      optouts.add(key(kind, optKey(value)));
    },
    async optOuts(kind) {
      return new Set([...optouts].filter((k) => k.startsWith(`${kind}|`)).map((k) => k.slice(kind.length + 1)));
    },
    async dropEmail(email) {
      let n = 0;
      for (const v of venues.values()) {
        if (!v.contact?.email || normEmail(v.contact.email) !== normEmail(email)) continue;
        delete v.contact.email;
        delete v.contact.checkedAt;
        n++;
      }
      return n;
    },
  };
}

// ---------- Postgres (Neon) ----------
// The driver returns Date objects, or the number Infinity for 'infinity' (the demo's trial end).
const FOREVER = "9999-12-31T00:00:00.000Z";
export function iso(v: unknown): string | undefined {
  if (v == null) return undefined;
  if (v === Infinity || v === "infinity") return FOREVER;
  const d = v instanceof Date ? v : new Date(v as string);
  return Number.isFinite(d.getTime()) ? d.toISOString() : undefined;
}
function toOrg(r: any): Org {
  return {
    id: r.id,
    name: r.name,
    senderName: r.sender_name,
    pitch: r.pitch,
    proof: r.proof,
    replyTo: r.reply_to,
    outreachLive: r.outreach_live,
    trialEndsAt: iso(r.trial_ends_at) ?? new Date(0).toISOString(),
    stripeCustomerId: r.stripe_customer_id ?? undefined,
    stripeSubscriptionId: r.stripe_subscription_id ?? undefined,
    subStatus: r.sub_status ?? undefined,
    periodStart: iso(r.period_start),
    periodEnd: iso(r.period_end),
  };
}

export function postgresDb(url: string): Db {
  const sql = neon(url);
  const one = async (q: Promise<any[]>) => (await q)[0] ?? null;
  const factsSql = (v: Venue) => {
    const f = factsOf(v);
    return [f.lead, f.ready, f.roles, f.kind, f.at, Number.isFinite(Date.parse(v.firstSeen)) ? iso(v.firstSeen)! : null, f.londonKm] as const;
  };

  // Works out the facts of rows that lack them: once after this version is first deployed, and after
  // anything that changed a venue without them (dropEmail, or an older deployment still running).
  // Usually a single "none" from an instance's first venue read, and again at most every 10 minutes.
  let checkedFacts = 0;
  let checking: Promise<void> | undefined;
  const freshFacts = async (now = false) => {
    if (!now && Date.now() - checkedFacts < 10 * 60_000) return;
    await (checking ??= workOutFacts().finally(() => (checking = undefined))); // one at a time per instance
  };
  async function workOutFacts() {
    for (;;) {
      const rows = await sql`select id, data, updated_at::text as version from venues
        where facts_key is distinct from ${factsKey()} or facts_at is null or facts_at < updated_at limit 500`;
      if (!rows.length) break;
      const list = rows.map((r) => ({ id: r.id as string, version: r.version as string, f: factsSql(r.data) }));
      // Only if the row is still the one just read, so a venue saved meanwhile keeps its own facts.
      await sql`update venues v set facts_key = ${factsKey()}, facts_at = v.updated_at, is_lead = x.is_lead, is_ready = x.is_ready,
          roles = array(select jsonb_array_elements_text(x.roles)), signal_kind = x.signal_kind, signal_at = x.signal_at,
          first_seen = x.first_seen, london_km = x.london_km
        from jsonb_to_recordset(${JSON.stringify(list.map(({ id, version, f }) => ({
          id, version, is_lead: f[0], is_ready: f[1], roles: f[2], signal_kind: f[3], signal_at: f[4], first_seen: f[5], london_km: f[6],
        })))}::jsonb) as x(id text, version text, is_lead boolean, is_ready boolean, roles jsonb, signal_kind text, signal_at timestamptz, first_seen timestamptz, london_km double precision)
        where v.id = x.id and v.updated_at::text = x.version`;
      if (rows.length < 500) break;
    }
    checkedFacts = Date.now();
  }

  return {
    async memberOrg(userId, orgId, role) {
      // One round trip, and no write unless the member is new or their role changed.
      const r = await one(sql`with seen as (
          insert into members (user_id, org_id, role) select ${userId}, id, ${role} from orgs where id = ${orgId}
          on conflict (user_id, org_id) do update set role = excluded.role where members.role is distinct from excluded.role
        ) select * from orgs where id = ${orgId}`);
      return r ? toOrg(r) : null;
    },
    async ensureOrg(id, name = "") {
      await sql`insert into orgs (id, name) values (${id}, ${name}) on conflict (id) do nothing`;
      if (name) await sql`update orgs set name = ${name} where id = ${id} and name = ''`;
      return toOrg(await one(sql`select * from orgs where id = ${id}`));
    },
    async getOrg(id) {
      const r = await one(sql`select * from orgs where id = ${id}`);
      return r ? toOrg(r) : null;
    },
    async orgByCustomer(customerId) {
      const r = await one(sql`select * from orgs where stripe_customer_id = ${customerId}`);
      return r ? toOrg(r) : null;
    },
    async updateProfile(id, p) {
      const cur = await this.getOrg(id);
      if (!cur) return;
      const n = { ...cur, ...p };
      await sql`update orgs set name = ${n.name}, sender_name = ${n.senderName}, pitch = ${n.pitch}, proof = ${n.proof},
        reply_to = ${n.replyTo}, outreach_live = ${n.outreachLive} where id = ${id}`;
    },
    async setBilling(id, b) {
      await sql`update orgs set
        stripe_customer_id = coalesce(${b.customerId ?? null}, stripe_customer_id),
        stripe_subscription_id = coalesce(${b.subscriptionId ?? null}, stripe_subscription_id),
        sub_status = coalesce(${b.status ?? null}, sub_status),
        period_start = case when ${b.periodStart === undefined}::boolean then period_start else ${b.periodStart ?? null}::timestamptz end,
        period_end = case when ${b.periodEnd === undefined}::boolean then period_end else ${b.periodEnd ?? null}::timestamptz end
        where id = ${id}`;
    },
    async deleteOrg(id) {
      await sql`delete from orgs where id = ${id}`;
    },

    async upsertMember(userId, orgId, role) {
      await sql`insert into members (user_id, org_id, role) values (${userId}, ${orgId}, ${role})
        on conflict (user_id, org_id) do update set role = excluded.role`;
    },
    async removeMember(userId, orgId) {
      await sql`delete from members where user_id = ${userId} and org_id = ${orgId}`;
    },
    async removeUser(userId) {
      await sql`delete from members where user_id = ${userId}`;
    },
    async isLinked(userId, orgId) {
      return !!(await one(sql`select 1 from members where user_id = ${userId} and org_id = ${orgId} and handle_hash is not null`));
    },
    async unlink(userId, orgId) {
      await sql.transaction([
        sql`delete from link_codes where user_id = ${userId} and org_id = ${orgId}`,
        sql`update members set handle_hash = null, chat_id = null where user_id = ${userId} and org_id = ${orgId}`,
      ]);
    },
    async createLinkCode(userId, orgId) {
      const code = newLinkCode();
      await sql`delete from link_codes where expires_at < now() or (user_id = ${userId} and org_id = ${orgId})`;
      await sql`insert into link_codes (code, user_id, org_id, expires_at)
        values (${code}, ${userId}, ${orgId}, ${new Date(Date.now() + LINK_TTL_MS).toISOString()})`;
      return code;
    },
    async consumeLinkCode(code, handleHash, chatId) {
      const token = normaliseCode(code);
      // Lock the code and destination before moving an existing handle. Unlink deletes
      // the same code first, so it cannot leave a half-completed relink behind.
      const [, linked] = await sql.transaction([
        sql`with target as (
              select 1 from link_codes c join members m using (user_id, org_id)
              where c.code = ${token} and c.expires_at > now() for update of c, m
            )
            update members set handle_hash = null, chat_id = null
            where handle_hash = ${handleHash} and exists (select 1 from target)`,
        sql`with claimed as (
              delete from link_codes where code = ${token} and expires_at > now() returning user_id, org_id
            )
            update members m set handle_hash = ${handleHash}, chat_id = ${chatId ?? null}
            from claimed c where m.user_id = c.user_id and m.org_id = c.org_id returning m.user_id, m.org_id`,
      ]);
      return linked.length ? { userId: linked[0].user_id, orgId: linked[0].org_id } : null;
    },
    async setChat(userId, orgId, chatId, handleHash) {
      return !!(await one(sql`update members set chat_id = ${chatId}
        where user_id = ${userId} and org_id = ${orgId} and handle_hash = ${handleHash} returning user_id`));
    },
    async setMorning(userId, orgId, on) {
      await sql`update members set morning = ${on} where user_id = ${userId} and org_id = ${orgId}`;
    },
    async morningMembers() {
      const rows = await sql`select user_id, org_id, chat_id from members where handle_hash is not null and chat_id is not null and morning`;
      return rows.map((r) => ({ userId: r.user_id, orgId: r.org_id, chatId: r.chat_id }));
    },
    async memberByHandle(handleHash) {
      const r = await one(sql`select user_id, org_id from members where handle_hash = ${handleHash}`);
      return r ? { userId: r.user_id, orgId: r.org_id } : null;
    },

    async getSearch(orgId, userId) {
      const r = await one(sql`select leads, selected, state from searches where org_id = ${orgId} and user_id = ${userId}`);
      return r ? searchOf({ leads: r.leads, selected: r.selected ?? undefined, ...(r.state ?? {}) }) : { leads: [] };
    },
    async saveSearch(orgId, userId, s) {
      await sql`insert into searches (org_id, user_id, leads, selected, state)
        values (${orgId}, ${userId}, ${JSON.stringify(s.leads)}, ${s.selected ?? null}, ${JSON.stringify(stateOf(s))})
        on conflict (org_id, user_id) do update set leads = excluded.leads, selected = excluded.selected, state = excluded.state`;
    },
    async pipeline(orgId) {
      return (await sql`select data from leads where org_id = ${orgId} order by created_at, id`).map((r) => r.data);
    },
    async getLead(orgId, id) {
      return (await one(sql`select data from leads where org_id = ${orgId} and id = ${id}`))?.data ?? null;
    },
    async saveLead(orgId, lead) {
      await sql`insert into leads (org_id, id, data) values (${orgId}, ${lead.id}, ${JSON.stringify(lead)})
        on conflict (org_id, id) do update set data = excluded.data, updated_at = now()`;
    },

    async addTurn(orgId, t) {
      await sql`insert into turns (org_id, user_id, role, text, at) values (${orgId}, ${t.user}, ${t.role}, ${t.text}, ${t.at})`;
    },
    async memberTurns(orgId, userId, n) {
      const rows = await sql`select user_id, role, text, at from turns where org_id = ${orgId} and user_id = ${userId} order by id desc limit ${n}`;
      return rows.reverse().map((r) => ({ at: iso(r.at)!, user: r.user_id, role: r.role, text: r.text }));
    },
    async addLlmSpend(x) {
      await sql`insert into llm_spend (model, tokens_in, tokens_out, usd) values (${x.model}, ${x.tokensIn}, ${x.tokensOut}, ${x.usd})`;
    },
    async llmSpendSince(since) {
      const r = await one(sql`select coalesce(sum(usd), 0)::float8 as usd from llm_spend where at >= ${since.toISOString()}`);
      return Number(r?.usd ?? 0);
    },
    async recentTurns(orgId, n) {
      const rows = await sql`select user_id, role, text, at from turns where org_id = ${orgId} order by id desc limit ${n}`;
      return rows.reverse().map((r) => ({ at: iso(r.at)!, user: r.user_id, role: r.role, text: r.text }));
    },
    async pruneDemo() {
      await sql`delete from demo_sessions where updated_at <= now() - interval '1 hour'`;
      await sql`update usage set demo_client = null where org_id = 'demo' and kind = 'demo'
        and demo_client is not null and at < now() - interval '1 minute'`;
    },
    async reserveUsage(orgId, kind, since, limit, client) {
      const row = await one(sql`select reserve_usage(${orgId}, ${kind}, ${since.toISOString()}, ${limit}, ${client ?? null}) as ok`);
      return row.ok;
    },
    async addUsage(orgId, kind) {
      await sql`insert into usage (org_id, kind) values (${orgId}, ${kind})`;
    },
    async usageSince(orgId, kind, since) {
      const r = await one(sql`select count(*)::int as n from usage where org_id = ${orgId} and kind = ${kind} and at >= ${since.toISOString()}`);
      return r?.n ?? 0;
    },
    async suppress(orgId, email) {
      await sql`insert into suppressions (org_id, email) values (${orgId}, ${normEmail(email)}) on conflict do nothing`;
    },
    async isSuppressed(orgId, email) {
      return !!(await one(sql`select 1 from suppressions where org_id = ${orgId} and email = ${normEmail(email)}`));
    },
    async claimLinq(id) {
      // Lease exceeds the webhook's 30s execution limit. A killed worker cannot block retries forever.
      const row = await one(sql`insert into processed_events (id, pending) values (${id}, '{}'::jsonb)
        on conflict (id) do update set at = now()
        where processed_events.pending is not null and processed_events.at < now() - interval '60 seconds'
        returning pending`);
      if (row) return row.pending;
      return (await one(sql`select pending from processed_events where id = ${id}`))?.pending ? "busy" : "done";
    },
    async saveLinq(id, progress, release = false) {
      await sql`update processed_events set pending = ${progress ? JSON.stringify(progress) : null}::jsonb,
        at = case when ${release} then to_timestamp(0) else now() end where id = ${id}`;
    },
    async firstTime(eventId) {
      return (await sql`insert into processed_events (id) values (${eventId}) on conflict do nothing returning id`).length > 0;
    },
    async forget(eventId) {
      await sql`delete from processed_events where id = ${eventId}`;
    },

    async venuesByKeys(nameKeys) {
      if (!nameKeys.length) return [];
      return (await sql`select data from venues where name_key = any(${nameKeys})`).map((r) => r.data);
    },
    async getVenue(id) {
      return (await one(sql`select data from venues where id = ${id}`))?.data ?? null;
    },
    async saveVenues(list) {
      // 50 rows per round trip: the nightly collector writes hundreds within one function run.
      for (let i = 0; i < list.length; i += 50) {
        await sql.transaction(
          list.slice(i, i + 50).map(
            (v) => {
              const f = factsSql(v);
              return sql`insert into venues (id, name_key, lat, lon, score, data, updated_at,
                  facts_key, facts_at, is_lead, is_ready, roles, signal_kind, signal_at, first_seen, london_km)
                values (${v.id}, ${v.nameKey}, ${v.lat ?? null}, ${v.lon ?? null}, ${v.score ?? 0}, ${JSON.stringify(v)}, now(),
                  ${factsKey()}, now(), ${f[0]}, ${f[1]}, ${f[2]}, ${f[3]}, ${f[4]}, ${f[5]}, ${f[6]})
                on conflict (id) do update set name_key = excluded.name_key, lat = excluded.lat, lon = excluded.lon,
                  score = excluded.score, data = excluded.data, updated_at = now(), facts_key = excluded.facts_key, facts_at = now(),
                  is_lead = excluded.is_lead, is_ready = excluded.is_ready, roles = excluded.roles, signal_kind = excluded.signal_kind,
                  signal_at = excluded.signal_at, first_seen = excluded.first_seen, london_km = excluded.london_km`;
            },
          ),
        );
      }
    },
    async venuesNear(p, radiusKm, limit) {
      const dLat = radiusKm / 111;
      const dLon = radiusKm / (111 * Math.cos((p.lat * Math.PI) / 180));
      // A box in SQL, then the exact circle: read a few more than asked so the corners don't eat into the limit.
      const rows = await sql`select data from venues
        where lat between ${p.lat - dLat} and ${p.lat + dLat} and lon between ${p.lon - dLon} and ${p.lon + dLon}
        order by score desc, id limit ${limit * 2}`;
      return near(rows.map((r) => r.data), p, radiusKm, limit);
    },
    async venueOverview(now) {
      await freshFacts();
      // One row per London day, kind and "found in the last day": a few dozen short rows for any number of venues.
      const rows = await sql`select signal_kind as kind, (signal_at at time zone 'Europe/London')::date::text as day,
          count(*)::int as n, (count(*) filter (where is_ready))::int as ready,
          (count(*) filter (where first_seen > ${new Date(now - 24 * 3600_000).toISOString()}))::int as found
        from venues where is_lead and london_km <= ${LONDON_KM} group by 1, 2`;
      const trend = trendOf([], now);
      const days = new Map(trend.map((d) => [d.day, d]));
      const out = { leads: 0, ready: 0, found: 0, trend };
      for (const r of rows) {
        out.leads += r.n;
        out.ready += r.ready;
        out.found += r.found;
        const d = days.get(r.day);
        if (d && r.kind) d[r.kind as "hiring" | "new" | "event"] += r.n;
      }
      return out;
    },
    async readyVenues({ limit, not = [], since }) {
      await freshFacts();
      const rows = await sql`select data from venues where is_ready and london_km <= ${LONDON_KM} and id <> all(${not}::text[])
        and (${since ?? null}::timestamptz is null or first_seen >= ${since ?? null}::timestamptz
          or (signal_kind = 'hiring' and signal_at >= ${since ?? null}::timestamptz))
        order by score desc, id limit ${limit}`;
      return rows.map((r) => r.data).filter(reachable); // an older deployment may just have dropped an email
    },
    async searchVenues({ near: p, radiusKm, role, sector, limit }) {
      await freshFacts();
      // The same great-circle distance as km() in lib/geo.ts.
      const rows = await sql`with hits as (
          select id, score, is_ready, signal_kind from venues
          where is_lead and lat is not null and lon is not null
            and 12742 * asin(sqrt(least(1, sin(radians(lat - ${p.lat}) / 2) ^ 2
              + cos(radians(${p.lat})) * cos(radians(lat)) * sin(radians(lon - ${p.lon}) / 2) ^ 2))) <= ${radiusKm}
            and (${role} = 'any' or ${role} = any(roles)) and (${sector ?? null}::text is null or data->>'sector' = ${sector ?? null})
        ), top as (select * from hits order by is_ready desc, score desc, id limit ${limit})
        select (select count(*) from hits)::int as total, (select count(*) from hits where signal_kind = 'hiring')::int as hiring, v.data
        from top join venues v using (id) order by top.is_ready desc, top.score desc, top.id`;
      return { venues: rows.map((r) => r.data), total: rows[0]?.total ?? 0, hiring: rows[0]?.hiring ?? 0 };
    },
    async venueNamed(key) {
      await freshFacts();
      return (await one(sql`select data from venues where london_km <= ${LONDON_KM} and position(${key} in name_key) > 0 order by score desc, id limit 1`))?.data ?? null;
    },
    async dashRevision(orgId, userId) {
      // xmin changes on every committed update, so edits, deletes and opt-outs always show, whichever
      // instance made them. Two short strings come back however much there is to check.
      const read = () => one(sql`select
        exists(select 1 from venues where facts_at is null or facts_at < updated_at) as stale,
        (select md5(coalesce(string_agg(id || ':' || xmin::text, ',' order by id), '')) from venues) as venues,
        md5(concat_ws('|',
          (select string_agg(id || ':' || xmin::text, ',' order by id) from leads where org_id = ${orgId}),
          (select xmin::text from searches where org_id = ${orgId} and user_id = ${userId}),
          (select handle_hash is not null from members where org_id = ${orgId} and user_id = ${userId})::text)) as mine`);
      let r = (await read())!;
      // Rows an older deployment saved: work them out now, or a 304 would hide the change.
      if (r.stale) {
        await freshFacts(true);
        r = (await read())!;
      }
      return { venues: r.venues, mine: r.mine };
    },
    async venuePage(afterId, limit) {
      return (await sql`select data from venues where id > ${afterId} order by id limit ${limit}`).map((r) => r.data);
    },
    async status() {
      return { venuesSavedAt: iso((await one(sql`select max(updated_at) as at from venues`))?.at) ?? null };
    },
    async deleteVenues(ids) {
      if (ids.length) await sql`delete from venues where id = any(${ids})`;
    },
    async venuesToEnrich(checkedBefore, limit, version = 0) {
      // Only venues worth researching, so ones that can't be offered never hold up the queue.
      await freshFacts();
      const rows = await sql`select data from venues where is_lead and (coalesce(data->'contact'->>'checkedAt', '') < ${checkedBefore}
        or coalesce((data->'contact'->>'v')::int, 0) < ${version})
        order by score desc, id limit ${limit}`;
      return rows.map((r) => r.data);
    },
    async optOut(kind, value) {
      await sql`insert into optouts (kind, value) values (${kind}, ${optKey(value)}) on conflict do nothing`;
    },
    async optOuts(kind) {
      return new Set((await sql`select value from optouts where kind = ${kind}`).map((r) => r.value as string));
    },
    async dropEmail(email) {
      // Without checkedAt the venue is first in line for the next nightly research.
      const rows = await sql`update venues set data = jsonb_set(data, '{contact}', (data->'contact') - 'email' - 'checkedAt'), updated_at = now(),
          is_ready = false, facts_at = null -- off every list at once; worked out again with the next check
        where lower(data->'contact'->>'email') = ${normEmail(email)} returning id`;
      return rows.length;
    },
  };
}

let instance: Db | undefined;
export function db(): Db {
  if (instance) return instance;
  const url = process.env.DATABASE_URL;
  if (url) return (instance = postgresDb(url));
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_MEMORY_DB !== "true") {
    throw new Error("DATABASE_URL is not set. StaffScout needs Postgres in production.");
  }
  // Next.js dev loads each route on its own, so keep one in-memory store for the whole process.
  const g = globalThis as { __staffscoutMemoryDb?: Db };
  return (instance = g.__staffscoutMemoryDb ??= memoryDb());
}
