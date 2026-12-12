import type { DashData } from "./types.ts";
import { Empty, Failed, Loading } from "./states.tsx";

export default function DraftCard({ data, failed }: { data: DashData | null; failed: boolean }) {
  if (!data) return failed ? <Failed what="the draft" /> : <Loading rows={2} />;
  const d = data.draft;
  if (!d) return <Empty title="No draft yet" body={<>Send <b>pitch 1</b> to write outreach for the top venue.</>} />;
  return (
    <article className="stock letter">
      <p className="letter__to">To the manager at <b>{d.company}</b></p>
      <p className="letter__body">{d.text}</p>
      <p className="letter__by">{d.by ? `Drafted by ${d.by}` : "Drafted from the template"}</p>
    </article>
  );
}
