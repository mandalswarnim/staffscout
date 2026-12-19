// Re-mounted on every navigation, so each page fades and rises in (CSS only; .page-enter in
// app/(app)/app.css, off for readers who prefer less motion). The shell around it stays still.
export default function PageTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-enter mx-auto w-full max-w-screen-2xl">{children}</div>;
}
