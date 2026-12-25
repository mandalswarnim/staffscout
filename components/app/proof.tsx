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
              {p.kind}: {p.title}
            </span>
            <span className="block text-sm text-muted-foreground">
              {[p.when, p.source].filter(Boolean).join(" · ")}
              {p.old && ". It may be filled by now"}
            </span>
            {href && (
              <a
                className="inline-flex items-center text-sm text-primary underline underline-offset-4 max-md:min-h-11"
                href={href}
                target="_blank"
                rel="noreferrer"
              >
                See where we found it<span className="sr-only">: {p.title} (opens in a new tab)</span>
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}
