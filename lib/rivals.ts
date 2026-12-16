// Is this a real workplace an agency can supply, or another agency? Companies House says what a
// company does (its SIC codes): staffing, recruitment and guarding firms register under 78xxx and
// 80xxx whatever their name. Their own website says it too ("we supply temporary staff").
// Event staffing firms are the exception: while they are advertising for staff, an agency can
// supply them as a subcontractor, so they are kept and tagged.

/** SIC codes of the workplaces agencies supply: hotels, restaurants, bars, clubs, caterers, event and arts venues. */
export const HOSPITALITY_SIC = /^(551\d\d|552\d\d|559\d\d|561\d\d|562\d\d|563\d\d|82301|82302|90040|93110|93210|93290)$/;
/** Employment, temp and staffing agencies (78xxx), security and guarding firms (80xxx). */
export const AGENCY_SIC = /^(78\d{3}|80\d{3})$/;

export type Business = "hospitality" | "agency" | "other";

/** What a company's SIC codes say it does. An agency code wins over a hospitality one. */
export function businessOf(sic: string[] = []): Business | undefined {
  if (!sic.length) return undefined;
  if (sic.some((c) => AGENCY_SIC.test(c))) return "agency";
  if (sic.some((c) => HOSPITALITY_SIC.test(c))) return "hospitality";
  return "other";
}

/** Event staffing, promo and hostess firms: a subcontract client while they are hiring. */
export const EVENT_STAFFING =
  /\b(events? staff(ing)?|events? personnel|events? crew|promo(tional)? staff(ing)?|brand ambassadors?|hostess(es)?( agency)?|exhibition staff(ing)?|festival staff(ing)?|stewarding)\b/i;

// What a staffing or guarding business says about itself. Strong phrases are enough on their own;
// weak ones only count in twos.
const STRONG =
  /\b(staffing (agency|company|solutions|specialists?|provider)|recruitment (agency|consultancy|specialists?)|employment agency|temp(orary)? staff(ing)? (agency|solutions|provider)|we (supply|provide|place) (temporary |temp |casual |agency |flexible |experienced |trained |sia[- ]licensed )?(staff|workers|personnel|candidates|chefs|waiters|bar staff|security officers|door supervisors)|(manned|static) guarding|door supervision services|security guarding services|labour (supply|provider)|register (with us )?as a temp|join our (temp|staff|talent) (pool|bank|team of temps))\b/i;
// "Our clients" alone is not one: event venues and caterers say it all the time.
const WEAK = /\b((staff|workers|personnel|temps) (to|for) our clients|our clients'? staffing|temp(orary)? (assignments|shifts|work)|ad[- ]hoc staff|staff (supply|cover|bank)|agency workers?|book (our )?staff|our candidates|for employers)\b/gi;

/** Does the website's text read like a staffing, recruitment or guarding business? */
export function agencySite(text: string): boolean {
  if (STRONG.test(text)) return true;
  return new Set((text.match(WEAK) ?? []).map((w) => w.toLowerCase())).size >= 2;
}

/** The company number a UK company must show on its website ("Registered in England No. 01234567"). */
export function companyNumberIn(text: string): string | undefined {
  const m = text.match(
    /\b(?:company|registration|registered|reg\.?|incorporated)(?:\s+(?:in\s+)?(?:england|scotland|wales|northern ireland|england\s+(?:and|&)\s+wales))?(?:\s+(?:company|with))?\s*(?:no\.?|number|num\.?|#)\s*[:.-]?\s*((?:SC|NI|OC|SO|NC|R0)?\d{6,8})\b/i,
  );
  if (!m) return undefined;
  const raw = m[1].toUpperCase();
  const prefix = raw.match(/^[A-Z]+/)?.[0] ?? "";
  return prefix + raw.slice(prefix.length).padStart(8 - prefix.length, "0");
}
