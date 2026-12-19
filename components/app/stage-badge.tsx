import { Badge } from "@/components/ui/badge";
import { STAGE_OF, STATUS_LABEL, type Stage } from "@/app/(app)/(shell)/dashboard/format.ts";
import type { Lead } from "@/lib/types.ts";
import { cn } from "cn";

// A venue's pipeline stage: a coloured dot and the stage's name, so colour is never the only
// signal. The dot colours are the --stage-* tokens in app/(app)/app.css. "Message ready" and
// "Not now" keep their own words.
const DOT: Record<Stage | "lost", string> = {
  todo: "bg-stage-todo",
  contacted: "bg-stage-contacted",
  talking: "bg-stage-talking",
  done: "bg-stage-won",
  lost: "bg-stage-lost",
};

export default function StageBadge({ status, className }: { status: Lead["status"]; className?: string }) {
  const dot = status === "lost" ? DOT.lost : DOT[STAGE_OF[status]];
  return (
    <Badge variant="outline" className={cn("gap-1.5 font-normal text-foreground", className)}>
      <span className={cn("size-2 rounded-full", dot)} aria-hidden="true" />
      {STATUS_LABEL[status]}
    </Badge>
  );
}
