import { auth } from "@clerk/nextjs/server";
import { publicStats } from "@/lib/stats.ts";
import { subscriptionsOpen } from "@/lib/billing.ts";
import { PLANS } from "@/lib/plans.ts";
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
    you: "hotels in Soho",
    what: "Say what you staff and where.",
    then: "StaffScout looks through the London venues it checks every night: newly registered places, and venues whose own websites show jobs, events, openings or refurbishments. It ranks them by how likely they are to need staff, and tells you why each one is on the list.",
  },
  {
    you: "pitch 1",
    what: "Ask it to write to the venue you like.",
    then: "It drafts a short message in your agency’s name about why you’re getting in touch, and shows the email address, phone number and manager’s name if the venue publishes them. Change any word yourself, or ask for it shorter, warmer or as a call script.",
  },
  {
    you: "email 1",
    what: "Send it from your own email.",
    then: "Open the finished message in your email app, Gmail or Outlook, or copy it. You check it and press send, so replies come straight to you. StaffScout never emails a venue itself.",
  },
  {
    you: "sent",
    what: "Keep track as things move.",
    then: "Tell StaffScout it’s gone and it keeps a copy, then reminds you after 3 days if there’s no reply. Mark venues as replied, meeting or won, and see them all on one page.",
  },
];

const FAQ = [
  {
    q: "Where do the venues come from?",
    a: "Public sources: the Food Standards Agency’s hygiene register, Companies House, OpenStreetMap’s map of hospitality and event venues, and venues’ own websites, including the jobs, events, openings and refurbishments they announce there. Every venue shows its source and the date, so you can check it before you call.",
  },
  {
    q: "Is every venue definitely hiring?",
    a: "No. A venue is listed because something suggests it may need staff, such as registering recently or advertising a job. The reason is always shown. Details are gathered automatically and can be out of date, so check before you rely on them.",
  },
  {
    q: "Will it email venues for me?",
    a: "No. It writes the message and you send it from your own email. If a venue asks you to stop, mark it and StaffScout won’t show you that address again.",
  },
  {
    q: "Do I need to install anything?",
    a: "No. It works in the browser on your phone or computer.",
  },
  {
    q: "How many people can use it?",
    a: subscriptionsOpen()
      ? `Starter covers one person. Team covers up to ${PLANS.team.seats}, for £${PLANS.team.price} a month.`
      : "The plan covers one person.",
  },
  {
    q: "What happens when the trial ends?",
    a: subscriptionsOpen()
      ? `Your plan starts and we charge your card £${PLAN.price} for the first month, or £${PLANS.team.price} on Team. Cancel in Settings before the ${PLAN.trialDays} days are up and you pay nothing. Your venues and notes are kept in case you come back.`
      : `We don’t take a card for the trial. New subscriptions are paused at the moment, so after ${PLAN.trialDays} days StaffScout pauses, and your venues and notes are kept.`,
  },
  {
    q: "What do you do with our data?",
    a: "Your venues, messages and progress are visible only to your agency. The details are in our privacy policy.",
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
              <p className="hero__eyebrow">For London hospitality staffing agencies</p>
              <h1>Find the London venues worth calling this week.</h1>
            </div>
            <div className="hero__side">
              <p className="hero__lead">
                StaffScout checks public registers and venues&rsquo; own websites every night, ranks the London venues most likely to need staff, and drafts your first message. You send it from your own email.
              </p>
              <p className="hero__act">
                <a href="/sign-up" className="lp-cta btn">Start your {PLAN.trialDays}-day trial</a>
                <a href="#try" className="hero__more">Try it here</a>
              </p>
              <p className="hero__fine">{open ? <>Card needed, nothing charged for {PLAN.trialDays} days. Then £{PLAN.price} a month for one person, unless you cancel.</> : <>Free for {PLAN.trialDays} days. Then £{PLAN.price} a month for one person, if you choose to carry on.</>}</p>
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
                  <p className="steps__you"><span className="visually-hidden">You type: </span><code>{s.you}</code></p>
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
              Bigger agencies pay for a database, an email tool and somewhere to keep notes, and someone still has to join them up. StaffScout does the finding, the first draft and the record-keeping in one place.
            </p>
            <p className="motto">Hospitality first. We listen before we grow.</p>
            <p>
              For now StaffScout is only for hospitality staffing. We&rsquo;ll add other sectors once we&rsquo;ve talked to the agencies in them and understood the problems they need solved.
            </p>
          </div>
        </section>

        <section className="wrap sec" id="try" aria-labelledby="try-h">
          <h2 id="try-h">Try it here</h2>
          <div className="sec__body try">
            <div className="prose">
              <p>
                This runs the same commands as your account, on made-up sample venues. Type a role and an area, like <code>waiters in Soho</code>, then <code>pitch 1</code>.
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
              <b className="fig">£{PLAN.price}</b> a month for one person. No VAT to add.
            </p>
            <p>
              That covers everything StaffScout does today: ranked London venues with the reason each one is listed, published contact details, a map, message drafts, follow-up reminders and your progress in one place. The first {PLAN.trialDays} days are free{open ? ". You add a card to start, we charge it when the trial ends" : ", we don’t ask for a card"}, and you can cancel any time from Settings.
            </p>
            {open && <p>Working with colleagues? Team is £{PLANS.team.price} a month for up to {PLANS.team.seats} people, with everything shared.</p>}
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
          <p>StaffScout. Business development for staffing agencies. Made in London.</p>
          <nav aria-label="Footer">
            {userId ? <a href="/dashboard">Open dashboard</a> : <a href="/sign-in">Sign in</a>}
            <a href="/terms">Terms</a>
            <a href="/privacy">Privacy</a>
            {COMPANY.email && <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>}
          </nav>
          <p className="foot2__legal">
            Contains public sector information licensed under the <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">Open Government Licence v3.0</a>. Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.
          </p>
          <p className="foot2__legal">{[COMPANY.legalName, COMPANY.number && `Company no. ${COMPANY.number}`, COMPANY.address].filter(Boolean).join(" · ")}</p>
        </div>
      </footer>
    </div>
  );
}
