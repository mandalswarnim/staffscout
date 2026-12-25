// Before/after report on real venues: what research gives an agency for each one.
//
//   npm run report -- --file venues.json            research each venue now (list of {name, website?, rival?})
//   npm run report -- --store 50                     the 50 best venues in the store: as stored (before)
//                                                     against research run now (after); needs DATABASE_URL
//   npm run report -- --file venues.json --lib ../old/lib --out old.json
//                                                     run another version's research (e.g. main) for "before"
//   npm run report -- --compare old.json new.json    print the comparison table of two saved runs
//
// Nothing is saved to the store. Network: each venue's own website (and the free postcode, DNS and
// map lookups the research uses).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { supplyReport, compare, summarise, type Outcome } from "../lib/report.ts";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

type Input = { name: string; website?: string; rival?: boolean };

async function run(inputs: Input[], lib: string): Promise<Outcome[]> {
  const { research } = await import(resolve(lib, "contacts.ts"));
  const out: Outcome[] = [];
  let i = 0;
  // A few at a time, so no site sees more than one visitor from us at once.
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (i < inputs.length) {
        const v = inputs[i++];
        const r = await research(v.name, { website: v.website, deep: true, timeoutMs: 25_000 }).catch(() => ({ contact: {}, people: [] }));
        const address = r.site?.address ? [r.site.address.street, r.site.address.postcode].filter(Boolean).join(", ") : r.place?.address;
        out.push({ name: v.name, rival: v.rival, website: r.contact.website, contact: r.contact, people: r.people, address, flaggedRival: !!r.site?.agency && !r.site?.eventStaffing });
        process.stderr.write(`${out.length}/${inputs.length} ${v.name}: ${r.contact.email ?? "no email"}${r.people[0] ? `, ${r.people[0].name} (${r.people[0].role})` : ""}\n`);
      }
    }),
  );
  return inputs.map((v) => out.find((o) => o.name === v.name)!);
}

const save = (path: string | undefined, data: unknown) => path && writeFileSync(path, JSON.stringify(data, null, 1));

if (args.includes("--supply") || !args.length) {
  const { db } = await import("../lib/db.ts");
  const report = supplyReport();
  if (opt("snapshot")) {
    for (const v of JSON.parse(readFileSync(opt("snapshot")!, "utf8"))) report.add(v);
  } else {
    let after = "";
    for (;;) {
      const page = await db().venuePage(after, 500);
      if (!page.length) break;
      page.forEach(report.add);
      after = page[page.length - 1].id;
    }
  }
  mkdirSync("output", { recursive: true });
  save("output/sample.json", report.sample());
  console.log(report.totals);
  console.log("Random sample in output/sample.json. © OpenStreetMap contributors, https://www.openstreetmap.org/copyright");
} else if (args.includes("--compare")) {
  const [a, b] = args.slice(args.indexOf("--compare") + 1);
  const load = (p: string) => JSON.parse(readFileSync(p, "utf8")) as Outcome[];
  console.log(compare(summarise(load(a)), summarise(load(b))));
} else if (opt("store")) {
  const { db } = await import("../lib/db.ts");
  const { isLead } = await import("../lib/venues.ts");
  const venues = (await db().venuePage("", 5000)).filter(isLead).sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, Number(opt("store")));
  const before: Outcome[] = venues.map((v) => ({
    name: v.name, website: v.contact?.website, contact: v.contact ?? {}, people: v.people ?? [],
    address: v.placeFrom === "premises" ? [v.address, v.postcode].filter(Boolean).join(", ") || undefined : undefined,
    flaggedRival: v.rival,
  }));
  const after = await run(venues.map((v) => ({ name: v.name, website: v.contact?.website })), resolve(import.meta.dirname, "../lib"));
  save(opt("out"), { before, after });
  console.log(compare(summarise(before), summarise(after)));
} else {
  const file = opt("file");
  if (!file) {
    console.error("Usage: npm run report -- --file venues.json [--lib path/to/lib] [--out result.json] | --store 50 | --compare a.json b.json");
    process.exit(1);
  }
  const inputs = JSON.parse(readFileSync(file, "utf8")) as Input[];
  const outcomes = await run(inputs, opt("lib") ? resolve(opt("lib")!) : resolve(import.meta.dirname, "../lib"));
  save(opt("out"), outcomes);
  const s = summarise(outcomes);
  console.log(compare(s, s).split("\n").map((l) => l.replace(/\| [^|]*\|$/, "|")).join("\n"));
}
