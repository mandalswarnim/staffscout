# Lead supply review, 25 December 2026

Use the free Greater London extract for the first load, small Overpass queries for changes, and the food register alongside venues' own pages. Spend £0. The limiting factor in this run was finding current evidence of demand.

## Sources and permissions

* [Geofabrik Greater London](https://download.geofabrik.de/europe/united-kingdom/england/greater-london/) served a 131,313,748 byte PBF successfully. It can be downloaded once and processed locally. The trial extracted 28,382 named nodes and ways. Ways use their first mapped point as an approximation. Relations are covered by nightly Overpass. A static listing is research material only.
* © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Keep visible [attribution and a licence link](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines) when displaying or exporting these results. The existing privacy page credits the data. Before public use, review the merged database against ODbL share-alike and offer the applicable derivative database or reconstruction materials under ODbL where required. Keep private agency information separate.
* [Overpass fair use](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html) favours extracts for bulk users. A small hotel count GET gave HTTP 406 at overpass-api.de and 504 at overpass.kumi.systems. The old event POST succeeded locally with 708 places. For one daily tile, separate name-first filters took 34.681 seconds for 50 venues. Three grouped, geographically bounded filters returned 50 in 0.591 seconds. These are single observations at different loads. A 35-second client timeout, server refusal or a partial response with a remark could explain a missed load. The original code treated a remark like an empty success. No production logs were accessed, so the historical cause is unconfirmed. The default is one of 36 tiles per UTC day. A failed tile is tried again the next day, then after 2, 4 and at most 7 days. A venue is never deleted because a refresh failed. Only places with their own website are stored, without cafés and takeaways (see below). Refresh the extract monthly if public queries are unreliable. Avoid weekly mode without regular imports.
* [FSA data](https://ratings.food.gov.uk/open-data) is available under the [Open Government Licence](https://ratings.food.gov.uk/terms-and-conditions). Contains public sector information licensed under the Open Government Licence v3.0. The business types endpoint confirmed 1, 7842 and 7843. A five-result unrestricted hotel request returned premises addresses. Routine inspections say little about staffing. Keep existing businesses as research candidates via the map. The awaiting-inspection query returned 593 records. The date means first observed awaiting inspection. Entries already inspected (`NewRatingPending`) are skipped, and so are those whose register number is more than 100,000 below the newest: they have been waiting since about mid-2025 or earlier. A change of operator is possible. Never infer an opening date or an inspection outcome.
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

## External careers sites

Terms read on 25 December 2026. This is a reading, not legal advice. **None is enabled.** Permission is never assumed from a public link, an API or robots.txt.

| Host | Venues linking to it are common | Terms |
|---|---|---|
| Harri | Yes, the most common | Not allowed without written permission |
| Greene King, PPHE, Dalata careers | Some | Not allowed, or only with consent |
| BambooHR, Workable, Teamtailor, Accor, Laine | Some | Unclear or not addressed |
| Leisurejobs | Some | Could not be read (refused) |

Worth asking in writing first: Harri, then Greene King and PPHE. When a venue's own page names the role, that page is the evidence and no outside host is needed.

## Measurement on 25 December 2026, second round

**118 ready, up from 50. The target was 150.** The ready rule did not change: a checked email, the venue's own address and a dated reason. No paid keys, job boards or production data.

The home page and up to three linked pages were saved for 7,550 sites, then for 874 more branches of small groups. Every rule was replayed on the same saved pages, so the steps compare like with like.

| Step | Ready |
|---|---:|
| Whole-domain directory check, role titles, first-seen dates | 51 |
| Vacancies and dated events read from ordinary page text | 140 |
| Shared London inboxes, postcodes one door out, more contact pages | 159 |
| Opening hours, everyday gigs and unrelated firms removed | 128 |
| Other branches of small groups added | 144 |
| Other venues' events, stale vacancy pages, old register entries removed | 125 |
| Mistakes from the second check removed | 118 |

* Reasons: 83 events, 23 hiring, 17 awaiting inspection or refurbishing, some overlapping. Sectors: 100 restaurants, pubs and bars, 7 event venues, 6 nightclubs, 5 hotels. 117 different inboxes; 17 are shared by a small group and marked `central`.
* **62 of the 118 rest only on New Year events and expire by 1 January.** The lasting figure is nearer 56 until new events and jobs are published. Expect the count to rise and fall with the calendar.
* 1,705 more venues had a checked email and an address but no current reason. That is still the main limit. A paid contact lookup would not help them.
* Of 8,424 sites tried, 5,998 could be read. The rest were down or broken (1,273), refused us (362), timed out after a retry (208), disallowed us in robots.txt (71), or had no site we could find (512).

### Independent checks

Two samples of 30 were opened on the live web by separate reviewers. The rules were tuned on the first, so only the second is a fair test. It was drawn before the last fixes.

| | First 30 | Second 30 | Target |
|---|---:|---:|---:|
| Email right for this venue | 27 | **29** | 27 |
| Reason true and dated right | 21 | **24** | |
| Good fit for temporary staff | 16 | **23** | 20 |
| All three | 14 | **19** | |

Known weak spots: small cafés and takeaways listed as restaurants, undated vacancy pages that carry no edit date, and specialist inboxes (events, reservations, applicants) where a general one also exists. The counts are judgements about fit, not reply rates. Nobody was contacted.

### Loading it

| Import | Venues | Database size | Sent to the database |
|---|---:|---:|---:|
| Whole map | 28,087 | about 28 MB | about 52 MB |
| Likely clients only (measured on 6,375) | about 7,400 | about 8 MB | about 14 MB |

Import only likely clients, which is now the default. Cafés and takeaways were 23% of the sites read and 6% of the ready venues.

The nightly job can research roughly 100 to 120 venues, so a full pass inside it would take over two months, longer than events last. After a release, load the map and run the backfill from a computer, and repeat the backfill about every two weeks. Moving that to a scheduled job outside the 300-second limit is the next step for freshness.
