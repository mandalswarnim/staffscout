// A page not yet rebuilt with shadcn keeps its old look inside this wrapper: app/(app)/legacy.css
// styles only what sits under .legacy. Remove the wrapper when a page is rebuilt, and delete this
// file and legacy.css once nothing uses them.
export default function Legacy({ children }: { children: React.ReactNode }) {
  return <div className="legacy app">{children}</div>;
}
