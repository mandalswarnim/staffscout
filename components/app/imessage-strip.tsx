import Link from "next/link";
import { ArrowRight, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";

// A quiet line about using StaffScout by text. Until this member connects their iPhone it points
// to Settings (where the LINK code is made); once connected it says which number to text.
export default function ImessageStrip({ linked, number }: { linked: boolean; number: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-muted/40 px-4 py-3 text-sm">
      <MessageSquare className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-pretty">
        {linked ? (
          <>Your iMessage is connected. Text {number ? <span className="font-medium tabular-nums">{number}</span> : "StaffScout"} from your iPhone, for example &ldquo;hotels hiring chefs&rdquo;.</>
        ) : (
          <>Use StaffScout by text from your iPhone, and get the best new venues each morning.</>
        )}
      </p>
      {!linked && (
        <Button asChild variant="outline" size="sm">
          <Link href="/settings#imsg-h">Connect iMessage <ArrowRight /></Link>
        </Button>
      )}
    </div>
  );
}
