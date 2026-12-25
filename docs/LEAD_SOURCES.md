# Lead supply review, 25 December 2026

Use the free Greater London extract for the first load, small Overpass queries for changes, and the food register alongside venues' own pages. Spend £0. The limiting factor in this run was finding current evidence of demand.

## Sources and permissions

* [Geofabrik Greater London](https://download.geofabrik.de/europe/united-kingdom/england/greater-london/) served a 131,313,748 byte PBF successfully. It can be downloaded once and processed locally. The trial extracted 28,382 named nodes and ways. Ways use their first mapped point as an approximation. Relations are covered by nightly Overpass. A static listing is research material only.
* © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Keep visible [attribution and a licence link](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines) when displaying or exporting these results. The existing privacy page credits the data. Before public use, review the merged database against ODbL share-alike and offer the applicable derivative database or reconstruction materials under ODbL where required. Keep private agency information separate.
* [Overpass fair use](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html) favours extracts for bulk users. A small hotel count GET gave HTTP 406 at overpass-api.de and 504 at overpass.kumi.systems. The old event POST succeeded locally with 708 places. For one daily tile, separate name-first filters took 34.681 seconds for 50 venues. Three grouped, geographically bounded filters returned 50 in 0.591 seconds. These are single observations at different loads. A 35-second client timeout, server refusal or a partial response with a remark could explain a missed load. The original code treated a remark like an empty success. No production logs were accessed, so the historical cause is unconfirmed. The default is one of 36 tiles per UTC day. Failed tiles next come round in 36 days. Refresh the extract monthly if public queries are unreliable. Avoid weekly mode without regular imports.
* [FSA data](https://ratings.food.gov.uk/open-data) is available under the [Open Government Licence](https://ratings.food.gov.uk/terms-and-conditions). Contains public sector information licensed under the Open Government Licence v3.0. The business types endpoint confirmed 1, 7842 and 7843. A five-result unrestricted hotel request returned premises addresses. Routine inspections say little about staffing. Keep existing businesses as research candidates via the map. The awaiting-inspection query returned 593 records. The date means first observed awaiting inspection. A change of operator is possible. Never infer an opening date or an inspection outcome.
* [Companies House](https://developer.company-information.service.gov.uk/) needs a key. Registered offices are research candidates only. A matched workplace must supply a street address. [Planning applications](https://www.planning.data.gov.uk/docs) may precede trading by years. A planning decision alone does not identify a hiring operator. No new reusable London-wide council licensing feed established. The [London premises service](https://data.london.gov.uk/high-street-data-service/hsds-partnership-data/hsds-business-premises/) restricts access to participating public bodies and BIDs.
* Keep commercial feeds disabled pending written approval, including [Ticketmaster](https://developer.ticketmaster.com/support/faq/). Use [Event markup](https://schema.org/Event) and [JobPosting](https://developers.google.com/search/docs/appearance/structured-data/job-posting) on venue pages. Generic private hire, job alerts and speculative CV invitations are insufficient. Opening headings and undated jobs use their first observation. Set CAREERS_HOSTS only to comma-separated exact hostnames reviewed for commercial reuse. None approved in this trial. No blanket permission inferred from a link, a public API or [robots.txt](https://www.rfc-editor.org/rfc/rfc9309.html). Respect refusals, redirects and Retry-After. No login, form submission or social network harvesting.

## Lookup decision

Prices checked 25 December 2026 in USD. No sign-ups or keys. The HTTP tests below were unauthenticated availability checks, not paid quality trials. All three contribute zero usable records under the current permissions. Incremental yield after a licence change is unknown. Do not budget a conversion uplift.

| Option | Cost and evidence | Decision |
|---|---|---|
| [Brave Search](https://brave.com/search/api/) | $5 per 1,000 requests. Unauthenticated search returned 422. Storage rights require a separate agreement. | Reject standard plan. BRAVE_STORAGE_RIGHTS must stay unset. |
| [Places Text Search Enterprise](https://developers.google.com/maps/billing-and-pricing/pricing) | First 1,000 monthly free then $35 per 1,000. Endpoint GET returned 403. [Policies](https://developers.google.com/maps/documentation/places/web-service/policies) restrict indexing and retention of places content. Place IDs alone cannot supply the database. | Reject. Leave PLACES_STORAGE_RIGHTS unset. |
| [Hunter](https://hunter.io/pricing) | Free tier, advertised Starter from $34/month. Domain lookup returned 401. [Terms](https://hunter.io/terms-of-service) require written authorisation for sharing data with customers. | Reject. Leave HUNTER_REDISTRIBUTION_RIGHTS unset. |
| [Postcodes.io](https://api.postcodes.io/docs/licences/) and OSM | £0. One London postcode returned 200. It locates a known postcode, adds no inboxes. The map supplied 77 matches when merging FSA rows. | Use GB data with OS, Royal Mail and National Statistics attribution already on the privacy page. |
| [Overture Places](https://docs.overturemaps.org/guides/places/) | Open downloads with source-specific licences. No sample imported. | Possible later cross-check for missing websites, after source and attribution review. No assumed yield. |

Do not activate a paid key merely because permission is granted. Require a provider-side hard cap within the combined £20 including tax and exchange costs. Process-local daily limits alone cannot enforce a monthly spend across instances.

[DNS over HTTPS](https://developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/make-api-requests/dns-json/) returned 200 on a test MX query. Require MX or address fallback if no MX exists, reject [null MX](https://www.rfc-editor.org/info/rfc7505/), missing domains and unknown answers. Email must be published on the matched domain or its subdomain. DNS cannot verify the individual mailbox or consent. No SMTP checks. Recheck after 14 days, expire at 21, defer failed site discovery for 45 days. Jobs expire after 30 days, new registrations after 120, events at the end of their UTC date.

## Repeating the load

Use a private working directory. Never stage output/. In a clean checkout with no database or paid keys, run the following from the repository root with uv and Node 22 installed.

~~~sh
mkdir -p output
curl -fL https://download.geofabrik.de/europe/united-kingdom/england/greater-london-latest.osm.pbf -o output/london.pbf
uv run --no-project --with osmium python - <<'PY' > output/osm.ndjson
import osmium, json
for obj in osmium.FileProcessor('output/london.pbf').with_locations().with_filter(osmium.filter.TagFilter(('tourism','hotel'),*[('amenity',x) for x in 'restaurant pub bar cafe fast_food conference_centre exhibition_centre events_venue music_venue theatre nightclub'.split()],('leisure','stadium'))):
    if 'name' not in obj.tags or obj.is_relation(): continue
    point = obj.location if obj.is_node() else obj.nodes[0].location
    if point.valid():
        print(json.dumps(dict(type='node' if obj.is_node() else 'way',id=obj.id,lat=point.lat,lon=point.lon,tags=dict(obj.tags))))
PY
npm run collect -- pilot output/osm.ndjson
npm run report -- --supply --snapshot output/pilot-start.json
npm run report -- --supply --snapshot output/pilot-end.json
~~~

Repeat the pilot command to resume. Start in a fresh directory for an independent run. It samples one branch per known host and includes FSA domain discovery. The first 1,200 use deeper checks. Later checks read the home page and up to two priority links plus linked careers pages. It intentionally leaves other branches and map-only names without websites for normal backfill. It uses only local data and cannot know production objections. Never publish or use these local results for outreach.

For an authorised persistent store with the additive migration applied, use the following commands. The importer checkpoints every 500 lines in output/. Rerun on the same file to resume. A fresh extract starts a new pass. Research resumes from stored checks. Each backfill round takes up to 40 candidates. Run this outside the nightly window.

~~~sh
npm run collect -- osm-file output/osm.ndjson
npm run collect -- fsa
npm run collect -- backfill 10
npm run report
~~~

The report scans pages on demand. Only aggregates go to the console. Review output/sample.json privately. The sample is uniform without replacement. Sources and reason kinds can overlap. Exclusions are mutually exclusive, assigned at the first failed check. The app's London boundary is 25 km from the centre.

## Measurement on 25 December 2026

**50 ready, 100 short of target.** No paid keys, job boards, commercial listings or production data. The local pilot completed the map and FSA collection and checked 7,584 candidates, not every name in the store. There was no Companies House key. The founder's live baseline of 101 ready among 1,657 used different sources and rules and is not a controlled comparison.

| Local stage | Venues | Ready |
|---|---:|---:|
| Base commit 1ddf635, old event parser and same register records, before website research | 1,237 | 34 |
| Expanded import before research | 28,601 | 0 |
| After research | 28,601 | 50 |

All 34 old passes relied on static map listings alone. The benchmark used the same PBF, with the 593 register signals reconstructed from the collected rows for the old parser replay. It is a comparison of initial supply and qualification, not a matched old-versus-new crawl. The wider run used 12 workers for the first 1,200 candidates and 24 across distinct hosts for the remaining 6,384. The repeat script uses 12 throughout. During development I tightened location checks after discovering a foreign namesake and a dog-care business, rechecked seven cases and excluded past event dates. This was a development run, not an independent holdout. Live content, timeouts and parser changes will change repeat counts.

* 1,634 checked domain emails. Of the 50 ready venues, 30 had FSA records, 30 map records and 20 website reasons. There were 30 awaiting inspection, one refurbishment and 19 event venues with upcoming dates. No open roles qualified. The sector field grouped 41 under restaurants including pubs, seven under events and two under security including nightclubs. No hotel passed.
* First exclusions were 169 outside the radius or unlocated, 4,916 without premises addresses, 16,296 awaiting research, 5,628 without a current checked email, and 1,542 with contacts and premises but no current linked reason. The last group is the best place to improve event and vacancy coverage. A paid contact lookup alone would not make them ready.
* Reopened the source pages and reviewed a uniform 30 from the final report. All 30 addresses were present on the publisher's page. I counted **26/30 clearly attributable to the specific venue**, short of 27. Four had branch ambiguity, including two chain inboxes, a multi-location food operator and a theatre group. DNS and publication do not establish deliverability.
* I counted **21/30 sensible to approach** based on venue scale, activity and plausible use of temporary staff. I excluded four small cafés or counter-service sites, two centralised chains, two theatre ticket or customer-service contacts and one multi-location food business. This is a judgement about fit, not a response rate. No contact was made. All sampled register pages returned HTTP 200 and displayed awaiting-inspection evidence. Website event and refurbishment evidence was checked against the linked pages.

The next experiment should focus on consented careers hosts, venue-specific event calendars and branch-specific contact routing. Keep the threshold unchanged. Preserve first-observation dates, and avoid describing an observation as a confirmed opening or a proven vacancy.
