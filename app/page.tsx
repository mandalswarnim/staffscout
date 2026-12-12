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
          </div>
          <section className="stock try" aria-labelledby="try-h">
            <h2 id="try-h">Live conversation (redacted)</h2>
            <Mirror />
          </section>
        </section>

        <section className="commands" id="how" aria-labelledby="how-h">
          <h2 id="how-h">How it works</h2>
          <dl>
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
