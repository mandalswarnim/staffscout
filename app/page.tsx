import Mirror from "./mirror.tsx";
import TopBar from "./topbar.tsx";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <>
      <TopBar current="home" />
      <main className="container">
        <section className="intro">
          <div>
            <h1>Text it like a sharp BD manager.</h1>
            <p className="lead">It finds London venues hiring right now, scores them, and writes the outreach.</p>
            <div className="intro__act">
              <a href="/sign-up" className="btn btn--ink btn--lg">Start 14-day free trial</a>
              <a href="/sign-in" className="textlink">Sign in</a>
            </div>
            <p className="intro__note">
              No card needed for the trial. Set up your agency, connect your iMessage, and text it like a colleague.
              The conversation on this page is a demo on sample venues; your own account searches live job ads, finds contacts and sends email.
            </p>
          </div>
          <section className="stock try" aria-labelledby="try-h">
            <h2 id="try-h">Try the demo (sample venues)</h2>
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
              <dd>Postgres, one shared pipeline per agency. Each team member keeps their own searches.</dd>
            </div>
            <div>
              <dt>Privacy</dt>
              <dd>Phone numbers are HMAC-hashed and never stored. Conversations are redacted. Until you switch on live outreach, every email goes to your own inbox.</dd>
            </div>
            <div>
              <dt>Endpoints</dt>
              <dd><code>POST /api/linq/webhook</code>, <code>POST /api/brain</code> (demo), <code>GET /api/health</code></dd>
            </div>
          </dl>
        </section>
      </main>
      <footer className="foot">
        <div className="container">
          <p>
            Built for small staffing agencies that win clients by cold calling. Replaces lead tools, email sequencers and CRM with one text thread. No app to install.
          </p>
        </div>
      </footer>
    </>
  );
}
