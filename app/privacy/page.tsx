import { LegalPage } from "../legal.tsx";
import { COMPANY, contact } from "@/lib/company.ts";

export const metadata = { title: "Privacy Policy: StaffScout" };

const PROCESSORS: [string, string, string][] = [
  ["Vercel", "Hosting and logs", "USA / EU"],
  ["Neon", "Database", "UK (London)"],
  ["Clerk", "Sign-in and team accounts", "USA"],
  ["Stripe", "Payments and invoices", "USA / EU"],
  ["Linq", "iMessage delivery", "USA"],
  ["Resend", "Email delivery", "USA"],
  ["Nebius", "AI drafting of outreach messages", "EU"],
  ["Adzuna", "Public job ads (no personal data is sent to them)", "UK"],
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
        <li><strong>Your iMessage handle</strong>: stored only as a keyed one-way hash so we can recognise your messages; we do not keep the number or Apple ID itself.</li>
        <li><strong>Conversations with StaffScout</strong>: stored with phone numbers and email addresses masked, so your team can see its history.</li>
        <li><strong>Usage counts</strong>: how many searches, drafts and emails your agency uses, for fair-use limits.</li>
      </ul>
      <p>We use this to provide the service, take payment, keep it secure and support you. The legal bases are performing our contract with your agency and our legitimate interest in running and protecting the service. We keep account data while your agency is a customer and delete it within 30 days of closure, except invoices and payment records, which we keep for 6 years as UK tax law requires.</p>

      <h2>Venue contacts</h2>
      <p>StaffScout looks up business contact details that venues publish on their own websites, such as a general or HR email address and phone number, and stores them in your agency&rsquo;s pipeline. For this data your agency is the controller and we are its processor. Agencies use it for business-to-business outreach under their legitimate interests, and every email names the agency and offers an opt-out. If you are a venue and want to stop hearing from an agency, reply &ldquo;unsubscribe&rdquo; to its email or contact us and we will pass it on.</p>

      <h2>The public demo</h2>
      <p>The demo on our home page uses sample venues only. What you type is stored with numbers and emails masked and shown to other visitors in the demo conversation, so please don&rsquo;t enter personal information. We use your IP address briefly to limit abuse and do not store it.</p>

      <h2>Cookies</h2>
      <p>We use only the cookies needed to keep you signed in (set by Clerk) and to take payment (set by Stripe on its checkout pages). We do not use advertising or analytics cookies.</p>

      <h2>Who we share data with</h2>
      <p>We use these sub-processors, each under a contract that protects your data. Where data leaves the UK it is covered by UK adequacy regulations or the International Data Transfer Addendum.</p>
      <table className="table">
        <thead><tr><th scope="col">Provider</th><th scope="col">Purpose</th><th scope="col">Location</th></tr></thead>
        <tbody>{PROCESSORS.map(([n, p, l]) => <tr key={n}><td>{n}</td><td>{p}</td><td>{l}</td></tr>)}</tbody>
      </table>
      <p>We do not sell personal data.</p>

      <h2>Your rights</h2>
      <p>You can ask to access, correct, delete or export your personal data, or object to how we use it, by contacting us ({contact()}). We reply within one month. If you are unhappy with our answer you can complain to the Information Commissioner&rsquo;s Office at ico.org.uk.</p>

      <h2>Security</h2>
      <p>Data is encrypted in transit and at rest by our hosting and database providers. Access is limited to people who need it to run StaffScout. Each agency&rsquo;s data is kept separate from every other agency&rsquo;s.</p>

      <h2>Changes</h2>
      <p>We will update this page when our practices change and email account admins about significant changes.</p>
    </LegalPage>
  );
}
