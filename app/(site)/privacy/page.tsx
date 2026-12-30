import { LegalPage } from "../../legal.tsx";
import { COMPANY, contact } from "@/lib/company.ts";

export const metadata = { title: "Privacy Policy: StaffScout" };

const PROCESSORS: [string, string, string][] = [
  ["Vercel", "Hosting and logs", "USA / EU"],
  ["Neon", "Database", "UK (London)"],
  ["Clerk", "Sign-in and team accounts", "USA"],
  ["Stripe", "Payments and invoices", "USA / EU"],
  ["Resend", "The daily email, if you turn it on, and delivery records for emails sent to venues before StaffScout stopped sending them", "USA"],
  ["Apple, Google, Mozilla or Microsoft", "Delivering notifications to your phone or browser, if you turn them on (encrypted, so they can't read them)", "USA"],
  ["Nebius", "AI that reads chat messages to StaffScout, rewords drafts when asked, and reads a venue's reply if you paste it in", "EU"],
  ["Companies House", "Public company register (we send only venue names)", "UK"],
  ["Food Standards Agency", "Public food hygiene register (we send only map areas)", "UK"],
  ["postcodes.io", "Postcode and map lookups (we send only postcodes and places)", "UK"],
  ["Brave Search", "Finding a venue's own website (we send only venue names)", "USA"],
  ["Google Maps (Places)", "Finding a venue's own website, phone and address (we send only venue names)", "USA"],
  ["OpenStreetMap (Overpass API)", "Finding hospitality premises and event venues and the details mapped for them (we send only map areas)", "Germany"],
  ["Hunter", "Finding a venue's published work email, and checking that an email address exists (we send the venue's web address, or the address being checked)", "France"],
  ["Cloudflare DNS", "Checking that a likely venue website exists and that its email domain takes mail (we send only web addresses)", "USA"],
];

export default function Privacy() {
  const us = COMPANY.legalName;
  return (
    <LegalPage title="Privacy Policy">
      <p>This policy explains what personal data {us} (&ldquo;we&rdquo;) handles in StaffScout and why. Questions or requests: {contact()}.</p>

      <h2>People who use StaffScout</h2>
      <p>For agency staff with an account, we are the controller of:</p>
      <ul>
        <li><strong>Account details</strong>: name, email, and sign-in method (password or Google/LinkedIn), held by Clerk.</li>
        <li><strong>Billing details</strong>: business name, address, VAT number and payment card, held by Stripe. We never see full card numbers.</li>
        <li><strong>If you connected iMessage before we retired it</strong>: a one-way code made from your number or Apple ID (never the number itself) and our old messaging provider&rsquo;s reference for the conversation. We no longer use either. They are deleted when you leave the agency, or sooner if you ask.</li>
        <li><strong>Reminders, if you turn them on</strong>: the address your browser gives us for notifications, or your choice to get a daily email. Both only say how many new venues and follow-ups there are. Turn them off in Settings at any time and we delete the address.</li>
        <li><strong>Messages you mark as sent</strong>: a copy of the message, the address it went to and the date, so your agency can see its history. You send them from your own email account, which we never have access to.</li>
        <li><strong>Replies you record</strong>: what a venue&rsquo;s answer was (such as &ldquo;wants rates&rdquo; or &ldquo;not now&rdquo;), the date, who recorded it and which message it answered. We never see your inbox.</li>
        <li><strong>Replies you paste in, if you choose to</strong>: we read the text once to suggest what the answer was and what you could say back, then discard it. We don&rsquo;t store or log it. Our AI provider (Nebius) may read it for this, with phone numbers, email addresses, web links and the names we hold for the venue masked first, though a name we can&rsquo;t recognise may still reach it. If the AI is off, nothing is sent.</li>
        <li><strong>Conversations with StaffScout</strong>: stored with phone numbers and email addresses masked, so your team can see its history. When a message isn&rsquo;t an exact command, our AI provider (Nebius) reads it so StaffScout can understand and reply. It receives that message and your own last 10 messages with StaffScout, with phone numbers and email addresses masked, plus your agency&rsquo;s list of venues and counts such as how many you contacted this week. It never receives other agencies&rsquo; data. We replace the names we hold for venue staff before it is sent, though a name we can&rsquo;t recognise in what you type may still reach it. Exact commands such as &ldquo;pitch 1&rdquo; are not sent to it.</li>
        <li><strong>Usage counts</strong>: how many searches, drafts, messages marked as sent and AI-read chat messages your agency uses, and which days it uses StaffScout, for fair-use limits and to see whether StaffScout is useful, and the AI&rsquo;s token counts and cost (no message content), for our spending cap.</li>
      </ul>
      <p>We use this to provide the service, take payment, keep it secure and support you. The legal bases are performing our contract with your agency and our legitimate interest in running and protecting the service. We keep account data while your agency is a customer and delete it within 30 days of closure, except invoices and payment records, which we keep for 6 years as UK tax law requires, and one-way codes showing that a person, or a payment card, has had a free trial, which we keep for 2 years so that each gets one. The card code is made from an identifier Stripe gives us: we never see or store your card number.</p>

      <h2>Venues and the people who run them</h2>
      <p>To help agencies find hospitality and security venues that need staff, StaffScout keeps a directory of London hospitality premises of all kinds: hotels, pubs, bars, restaurants, caf&eacute;s, takeaways, nightclubs, theatres, music venues, stadiums, and conference, exhibition and event venues. It includes places we have not yet seen any sign of needing staff. We are the controller of this directory. It holds:</p>
      <ul>
        <li><strong>Business details</strong>: the venue&rsquo;s name, address, location on a map, number of rooms or capacity where mapped, website, phone number, Instagram and LinkedIn company pages and a business email address published on its own website or found published under its web address by Hunter (such as info@ or jobs@). This includes the website, phone number and email address mapped for it on OpenStreetMap. A mapped email address is kept for our own research, and shown to agencies only when it is on the venue&rsquo;s own web address. The work email address of a manager named on the venue&rsquo;s website when the website shows it next to their name (for example a General Manager listed on a hotel&rsquo;s contacts page). Where none is published, the work email address of a manager named on the venue&rsquo;s website, at the venue&rsquo;s own web address, but only once Hunter&rsquo;s email check confirms that it exists. We only keep email addresses on the venue&rsquo;s own web address or its group&rsquo;s (for example a hotel group&rsquo;s domain), never personal addresses such as Gmail.</li>
        <li><strong>Names and job titles</strong> of people who run venues: company directors listed at Companies House (used only to confirm the business is a company; we do not show them to agencies as a contact), and managers named on the venue&rsquo;s own website (for example a General Manager or Head Chef).</li>
        <li><strong>Why the venue may need staff</strong>: its job adverts, that it is newly registered or waiting for its first food hygiene inspection, events it has coming up, and notices on its own website about opening, reopening or closing for refurbishment, with the date given or the date we first saw it.</li>
      </ul>
      <p>We collect this only from public sources: the Food Standards Agency&rsquo;s food hygiene register, the Companies House register, OpenStreetMap&rsquo;s map of London hospitality premises and event venues, the venue&rsquo;s own website (including the jobs, events, openings and refurbishments it announces there), its OpenStreetMap entry, its Google Maps listing, web search results that lead to it, and Hunter&rsquo;s index of email addresses published on the web. We also look up whether an email address&rsquo;s domain can receive mail. That check uses only the domain, sends no email, and can&rsquo;t tell us whether a particular person&rsquo;s inbox exists. We do not collect home addresses, dates of birth, personal phone numbers or personal email addresses.</p>
      <p>Our legal basis is legitimate interests: helping staffing agencies offer their services to businesses that are hiring. We have weighed this against the privacy of the people concerned. The data is limited to business contact details, almost all of them already published by venues or public registers (a manager&rsquo;s work address at the venue&rsquo;s own domain is used only once verified), it is used only for business-to-business contact, and anyone can object at any time. Because we collect it from public sources rather than from each person, we publish this notice instead of contacting everyone individually.</p>
      <p>Job adverts drop off after 30 days, new registrations, openings and refurbishments after 120 days, and events once they have happened. A map listing drops off 45 days after we last saw it. A venue with nothing left is deleted. Where a source gives no date, we keep the date we first saw it with the venue. We check contact details again about every 14 days, or 45 days if we found neither a website nor an email address.</p>
      <p>When an agency researches a venue or writes to it, a copy goes into that agency&rsquo;s own pipeline. That copy includes the outcome of any reply the agency records, but not the reply itself. For that copy the agency is the controller and we are its processor. Agencies must follow UK direct marketing rules: every message StaffScout drafts names the agency and offers an opt-out. Limited companies can be emailed about business services, but sole traders and partnerships need to have agreed first.</p>
      <p><strong>To be removed:</strong> if you run a venue, or your name appears in StaffScout, contact us ({contact()}) with the venue or your name. We will delete it from the directory and make sure it is not collected again, and ask any agency that holds a copy to delete it. To stop emails from one agency, reply to it and ask. It sends its emails itself, and should record that you asked, so StaffScout no longer shows it your address.</p>

      <h2>The public demo</h2>
      <p>The demo on our home page uses sample venues only. The conversation, sample search results and drafts stay in your tab: we don&rsquo;t save them, and closing the tab ends the demo. Nothing you type in it is sent to our AI provider. To limit abuse we count messages for a minute against a coded version of your IP address, held in memory only. Please don&rsquo;t enter personal information.</p>

      <h2>Cookies</h2>
      <p>We use only the cookies needed to keep you signed in (set by Clerk), to remember whether your side menu is open, and to take payment (set by Stripe on its checkout pages). We do not use advertising or analytics cookies.</p>

      <h2>Who we share data with</h2>
      <p>We use these providers. Those that hold your data (hosting, database, sign-in, payments, email and AI) work under contracts that protect it. The public data sources receive only search words, venue names, postcodes or map areas, never information about you or your agency. Where data leaves the UK it is covered by UK adequacy regulations or the International Data Transfer Addendum.</p>
      <table className="table">
        <thead><tr><th scope="col">Provider</th><th scope="col">Purpose</th><th scope="col">Location</th></tr></thead>
        <tbody>{PROCESSORS.map(([n, p, l]) => <tr key={n}><td>{n}</td><td>{p}</td><td>{l}</td></tr>)}</tbody>
      </table>
      <p>We do not sell personal data.</p>

      <h2>Data credits</h2>
      <p>Venue data contains public sector information from the Food Standards Agency and Companies House, licensed under the <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" className="textlink">Open Government Licence v3.0</a>. Map data © <a href="https://www.openstreetmap.org/copyright" className="textlink">OpenStreetMap contributors</a>, available under the Open Database Licence. Postcode data contains OS data © Crown copyright and database right, Royal Mail data © Royal Mail copyright and database right, and National Statistics data © Crown copyright and database right.</p>

      <h2>Your rights</h2>
      <p>You can ask to access, correct, delete or export your personal data, or object to how we use it, by contacting us ({contact()}). We reply within one month.</p>

      <h2 id="complaints">Complaints about your data</h2>
      <p>If you are unhappy with how we have handled your personal data, contact us ({contact()}) with &ldquo;Data complaint&rdquo; at the top and tell us what happened. We will confirm we have it within 30 days, look into it without undue delay, keep you informed and tell you the outcome. You can also complain to the Information Commissioner&rsquo;s Office at <a href="https://ico.org.uk/make-a-complaint/" className="textlink">ico.org.uk</a>.</p>

      <h2>Security</h2>
      <p>Data is encrypted in transit and at rest by our hosting and database providers. Access is limited to people who need it to run StaffScout. Each agency&rsquo;s data is kept separate from every other agency&rsquo;s.</p>

      <h2>Changes</h2>
      <p>We will update this page when our practices change and email account admins about significant changes.</p>
    </LegalPage>
  );
}
