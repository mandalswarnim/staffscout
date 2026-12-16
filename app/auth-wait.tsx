"use client";
import { useEffect, useState } from "react";
import { ClerkFailed, useClerk } from "@clerk/nextjs";

// Sign-in and sign-up are drawn by Clerk's script. On a slow phone connection that can take a
// while, and the page was blank until then. Say it's loading, and offer a retry if it stalls or fails.
export default function AuthWait({ what }: { what: string }) {
  // Rendered on the server too (Clerk isn't loaded there), so the message is in the first HTML.
  const clerk = useClerk();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(t);
  }, []);
  const retry = (
    <button type="button" className="btn btn--card" onClick={() => window.location.reload()}>
      Try again
    </button>
  );
  return (
    <>
      {!clerk.loaded && clerk.status !== "error" && (
        <div className="auth-wait" role="status">
          <span className="auth-wait__dot" aria-hidden="true" />
          <p>Loading {what}…</p>
          {slow && (
            <>
              <p className="note">This is taking longer than usual. Check your connection, then try again.</p>
              {retry}
            </>
          )}
        </div>
      )}
      <ClerkFailed>
        <div className="auth-wait" role="alert">
          <p>{what[0].toUpperCase() + what.slice(1)} didn&rsquo;t load.</p>
          <p className="note">Check your connection, or turn off any content blocker for this site, then try again.</p>
          {retry}
        </div>
      </ClerkFailed>
    </>
  );
}
