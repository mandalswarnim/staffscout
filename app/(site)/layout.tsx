import { headers } from "next/headers";
import { ClerkProvider } from "@clerk/nextjs";
import { appUrl } from "@/lib/billing.ts";
import "../globals.css";

const DESCRIPTION = "For London hospitality and security staffing agencies: venues that may need staff, why they are listed, and a first message drafted for you to send from your own email.";

export const metadata = {
  metadataBase: new URL(appUrl()),
  title: "StaffScout: find London venues that may need staff",
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    locale: "en_GB",
    siteName: "StaffScout",
    title: "Find the London venues worth calling this week",
    description: DESCRIPTION,
  },
};
// Clerk's Frontend API host is in the publishable key. Connecting to it early saves a round trip
// before the sign-in form can appear, which matters on a phone connection.
function clerkOrigin(): string | null {
  const key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";
  try {
    const host = Buffer.from(key.replace(/^pk_(live|test)_/, ""), "base64").toString().replace(/\$$/, "");
    return /^[a-z0-9.-]+$/i.test(host) ? `https://${host}` : null;
  } catch {
    return null;
  }
}
const clerk = clerkOrigin();

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <ClerkProvider nonce={nonce} afterSignOutUrl="/">
      <html lang="en">
        <head>
          {clerk && <link rel="preconnect" href={clerk} crossOrigin="" />}
          <link rel="preconnect" href="https://api.fontshare.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
          <link href="https://api.fontshare.com/v2/css?f[]=general-sans@400,500,600&display=swap" rel="stylesheet" />
          <link href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400&display=swap" rel="stylesheet" />
        </head>
        <body>{children}</body>
      </html>
    </ClerkProvider>
  );
}
