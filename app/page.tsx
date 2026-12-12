import Mirror from "./mirror.tsx";
import TopBar from "./topbar.tsx";

export const dynamic = "force-dynamic";

export default function Home() {
  const number = process.env.LINQ_PHONE_NUMBER || "+15550101234";
  const sms = `sms:${number}?&body=START`;
  return (
    <>
      <TopBar current="home" sms={sms} />
      <main className="container">
        <section className="intro">
          <div>
            <h1>Text it like a sharp BD manager.</h1>
            <p className="lead">It finds London venues hiring right now, scores them, and writes the outreach.</p>
            <div className="intro__act">
              <a href={sms} className="btn btn--ink btn--lg">Text START to begin</a>
              <a href="/dashboard" className="textlink">Open the dashboard</a>
            </div>
            <p className="intro__num fig">{number}</p>
            <p className="intro__note">
              iMessage replies are invite-only: only numbers on the Linq allowlist get an answer, others are ignored without a reply.
              No invite? Try the live conversation on this page instead: it runs the same agent.
            </p>
          </div>
          <section className="stock try" aria-labelledby="try-h">
            <h2 id="try-h">Live conversation (redacted)</h2>
            <Mirror />
          </section>
        </section>

        <section className="commands" id="how" aria-labelledby="how-h">
          <h2 id="how-h">How it works</h2>
          <dl className="cmds">
            <div>
              <dt>hotels hiring chefs</dt>
              <dd>Live job ads grouped by venue, ranked by urgency.</dd>
            </div>
            <div>
              <dt>pitch 1</dt>
              <dd>A personal outreach message for that venue&rsquo;s manager.</dd>
            </div>
            <div>
              <dt>pipeline</dt>
              <dd>Every deal and its stage, replacing the Excel sheet.</dd>
            </div>
          </dl>

          <h3 className="tech__h">Under the hood</h3>
          <dl className="tech">
            <div>
              <dt>Demand</dt>
              <dd>Adzuna API, London ads from the last 14 days. Recruiters, agencies and guarding firms are filtered out, then ads are grouped by venue.</dd>
            </div>
            <div>
              <dt>Score</dt>
              <dd>Base 30, plus 8 per open role (up to 6), 5 per short department (up to 3), up to 12 for freshness and 8 for sector fit. Chains lose 25. Capped at 99.</dd>
            </div>
            <div>
              <dt>Outreach</dt>
              <dd><code>Qwen3-30B-A3B-Instruct-2507</code> on Nebius Token Factory writes a message under 70 words, with a template fallback.</dd>
            </div>
            <div>
              <dt>Messaging</dt>
              <dd>Linq webhook at <code>POST /api/linq/webhook</code>: acks at once, shows typing, replies through the Linq v3 API.</dd>
            </div>
            <div>
              <dt>State</dt>
              <dd>Upstash Redis, in memory as a fallback.</dd>
            </div>
            <div>
              <dt>Privacy</dt>
              <dd>Phone numbers are HMAC-hashed and never stored. The mirror is redacted. Test mode sends every email to your own inbox.</dd>
            </div>
            <div>
              <dt>Endpoints</dt>
              <dd><code>POST /api/brain</code>, <code>GET /api/turns</code>, <code>GET /api/dashboard</code>, <code>GET /api/health</code></dd>
            </div>
          </dl>
        </section>
      </main>
      <footer className="foot">
        <div className="container">
          <p>
            Built for small staffing agencies that win clients by cold calling. Replaces lead tools, email sequencers and CRM with one text thread. No app, no login.
          </p>
        </div>
      </footer>
    </>
  );
}
