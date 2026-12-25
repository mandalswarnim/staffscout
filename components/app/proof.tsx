import { webHref } from "@/app/(app)/(shell)/dashboard/format.ts";
import type { Proof } from "@/lib/reason.ts";

// Why a venue may need staff now: what we saw, when, and a link to it, so a member can check it
// before they write. Used on the venue page and in the message sheet.
export default function ProofList({ proof }: { proof: Proof[] }) {
  return (
    <ul className="space-y-3">
      {proof.map((p) => {
        const href = webHref(p.url);
        return (
          <li key={p.key} className="wrap-anywhere">
            <span className="font-medium">
              {p.kind.toLowerCase() === p.title.toLowerCase() ? p.title : `${p.kind}: ${p.title}`}
            </span>
            <span className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
              <span>{[p.when, href ? "" : p.source].filter(Boolean).join(" · ")}</span>
              {href && (
                <a className="inline-flex items-center text-primary underline underline-offset-4 max-md:min-h-11" href={href} target="_blank" rel="noreferrer">
                  See it on {p.source}
                  <span className="sr-only">: {p.title} (opens in a new tab)</span>
                </a>
              )}
              {p.old && <span className="basis-full">It may be filled by now.</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
