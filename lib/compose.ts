// The message a member sends from their own email account: the full text, and links that open it in
// their email app, Gmail or Outlook. Pure and safe for the browser. StaffScout never sends it.

export type Mail = { to: string; subject: string; body: string };
export type MailApp = "default" | "gmail" | "outlook";

/** Longer links are cut off by some email apps and by Windows, so those are copied by hand instead. */
export const MAX_LINK = 1900;

const enc = (s: string) => encodeURIComponent(s.replace(/\r\n?/g, "\n").replace(/\n/g, "\r\n"));
const line = (s: string) => encodeURIComponent(s.replace(/[\u0000-\u001f\u007f]+/g, " ").trim());

export const fullText = (text: string, signOff: string, optOut: string) => `${text.trim()}\n\n${signOff}\n\n${optOut}`;

/** A link that opens the message ready to send, or null when the message is too long for one. */
export function composeLink(app: MailApp, { to, subject, body }: Mail): string | null {
  const [t, s, b] = [line(to), line(subject), enc(body)];
  const url =
    app === "gmail" ? `https://mail.google.com/mail/?view=cm&fs=1&to=${t}&su=${s}&body=${b}`
    : app === "outlook" ? `https://outlook.office.com/mail/deeplink/compose?to=${t}&subject=${s}&body=${b}`
    : `mailto:${t.replace(/%40/g, "@")}?subject=${s}&body=${b}`;
  return url.length > MAX_LINK ? null : url;
}
