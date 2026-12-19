"use client";
import { CircleAlert, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "cn";

// Something didn't load. Plain words, and a way to try again. useDash() also retries by itself
// every 8 seconds, so the page recovers without the button too.
type Props = { what: string; onRetry?: () => void; className?: string };

export default function ErrorState({ what, onRetry, className }: Props) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-start gap-3 rounded-xl border border-destructive/20 bg-destructive/5 p-5",
        className,
      )}
    >
      <div className="flex items-center gap-2 font-medium">
        <CircleAlert className="size-4 text-destructive" aria-hidden="true" />
        We couldn&rsquo;t load {what}
      </div>
      <p className="text-sm text-muted-foreground">Check your connection and try again.</p>
      {onRetry && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          <RotateCw /> Try again
        </Button>
      )}
    </div>
  );
}
