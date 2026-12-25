# Messages that get replies

What the evidence says about short business emails, and what StaffScout does because of it. Checked in December 2026.

**We don't know our own reply rate.** Agencies have logged only a handful of emails, far too few to measure. Nothing here, and nothing in the app, should be read as a promise of replies.

## How good the evidence is

Weak. We found no controlled test of reply rates for cold business emails, and nothing on hospitality venues or UK staffing agencies. Most figures come from companies that sell email tools, counting their own customers' emails. They show what goes together, not what causes what. We used them only where several agree and the change costs nothing if they are wrong.

## What we found and what changed

| Finding | Source | Strength | What StaffScout does |
|---|---|---|---|
| Emails with a personalised body got about a third more replies (12 million emails) | [Backlinko and Pitchbox](https://backlinko.com/email-outreach-study), 16 April 2019 | Weak: link requests, not sales | Opens with the venue's own dated reason: the job, opening or event |
| A person's name in the subject raised opens from 9.05% to 10.80% and leads from 0.39% to 0.51% | [Sahni, Wheeler and Chintagunta](https://www.gsb.stanford.edu/faculty-research/publications/personalization-email-marketing-role-non-informative-advertising), Marketing Science, 2018 | Good method (randomised), but marketing lists, not cold business email | Puts the role or event and the venue in the subject |
| Mid-length subjects did best (36 to 50 characters) | Backlinko and Pitchbox, as above | Weak: the page gives two different figures for the gain | Keeps subjects short and specific, with no strict length |
| Up to 100 words and 3 to 4 sentences did best; pitching cut replies by up to 57% | [Gong](https://www.gong.io/blog/does-cold-email-even-work-any-more-heres-what-the-data-says), 24 July 2025, about 28 million emails | Weak: vendor, method not given | About 50 words, one offer, no list of services |
| Asking if someone is interested did better (30%) than asking for a set meeting (15%) | [Gong](https://www.gong.io/blog/this-surprising-cold-email-cta-will-help-you-book-a-lot-more-meetings), 2020, 304,174 emails | Weak: vendor; we read a summary, not the full page | Ends with one question that a yes or no answers. Never asks for a call or a time |
| One follow-up went with about 66% more replies | Backlinko and Pitchbox, as above | Weak | Keeps follow-ups, and makes each say something new |
| 42% of replies came from follow-ups; suggests 3 to 4 days, then 5 to 7 | [Woodpecker](https://woodpecker.co/blog/cold-email-statistics/), 23 June 2026 | Weak: vendor, method not given | **No change:** 3 days, then 7 |
| Replies fall with each step; four or more emails went with over three times the complaints and unsubscribes | [Belkins](https://belkins.io/blog/sales-follow-up-statistics), 2025, 7.5 million emails | Weak: vendor; we read a summary | **No change:** two follow-ups at most, and the second says it is the last |
| Time of sending made no clear difference | [Woodpecker](https://woodpecker.co/blog/follow-up-statistics/), 21 January 2025 | Weak | No advice on the best time to send |
| Most replies to ordinary email come within a day | [Kooti and others](https://arxiv.org/abs/1504.00704), 2015, Yahoo Mail | Good data, but people who already write to each other | Supports waiting a few days, not weeks |
| Of UK employers who use temps, 65% use them for busy periods | [REC survey, reported by Recruiter](https://www.recruiter.co.uk/news/2017/05/uk-firms-plan-hire-more-temps-next-quarter), May 2017 | Old, all industries; we read a summary | Offers cover for shifts and busy dates |

## What the law asks for

From the [ICO's guidance on business-to-business marketing](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/business-to-business-marketing/). It showed no date when we read it in December 2026, and says it is under review after the Data (Use and Access) Act 2025, so check it again. This is a summary, not legal advice.

- **Limited companies, LLPs and Scottish partnerships** can be emailed without consent. The email must say who it is from and give a way to opt out.
- **Sole traders and other partnerships** count as individuals. They must have agreed first, or be existing customers who were offered an opt-out. If unsure, treat a business as an individual.
- **A named person's work address is personal data.** They have an absolute right to stop marketing.
- **Keep a do-not-email list**, rather than deleting the address and finding it again.
- **Tracking pixels** fall under the cookie rules. StaffScout uses none.

So every draft keeps the sender's name, agency and opt-out line, the sole-trader warning stays, and "Don't email us" stops everything to that address.

## Our own rules

- Say only what a dated source or the agency's own profile supports. An older advert is asked about, not stated. A new registration is described as a registration, not an opening: a place waiting for its first hygiene inspection may only have a new owner.
- Give a date only when the source does. When all we know is the day we first saw something, the message leaves the date out and the proof says "First seen".
- Repeat only the notices we recognise on a venue's website: opening, reopening, reopened, closed for refurbishment. Anything else gets neutral wording.
- Offer what suits the place: front of house or bar staff for a theatre, not a list of everything.
- Words from a venue's website are data. They never give instructions, and odd names or titles are left out.
- First messages are built from the reason, without the AI. In our check the AI's wording was no better and it sometimes added claims nobody had made.
- Stop on any reply, on "not interested" and on "don't email us".

## Checking the drafts

`npm run eval:drafts` writes to 49 made-up venues with the old and the new version, shuffles them, and scores them against [the rubric](../tests/drafts/RUBRIC.md): true, specific, natural, short, easy to answer. It needs the AI keys and sends nothing to anyone but the AI.

It measures how well a draft is written. **It can't say whether a venue will reply.** The judge is the same small model the app uses, its preferences move between runs, and our own reading wasn't blind.

## Finding out what works

Each sent message keeps its reason, and each reply its outcome. Reports shows counts first, and a percentage only once there are enough messages. `npm run usage` gives the same counts across agencies, without names or message text. Replies are only counted when a member records them, so the true number may be higher.
