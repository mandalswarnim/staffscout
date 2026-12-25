import { headers } from "next/headers";
import { ClerkProvider } from "@clerk/nextjs";
import { Geist } from "next/font/google";
import Providers from "@/components/app/providers.tsx";
import "./app.css";

// The root layout of the signed-in app (dashboard, settings, onboarding). The landing page has its
// own root layout in app/(site)/, so Tailwind and the shadcn theme never load there, and moving
// between the two is a full page load.

const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });

export const metadata = {
  title: "StaffScout",
  description: "Find London venues that may need staff, and keep track of who you contact.",
};
export const viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1 };

// Clerk's user and organisation menus in the app's type.
const CLERK = { variables: { fontFamily: "inherit", colorPrimary: "#3b6b3d", borderRadius: "0.625rem" } };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <ClerkProvider nonce={nonce} afterSignOutUrl="/" appearance={CLERK}>
      <html lang="en-GB" className={geist.variable} suppressHydrationWarning>
        <body>
          <Providers nonce={nonce}>{children}</Providers>
        </body>
      </html>
    </ClerkProvider>
  );
}
