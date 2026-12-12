import Mirror from "./mirror.tsx";

export const dynamic = "force-dynamic";

export default function Home() {
  const number = process.env.LINQ_PHONE_NUMBER || "+15550101234";
  const sms = `sms:${number}?&body=START`;
  return (
    <main style={{ maxWidth: 640, margin: "0 auto", padding: "32px 20px" }}>
      <h1 style={{ fontSize: 34, margin: "0 0 8px" }}>StaffScout</h1>
      <p style={{ fontSize: 18, color: "#b8b4ad", margin: "0 0 24px" }}>
        Text it like a sharp BD manager. It finds London venues hiring chefs, waitstaff, housekeeping and security
        right now, scores them, and writes the outreach. No app, no login.
      </p>
      <a
        href={sms}
        style={{
          display: "block", textAlign: "center", background: "#34c759", color: "#fff", fontSize: 20,
          fontWeight: 700, padding: "18px 0", borderRadius: 14, textDecoration: "none",
        }}
      >
        Text START to begin
      </a>
      <p style={{ color: "#8a867f", fontSize: 14, marginTop: 8, textAlign: "center" }}>{number}</p>

      <h2 style={{ fontSize: 18, marginTop: 36 }}>How it works</h2>
      <ol style={{ color: "#b8b4ad", lineHeight: 1.7, paddingLeft: 20 }}>
        <li><b>"hotels hiring chefs"</b>: live job ads grouped by venue, ranked by urgency</li>
        <li><b>"pitch 1"</b>: a personal outreach message for that venue's manager</li>
        <li><b>"pipeline"</b>: every deal and its stage, replacing the Excel sheet</li>
      </ol>

      <Mirror />

      <p style={{ color: "#6f6b65", fontSize: 13, marginTop: 40 }}>
        Built for small staffing agencies that win clients by cold calling. Replaces lead tools, email sequencers and CRM with one text thread.
      </p>
    </main>
  );
}
