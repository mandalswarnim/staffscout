# Lead quality on 19 December 2026

**31 of 46 venues (67%)** had a usable email, UK phone and premises address. Research identified three of four known rivals and flagged no genuine venues. Only three venues yielded a named manager or hiring contact with their own email.

| 46 London venues | 19 Dec 2026 |
|---|---|
| Website found | 45 (98%) |
| Named GM / hiring person | 14 (30%) |
| …with their own email | 3 (7%) |
| Any usable email | 40 (87%) |
| UK phone | 34 (74%) |
| Venue's own address | 37 (80%) |
| Ready to work (email + phone + address) | 31 (67%) |
| Rival agencies caught (of 4) | 3 |
| Real venues wrongly flagged as rivals | 0 |

This run used `scripts/report-venues.json` at `e22f598` with supplied websites and no credentials. It measures public website research on a fixed sample. It does not measure discovery across London or the production store. Sites, redirects and network availability change between runs, so the difference from 16 December cannot be attributed to code alone.

## Historical comparison from 16 December 2026

What StaffScout's nightly research gets for 46 real London venues (hotels, restaurants, bars, clubs and event venues) and 4 national staffing agencies. "Before" is the baseline at the time; "after" was the research revision tested that day. Both ran on the same list (`scripts/report-venues.json`) with each venue's website given, on the same day, from the same network.

| 46 London venues | Before | After |
|---|---|---|
| Website found | 30 (65%) | 36 (78%) |
| Named GM / hiring person | 2 (4%) | 12 (26%) |
| …with their own email | 0 (0%) | 3 (7%) |
| Any usable email | 28 (61%) | 32 (70%) |
| UK phone | 24 (52%) | 27 (59%) |
| Venue's own address | 0 (0%) | 30 (65%) |
| Ready to work (email + phone + address) | 0 (0%) | 24 (52%) |
| Rival agencies caught (of 4) | 0 | 3 |
| Real venues wrongly flagged as rivals | 0 | 0 |

**Ready to work** means an email, a UK phone number and the venue's own address: the bar the dashboard and the morning message now use.

### What changed the numbers

- **Named GM / hiring person (2 → 12):** names are read in any common layout. Firmdale's contacts pages list the GM as "General Manager <name> E: <their address>", with no punctuation, which the old pattern never matched.
- **With their own email (0 → 3):** all three Firmdale hotels now give the General Manager's own address as the email to use.
- **Website found (30 → 36):** a site whose domain is the venue's name now counts even when its page title doesn't say it (rules.co.uk, alexandrapalace.com, baolondon.com, troxy.co.uk).
- **Venue's own address (0 → 30):** read from the venue's own pages (schema.org data, or the London postcode its contact page repeats). Before, only Google Maps filled it in, and no Google key is set.
- **Rivals (0 → 3 of 4):** Berkeley Scott, Blue Arrow and Pertemps are recognised from their own websites. The Companies House SIC check (78xxx and 80xxx codes) catches them in production too; it isn't in these numbers because no Companies House key was set for this run. No real venue was flagged.

### Why some venues still give nothing

- **Blocked by this test's network, not by StaffScout (7 venues):** Claridge's, The Connaught and The Berkeley redirect to maybourne.com; Barrafina, The Wolseley, Brat, Olympia and Adecco redirect to other domains the sandbox didn't allow. In production these are followed normally.
- **The site blocks automated visitors (4 venues):** Gymkhana (Vercel checkpoint), Ronnie Scott's (Cloudflare), The Brewery and QEII Centre (403). StaffScout doesn't get round blocks, so these need Google Maps, OpenStreetMap or a human.
- **No email published (e.g. Hawksmoor, Rules):** contact forms only. Hunter (free plan) and the "wrong N" flow cover some of these.

## Run it yourself

```bash
npm run report -- --store 50
```

That uses the 50 best venues in your store: as stored now (before) against fresh research (after). It needs `DATABASE_URL`, does not update venue records, and reads each venue's own website.

```bash
npm run report -- --file scripts/report-venues.json --out after.json
```

That runs any list of `{ "name", "website", "rival" }`. Add `--lib <path to another checkout>/lib` to run another version for "before", then `--compare before.json after.json`.

## Per venue on 16 December (after)

People's names and personal work addresses are left out of this file; StaffScout stores them on the venue as usual.

| Venue | Email | Phone | Address | Named contact | |
|---|---|---|---|---|---|
| The Soho Hotel | (the named contact's own) | 02075593000 | 4 Richmond Mews, W1D 3DH | General Manager, with their own email |  |
| Ham Yard Hotel | (the named contact's own) | 02036422000 | One Ham Yard, W1D 7DT | General Manager, with their own email |  |
| Charlotte Street Hotel | (the named contact's own) | +442078062000 | 15-17 Charlotte Street, W1T 1RJ | General Manager, with their own email |  |
| The Savoy | – | +44(0)2074202300 | – | Executive Chef |  |
| Claridge's | – | – | – | – |  |
| The Connaught | – | – | – | – |  |
| The Berkeley | – | – | – | – |  |
| The Ned | enquiries@thened.com | + 44 020 3828 2000 | – | – |  |
| The Goring | people@thegoring.com | +442077694553 | 15 Beeston Place, SW1W 0JW | Managing Director |  |
| The Stafford London | reservations@thestaffordlondon.com | +442074930111 | 16-18 St James's Place, SW1A 1NJ | – |  |
| Hotel Cafe Royal | enquiries@hotelcaferoyal.com | +44 (0)20 7406 3333 | 8-10 Air Street, W1B 5AB | – |  |
| The Ritz London | recruitment@theritzlondon.com | +442074938181 | 150 Piccadilly, W1J 9BR | Executive Chef |  |
| Sea Containers London | seacontainers@seacontainerslondon.com | +4402037471000 | 20 Upper Ground, SE1 9PD | – |  |
| The Zetter | zetterrecruitment@thezetter.com | 02073244444 | 49-50 St John's Square, EC1V 4JJ | – |  |
| Corinthia London | recruitment.london@corinthia.com | +442073213050 | SW1A 2BD | Founder |  |
| Dishoom | hello@dishoom.com | 020 7420 9325 | 4 Derry Street, W8 5SE | Executive Chef |  |
| Hawksmoor | – | – | Unit B, 6 Corbet Place, E1 6NN | – |  |
| Padella | shoreditch@padella.co | – | 6 Southwark St, SE1 1TQ | – |  |
| St. John | careers@stjohnrestaurant.com | +442072510848 | 26 St. John Street, EC1M 4AY | – |  |
| Barrafina | – | – | – | – |  |
| The Wolseley | – | – | – | – |  |
| Gymkhana | – | – | – | – |  |
| Kiln | careers@kilnsoho.com | – | 58 Brewer St, W1F 9TL | – |  |
| Brat | – | – | – | – |  |
| Rules | – | 02078365314 | 34-35 Maiden Ln, WC2E 7LB | Head Chef |  |
| Sketch | info@sketch.london | +44-20-7659-4500 | 9 Conduit Street, W1S 2XG | – |  |
| Duck & Waffle | dwlondon@duckandwaffle.com | +4402036407310 | 110 Bishopsgate I, EC2N 4AY | – |  |
| The River Cafe | events@rivercafe.co.uk | +442073864200 | W6 9HA | – |  |
| Bao | info@baolondon.com | – | – | General Manager |  |
| Blacklock | hello@theblacklock.com | – | 24 Great Windmill Street, W1D 7LG | – |  |
| Quo Vadis | info@quovadissoho.co.uk | 020 7437 9585 | W1D 3LL | – |  |
| The Palomar | info@thepalomar.co.uk | +442074398777 | 34 Rupert Street, W1D 6DN | Head Chef |  |
| Bob Bob Ricard | soho.reservations@bobbobricard.com | +44 203 145 1000 | 1-3 Upper James Street, W1F 9DF | – |  |
| Fabric | events@fabriclondon.com | +44 20 7336 8898 | 77A Charterhouse Street, EC1M 6HJ | – |  |
| Ronnie Scott's | – | – | – | – |  |
| XOYO | info@xoyo.co.uk | – | 32-37 Cowper St, EC2A 4AP | – |  |
| Nightjar | jobs@barnightjar.com | +442033455152 | 129 City Road, EC1V 1JB | – |  |
| ExCeL London | info@excel.london | +44 (0)20 7069 5000 | E16 1XL | – |  |
| Olympia London | – | – | – | – |  |
| The Brewery | – | – | – | – |  |
| Tobacco Dock | info@tobaccodocklondon.com | 0207 680 4001 | E1W 2SF | Managing Director |  |
| Old Billingsgate | info@oldbillingsgate.co.uk | +442072832800 | 1 Old Billingsgate Walk, EC3R 6DX | – |  |
| Troxy | hello@troxy.co.uk | – | – | – |  |
| Alexandra Palace | recruitment@alexandrapalace.com | 02083654343 | N22 7AY | – |  |
| Roundhouse | selfmade@roundhouse.org.uk | – | – | – |  |
| QEII Centre | – | – | – | – |  |
| Berkeley Scott | – | – | – | – | rival caught |
| Blue Arrow | – | – | 33 Soho Square, W1D 3QU | – | rival caught |
| Adecco | – | – | – | – | agency, not caught |
| Pertemps | – | – | – | – | rival caught |
