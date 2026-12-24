import { auth } from "@clerk/nextjs/server";
import { publicStats } from "@/lib/stats.ts";
import { subscriptionsOpen } from "@/lib/billing.ts";
import { COMPANY } from "@/lib/company.ts";
import Mirror from "../mirror.tsx";
import HeroDemo from "../_landing/hero-demo.tsx";
import Counters from "../_landing/counters.tsx";
import Roi from "../_landing/roi.tsx";
import { PLAN } from "../_landing/plan.ts";
import AuroraField from "../_landing/aurora-field.tsx";
import "../_landing/landing.css";
import "../_landing/gradient-scene.css";
import LandingMotion from "../_landing/landing-motion.tsx";
import AnimatedNav from "../_landing/animated-nav.tsx";
import AnimatedFaq from "../_landing/animated-faq.tsx";
import "../_landing/interactions.css";
import "../_landing/aurora.css";

export const dynamic = "force-dynamic";

const STEPS = [
  {
    you: "hotels hiring chefs",
    what: "Tell it what you staff and where.",
    then: "It looks at every London job ad from the last 14 days, drops the ones posted by recruiters and agencies, and groups the rest by venue. Then it ranks the venues by how short-staffed they look: how many roles are open, how many departments are hiring, and how recent the ads are.",
  },
  {
    you: "pitch 1",
    what: "Ask it to write to the venue at the top.",
    then: "It writes a message of under 70 words about that venue’s actual vacancies, in your agency’s name, and finds the venue’s email address and phone number. Ask for it shorter, warmer or as a call script.",
  },
  {
    you: "email 1",
    what: "Send it yourself, or don’t.",
    then: "It emails the finished message to your own inbox. Read it, then forward it to the venue from your own address, so replies come straight back to you.",
  },
  {
    you: "won 1",
    what: "Keep track as things move.",
    then: "Every venue you’ve contacted, met or won goes into one pipeline. You can see it by texting “pipeline”, or in the web dashboard.",
  },
];

const FAQ = [
  {
    q: "Where do the venues come from?",
    a: "Job ads for London from the last 14 days. We filter out recruiters, staffing agencies and guarding firms, so every venue on your list is an employer with roles open right now.",
  },
  {
    q: "Will it email venues without me knowing?",
    a: "No. Messages go to your own inbox, and you decide whether to forward them to the venue.",
  },
  {
    q: "Do I need to install anything?",
    a: "No. You text it from the iPhone you already use. There’s also a web dashboard with your venues, pipeline and drafts.",
  },
  {
    q: "Can my team use it?",
    a: "The plan covers one person for now.",
  },
  {
    q: "What happens when the trial ends?",
    a: subscriptionsOpen()
      ? `We don’t take a card for the trial. After ${PLAN.trialDays} days, choose the plan to keep going. If you don’t, StaffScout stops replying, and your pipeline is kept in case you come back.`
      : `We don’t take a card for the trial. New subscriptions are paused at the moment, so after ${PLAN.trialDays} days StaffScout stops replying, and your pipeline is kept.`,
  },
  {
    q: "What do you do with our data?",
    a: "Phone numbers are stored only as a one-way hash, never as numbers. Each agency’s pipeline is visible only to its own team. The details are in our privacy policy.",
  },
];

export default async function Home() {
  // Signed-in members only see this page through /?home; give them a way back to the app.
  const [stats, { userId }] = await Promise.all([publicStats(), auth()]);
  const open = subscriptionsOpen();
  return (
    <div className="lp aurora">
      <LandingMotion />
      <header className="nav">
        <div className="wrap nav__in">
          <a href="/" className="brand">
            <img src="/brand/mark.svg" alt="" width={26} height={19} />
            StaffScout
          </a>
          <AnimatedNav />
          {userId ? (
            <a href="/dashboard" className="lp-cta btn btn--sm">Open dashboard</a>
          ) : (
            <>
              <a href="/sign-in" className="nav__signin">Sign in</a>
              <a href="/sign-up" className="lp-cta btn btn--sm">Start free trial</a>
            </>
          )}
        </div>
      </header>

      <main>
        <section className="wrap hero">
          <AuroraField />
          <div className="hero__copy">
            <div className="hero__title">
              <p className="hero__eyebrow">For London hospitality and security staffing agencies</p>
              <h1>Find the London venues that need staff this week.</h1>
            </div>
            <div className="hero__side">
              <p className="hero__lead">
                StaffScout reads every new hospitality and security job ad in London, works out which venues are the most short-staffed, and writes your first message to them. You run it by text, from the phone you already have.
              </p>
              <p className="hero__act">
                <a href="/sign-up" className="lp-cta btn">Start your {PLAN.trialDays}-day trial</a>
                <a href="#try" className="hero__more">Try it here</a>
              </p>
              <p className="hero__fine">{open ? <>No card needed. Then £{PLAN.price} a month for one person.</> : "No card needed. New subscriptions are paused at the moment."}</p>
            </div>
          </div>
          <div className="hero__demo">
            <HeroDemo />
          </div>
        </section>

        <div className="wrap">
          <Counters stats={stats} />
        </div>

        <section className="wrap sec" id="what" aria-labelledby="what-h">
          <h2 id="what-h">How it works</h2>
          <div className="sec__body">
            <ol className="steps">
              {STEPS.map((s) => (
                <li key={s.you}>
                  <h3>{s.what}</h3>
                  <p className="steps__you"><span className="visually-hidden">You text: </span><code>{s.you}</code></p>
                  <p>{s.then}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="wrap sec" aria-labelledby="why-h">
          <h2 id="why-h">Why we built it</h2>
          <div className="sec__body prose">
            <p>
              Small staffing agencies mostly win clients by ringing round venues to find out who&rsquo;s short. It works, but it eats the morning, and by the time you get through to a venue that was short last week, it may already have filled the roles.
            </p>
            <p>
              Bigger agencies pay for a lead database, an email tool and a CRM, and someone still has to join them up. StaffScout does the finding, the first message and the record-keeping in one text thread.
            </p>
          </div>
        </section>

        <section className="wrap sec" id="try" aria-labelledby="try-h">
          <h2 id="try-h">Try it here</h2>
          <div className="sec__body try">
            <div className="prose">
              <p>
                This is the same agent your account gets, running on sample venues. Type a role and an area, like <code>security in Shoreditch</code>, then <code>pitch 1</code>.
              </p>
            </div>
            <div className="phone phone--live">
              <div className="phone__screen">
                <div className="phone__island" />
                <div className="phone__head">
                  <span className="phone__avatar"><img src="/brand/mark.svg" alt="" /></span>
                  <span className="phone__name">StaffScout</span>
                  <span className="phone__meta">Sample venues</span>
                </div>
                <Mirror />
              </div>
            </div>
          </div>
        </section>

        <section className="wrap sec echo" id="cost" aria-labelledby="cost-h">
          <h2 id="cost-h">What it costs</h2>
          <div className="sec__body prose">
            <p className="price">
              <b className="fig">£{PLAN.price}</b> a month for one person.
            </p>
            <p>
              That covers everything StaffScout does: live London venues, rankings, pitches, venue contact details, the text agent and the dashboard. The first {PLAN.trialDays} days are free, we don&rsquo;t ask for a card, and you can cancel any time from Settings.
            </p>
            {!open && <p>New subscriptions are paused at the moment. You can still start a free trial.</p>}
            <Roi />
            <p className="hero__act">
              <a href="/sign-up" className="lp-cta btn">Start your {PLAN.trialDays}-day trial</a>
            </p>
          </div>
        </section>

        <section className="wrap sec" id="questions" aria-labelledby="q-h">
          <h2 id="q-h">Questions</h2>
          <div className="sec__body">
            <AnimatedFaq questions={FAQ} />
            {COMPANY.email && (
              <p className="qa__more">
                Something else? Email <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>.
              </p>
            )}
          </div>
        </section>
      </main>

      <footer className="foot2">
        <div className="wrap foot2__in">
          <p>StaffScout. Business development for staffing agencies, by text. Made in London.</p>
          <nav aria-label="Footer">
            {userId ? <a href="/dashboard">Open dashboard</a> : <a href="/sign-in">Sign in</a>}
            <a href="/terms">Terms</a>
            <a href="/privacy">Privacy</a>
            {COMPANY.email && <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>}
          </nav>
          <p className="foot2__legal">{[COMPANY.legalName, COMPANY.number && `Company no. ${COMPANY.number}`, COMPANY.address].filter(Boolean).join(" · ")}</p>
        </div>
      </footer>
    </div>
  );
}
