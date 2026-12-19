import "./globals.css";

// Unmatched URLs. The app has two root layouts (app/(site) and app/(app)), so there is no single
// layout to draw a 404 inside; this page brings the landing page's plain stylesheet with it.
export const metadata = { title: "Page not found: StaffScout" };

export default function GlobalNotFound() {
  return (
    <html lang="en-GB">
      <body>
        <main className="container page">
          <h1>Page not found</h1>
          <p>That page doesn&rsquo;t exist. <a className="textlink" href="/">Go to StaffScout</a></p>
        </main>
      </body>
    </html>
  );
}
