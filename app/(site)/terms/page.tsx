import { LegalPage } from "../../legal.tsx";
import { COMPANY, contact } from "@/lib/company.ts";

export const metadata = { title: "Terms of Service: StaffScout" };

export default function Terms() {
  const us = COMPANY.legalName;
  return (
    <LegalPage title="Terms of Service">
      <p>These terms are an agreement between {us} (&ldquo;we&rdquo;) and the business that signs up for StaffScout (&ldquo;you&rdquo;, the agency). StaffScout is for businesses only; by creating an account you confirm you act for a business and may bind it to these terms.</p>

      <h2>1. The service</h2>
      <p>StaffScout finds venues advertising jobs, ranks them, drafts outreach, looks up publicly listed contact details, sends email on your behalf when you ask it to, and keeps your sales pipeline. You use it on the web and over iMessage. Rankings, drafts and contact details are generated automatically and may be wrong: check them before you rely on them.</p>

      <h2>2. Your account and team</h2>
      <p>Your agency is one account, for one person, unless we have agreed more with you. Account admins manage the agency profile, team and billing. You are responsible for what your team does in StaffScout and for keeping sign-in details secure. Tell us ({contact()}) if you think an account has been misused.</p>

      <h2>3. Trial, fees and cancellation</h2>
      <p>New agencies get a 14-day free trial with no card. After that, StaffScout is a monthly subscription at the price shown at checkout, billed in advance through Stripe, plus VAT where it applies. The subscription renews each month until cancelled. You can cancel any time in Settings; it then stops at the end of the period already paid, and we do not refund part-months. If a payment fails, the service keeps working for 7 days while the card is retried, then pauses until payment is made. We may change prices with at least 30 days&rsquo; notice by email; the change applies from your next renewal.</p>

      <h2>4. Fair use</h2>
      <p>Each plan includes generous monthly limits on searches and drafts and a daily limit on emails, shown in the app when reached. Do not use StaffScout to send bulk or unsolicited marketing beyond individual, relevant business-to-business outreach, to harass anyone, or to break any law.</p>

      <h2>5. Your outreach and the law</h2>
      <p>You decide who to contact and what is sent, and you are the sender of every message. You are responsible for complying with UK GDPR and the Privacy and Electronic Communications Regulations (PECR) when you contact venues, including honouring opt-out requests. StaffScout helps by naming your agency in each email, adding an opt-out line, and keeping a do-not-email list; when someone opts out, add them with &ldquo;block their@email.com&rdquo;. Emails go to the venues you choose; in test mode they go to your own inbox only.</p>

      <h2>6. Your data</h2>
      <p>Your pipeline, agency profile and conversations belong to you. We use them only to provide StaffScout, as described in our <a href="/privacy" className="textlink">Privacy Policy</a>. For venue contact data you store or use through StaffScout, you are the controller and we act as your processor under the data processing terms in section 11. When you close your account we delete your agency&rsquo;s data within 30 days, except billing records we must keep by law.</p>

      <h2>7. Third-party services</h2>
      <p>StaffScout relies on other providers, including job ad data, AI text generation, messaging, email delivery, hosting and payments. We are not responsible for their outages, but we will choose them with care and tell you about significant changes.</p>

      <h2>8. Availability and changes</h2>
      <p>We aim to keep StaffScout available and working well but do not promise it will be uninterrupted or error-free. We may improve or change features; if we remove something material to your use, we will give reasonable notice and you may cancel.</p>

      <h2>9. Liability</h2>
      <p>Nothing in these terms limits liability for death or personal injury caused by negligence, for fraud, or for anything that cannot be limited by law. Otherwise, neither party is liable for indirect or consequential loss, or loss of profit, revenue or business, and our total liability in any 12 months is limited to the fees you paid us in those 12 months.</p>

      <h2>10. Suspension and ending</h2>
      <p>You can stop using StaffScout at any time. We may suspend or close an account that breaks these terms or the law, or that leaves invoices unpaid, and will tell you why.</p>

      <h2>11. Data processing terms</h2>
      <p>Where we process personal data for you (mainly venue contact details and the messages you send), we: process it only on your documented instructions, which are these terms and your use of the app; keep it confidential and secure; use only the sub-processors listed in our Privacy Policy and tell you before adding new ones; help you respond to data subject requests; tell you without undue delay of a personal data breach; delete it when you close your account; and give you the information you reasonably need to show compliance. Data may be processed outside the UK by our sub-processors under UK-approved safeguards such as the International Data Transfer Addendum.</p>

      <h2>12. General</h2>
      <p>These terms are governed by the law of England and Wales, and the courts of England and Wales have exclusive jurisdiction. We may update these terms; we will email account admins about material changes at least 30 days before they apply. Questions: {contact()}.</p>
    </LegalPage>
  );
}
