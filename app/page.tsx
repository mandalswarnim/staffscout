import { Instrument_Serif } from "next/font/google";
import { publicStats } from "@/lib/stats.ts";
import Mirror from "./mirror.tsx";
import HeroDemo from "./_landing/hero-demo.tsx";
import Counters from "./_landing/counters.tsx";
import Reveal from "./_landing/reveal.tsx";
import Story from "./_landing/story.tsx";
import Roi from "./_landing/roi.tsx";
import { PLAN } from "./_landing/plan.ts";
import { COMPANY } from "@/lib/company.ts";
import "./_landing/landing.css";

export const dynamic = "force-dynamic";

const serif = Instrument_Serif({ weight: "400", style: ["normal", "italic"], subsets: ["latin"], variable: "--font-serif", display: "swap" });

const TRIAL = `Start ${PLAN.trialDays}-day free trial`;

const REPLACES = [
  { what: "Lead database", how: "Clay, Apollo, a spreadsheet of venues" },
  { what: "Email sequencer", how: "Instantly, Lemlist, mail merge" },
  { what: "CRM", how: "HubSpot, Pipedrive, “the Excel sheet”" },
  { what: "Cold-calling hours", how: "Ringing round venues to see who’s hiring" },
];

const FAQ = [
  {
    q: "Where do the venues come from?",
    a: "Live job ads for London from the last 14 days. Recruiters, staffing agencies and guarding firms are filtered out, and what’s left is grouped by venue, so each lead is a real employer with open roles right now.",
  },
  {
    q: "Will it email venues behind my back?",
    a: "No. Until you switch on live outreach in Settings, every email it “sends” lands in your own inbox instead. When you do go live it only sends what you tell it to, is capped at 100 emails a day, and never emails anyone who’s asked to stop.",
  },
  {
    q: "Do I need to install anything?",
    a: "No. You text it from the iPhone you already use, like a colleague. There’s also a web dashboard with your venues, pipeline and drafts.",
  },
  {
    q: "Can my team use it?",
    a: `Yes. One plan covers up to ${PLAN.seats} people. Everyone shares the agency’s pipeline, and each lead shows who owns it.`,
  },
  {
    q: "What happens when the trial ends?",
    a: `There’s no card to give during the trial. After ${PLAN.trialDays} days, pick the plan to keep going. If you don’t, StaffScout stops replying but your pipeline is kept.`,
  },
  {
    q: "What about privacy?",
    a: "Phone numbers are stored only as a one-way hash, never in plain text. Conversations on our site are redacted, and each agency’s pipeline is visible only to its own team.",
  },
];

const d = (ms: number) => ({ "--d": `${ms}ms` }) as React.CSSProperties;

export default async function Home() {
  const stats = await publicStats();
  return (
    <div className={`lp ${serif.variable}`}>
      <div className="lp__grain" aria-hidden="true" />
      <header className="nav">
        <div className="wrap nav__in">
          <a href="/" className="brand" aria-label="StaffScout home">
            <img src="/brand/mark.svg" alt="" width={30} height={22} />
            <span>Staff<b>scout</b></span>
          </a>
          <nav className="nav__links" aria-label="Main">
            <a href="#how">How it works</a>
            <a href="#try">Try it</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="nav__act">
            <a href="/sign-in" className="nav__signin">Sign in</a>
            <a href="/sign-up" className="cta cta--sm">Start free trial</a>
          </div>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero__glow" aria-hidden="true"><i /><i /><i /></div>
          <div className="wrap hero__in">
            <div className="hero__copy">
              <p className="eyebrow rise" style={d(0)}>
                <span className="dot" /> For London hospitality &amp; security staffing agencies
              </p>
              <h1 className="rise" style={d(80)}>
                Your next client is <em>hiring right now.</em>
              </h1>
              <p className="hero__lead rise" style={d(180)}>
                StaffScout finds the venues that are short-staffed this week, ranks them, writes the pitch and keeps your pipeline. You just text it.
              </p>
              <div className="hero__act rise" style={d(280)}>
                <a href="/sign-up" className="cta">{TRIAL}<span aria-hidden="true">→</span></a>
                <a href="#how" className="ghost">See how it works</a>
              </div>
              <ul className="hero__trust rise" style={d(360)}>
                <li>No card</li>
                <li>{PLAN.seats} seats</li>
                <li>Cancel anytime</li>
              </ul>
            </div>
            <div className="hero__demo rise" style={d(240)}>
              <HeroDemo />
            </div>
          </div>
        </section>

        <section className="wrap proof" aria-label="StaffScout in numbers">
          <Counters stats={stats} />
        </section>

        <section className="wrap replace" aria-labelledby="replace-h">
          <Reveal className="sec-head">
            <p className="kicker">One text thread</p>
            <h2 id="replace-h">Four tools and a phone, <em>or one thread.</em></h2>
            <p className="sec-lead">Small agencies win clients by ringing round. Bigger ones pay for a lead database, a sequencer and a CRM. StaffScout does the job of all of them, by text.</p>
          </Reveal>
          <div className="replace__grid">
            <ul className="stack">
              {REPLACES.map((r, i) => (
                <Reveal as="li" key={r.what} className="stack__item" delay={i * 110}>
                  <span className="stack__what">{r.what}</span>
                  <span className="stack__how">{r.how}</span>
                </Reveal>
              ))}
            </ul>
            <Reveal className="one" delay={300}>
              <img src="/brand/mark.svg" alt="" className="one__mark" />
              <p className="one__name">StaffScout</p>
              <p className="one__price"><span className="fig">£{PLAN.price}</span> a month, all of it</p>
              <p className="one__sub">Venues, scores, pitches, contacts, email and pipeline, for up to {PLAN.seats} people.</p>
            </Reveal>
          </div>
        </section>

        <section className="wrap how" id="how" aria-labelledby="how-h">
          <Reveal className="sec-head">
            <p className="kicker">How it works</p>
            <h2 id="how-h">From &ldquo;who&rsquo;s hiring?&rdquo; to <em>signed</em>, by text.</h2>
          </Reveal>
          <Story />
        </section>

        <section className="wrap try" id="try" aria-labelledby="try-h">
          <div className="try__in">
            <Reveal className="try__copy">
              <p className="kicker">Try it now</p>
              <h2 id="try-h">Text it here. <em>It&rsquo;s the real agent.</em></h2>
              <p className="sec-lead">This runs the same StaffScout your account gets, on sample venues. Try a role and an area, then &ldquo;pitch 1&rdquo;.</p>
              <ul className="try__ideas">
                <li><code>hotels hiring chefs</code></li>
                <li><code>security in Shoreditch</code></li>
                <li><code>pitch 1</code></li>
                <li><code>pipeline</code></li>
              </ul>
            </Reveal>
            <Reveal className="try__phone" delay={150}>
              <div className="phone phone--live">
                <div className="phone__screen">
                  <div className="phone__island" />
                  <div className="phone__head">
                    <span className="phone__avatar"><img src="/brand/mark.svg" alt="" /></span>
                    <span className="phone__name">StaffScout</span>
                    <span className="phone__meta">Demo · sample venues</span>
                  </div>
                  <Mirror />
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        <section className="wrap pricing" id="pricing" aria-labelledby="price-h">
          <Reveal className="sec-head">
            <p className="kicker">Pricing</p>
            <h2 id="price-h">One plan. <em>One client pays for it many times over.</em></h2>
          </Reveal>
          <div className="pricing__grid">
            <Reveal className="plan">
              <p className="plan__name">StaffScout for agencies</p>
              <p className="plan__price"><span className="fig">£{PLAN.price}</span><span>/month</span></p>
              <p className="plan__sub">{PLAN.trialDays} days free, no card. Then monthly, cancel anytime.</p>
              <ul className="plan__list">
                <li>Up to {PLAN.seats} team members, one shared pipeline</li>
                <li>Live London venues, ranked by urgency</li>
                <li>Pitches, venue emails and phone numbers</li>
                <li>Email outreach from your agency, up to 100 a day</li>
                <li>iMessage agent and web dashboard</li>
              </ul>
              <a href="/sign-up" className="cta cta--block">{TRIAL}<span aria-hidden="true">→</span></a>
            </Reveal>
            <Reveal delay={150}>
              <Roi />
            </Reveal>
          </div>
        </section>

        <section className="wrap faq" id="faq" aria-labelledby="faq-h">
          <Reveal className="sec-head">
            <p className="kicker">Questions</p>
            <h2 id="faq-h">Fair questions.</h2>
          </Reveal>
          <div className="faq__list">
            {FAQ.map((f, i) => (
              <Reveal key={f.q} delay={i * 60}>
                <details className="qa">
                  <summary>{f.q}<span aria-hidden="true" className="qa__plus" /></summary>
                  <p>{f.a}</p>
                </details>
              </Reveal>
            ))}
          </div>
        </section>

        <section className="final" aria-labelledby="final-h">
          <div className="final__glow" aria-hidden="true" />
          <Reveal className="wrap final__in">
            <img src="/brand/mark.svg" alt="" className="final__mark" />
            <h2 id="final-h">The venues hiring this week <em>won&rsquo;t wait.</em></h2>
            <p className="sec-lead">Set up your agency and send your first pitch today.</p>
            <a href="/sign-up" className="cta cta--lg">{TRIAL}<span aria-hidden="true">→</span></a>
            <p className="final__fine">No card · {PLAN.seats} seats · £{PLAN.price}/month after the trial</p>
          </Reveal>
        </section>
      </main>

      <footer className="foot2">
        <div className="wrap foot2__in">
          <a href="/" className="brand" aria-label="StaffScout home">
            <img src="/brand/mark.svg" alt="" width={26} height={19} />
            <span>Staff<b>scout</b></span>
          </a>
          <p>Business development for staffing agencies, by text. Made in London.</p>
          <nav aria-label="Footer">
            <a href="/sign-in">Sign in</a>
            <a href="#pricing">Pricing</a>
            <a href="/terms">Terms</a>
            <a href="/privacy">Privacy</a>
            <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>
          </nav>
          <p className="foot2__legal">{[COMPANY.legalName, COMPANY.number && `Company no. ${COMPANY.number}`, COMPANY.address].filter(Boolean).join(" · ")}</p>
        </div>
      </footer>
    </div>
  );
}
