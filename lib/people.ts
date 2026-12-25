import type { Person, Venue } from "./types.ts";

// Who an agency should ask for when offering staff: the people who hire, then whoever runs the
// venue day to day. Company directors (Companies House) are kept for checks but never offered:
// at a hotel or restaurant they are owners or investors, not the person who books staff.

// The order is the order of preference. Longer titles come before the shorter ones they contain
// ("Assistant General Manager" before "General Manager"), so the full title is matched.
export const ROLES = [
  "Head of Recruitment", "Recruitment Manager", "Talent Acquisition Manager", "Talent Acquisition", "Recruiter",
  "HR Director", "HR Manager", "Human Resources Manager", "People and Culture Manager", "People & Culture Manager",
  "People Director", "People Manager",
  "Hotel General Manager", "General Manager", "Hotel Manager", "Hotel Director", "Managing Director",
  "Operations Director", "Director of Operations", "Operations Manager",
  "Assistant General Manager", "Deputy General Manager",
  "Venue Director", "Venue Manager", "Restaurant Director", "Restaurant Manager", "Events Director", "Events Manager",
  "Food and Beverage Director", "Food and Beverage Manager", "F&B Director", "F&B Manager",
  "Bar Manager", "Executive Chef", "Head Chef", "Owner", "Co-Founder", "Founder",
];

// Hiring roles first: HR, people and recruitment.
const HIRING = /recruit|talent|\bhr\b|human resources|people/i;

/** Where a role sits in the order above; unknown roles (Hunter's job titles) after known ones. */
export function roleOrder(role: string): number {
  const r = role.toLowerCase().replace(/\s+/g, " ").trim();
  const i = ROLES.findIndex((x) => x.toLowerCase() === r);
  if (i >= 0) return i;
  const inside = ROLES.findIndex((x) => r.includes(x.toLowerCase()));
  if (inside >= 0) return inside + 0.5;
  return HIRING.test(r) ? 2.5 : ROLES.length;
}

/** A company director from Companies House: never shown, pitched or emailed. */
export const isDirector = (p: Person) => p.source === "Companies House" || /^director$/i.test(p.role.trim());

/** The people worth asking for at a venue, best first. No directors. */
export function whoToAsk(people: Person[] = []): Person[] {
  return people
    .filter((p) => !isDirector(p))
    .map((p, i) => ({ p, i }))
    .sort((a, b) => roleOrder(a.p.role) - roleOrder(b.p.role) || a.i - b.i)
    .map(({ p }) => p);
}

/** "Ask for Alex Morgan (General Manager)", or the general manager when nobody is named. */
export function askForLine(people: Person[] = []): string {
  const p = whoToAsk(people)[0];
  return p ? `${p.name} (${p.role}${p.email ? `, ${p.email}` : ""})` : "the General Manager";
}

/**
 * Takes a person who objected off a venue: their name, and any address that is theirs (given on the
 * page beside their name, or spelling it), wherever the venue keeps it. `name` in lower case.
 */
export function dropPerson(v: Pick<Venue, "people" | "contact" | "mapEmail">, name: string, spells: (email: string, name: string) => boolean): void {
  // Where their name isn't on the venue, only an address that spells all of it is surely theirs.
  const named = v.people?.some((p) => p.name.toLowerCase() === name);
  const [first, ...rest] = name.normalize("NFD").replace(/[^a-z ]/g, "").split(" ").filter(Boolean);
  const last = rest.at(-1);
  const spellsAll = (e: string) => !!last && [first + last, last + first].includes(e.split("@")[0].toLowerCase().replace(/[._+-]/g, ""));
  const own = new Set((v.people ?? []).filter((p) => p.name.toLowerCase() === name && p.email).map((p) => p.email!.toLowerCase()));
  const theirs = (e: string) => own.has(e.toLowerCase()) || spellsAll(e) || (!!named && spells(e, name));
  v.people = v.people?.filter((p) => p.name.toLowerCase() !== name);
  if (v.mapEmail && theirs(v.mapEmail)) v.mapEmail = undefined;
  if (!v.contact) return;
  const emails = v.contact.emails?.filter((e) => !theirs(e));
  if (v.contact.emails) v.contact.emails = emails?.length ? emails : undefined;
  if (v.contact.verified && theirs(v.contact.verified.email)) v.contact.verified = undefined;
  if (v.contact.email && theirs(v.contact.email)) {
    v.contact.email = emails?.[0];
    v.contact.via = undefined; // it said where the old address came from
  }
}
