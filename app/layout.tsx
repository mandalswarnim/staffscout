export const metadata = {
  title: "StaffScout: find venues hiring now, over iMessage",
  description: "An AI business development agent for hospitality and security staffing agencies.",
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "-apple-system, system-ui, sans-serif", background: "#0f1115", color: "#e8e6e3" }}>
        {children}
      </body>
    </html>
  );
}
