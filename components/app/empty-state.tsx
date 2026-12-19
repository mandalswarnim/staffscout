import type { LucideIcon } from "lucide-react";
import { cn } from "cn";

// Nothing to show yet: say why, and what happens next. Optional icon and action.
type Props = { title: string; children?: React.ReactNode; icon?: LucideIcon; action?: React.ReactNode; className?: string };

export default function EmptyState({ title, children, icon: Icon, action, className }: Props) {
  return (
    <div className={cn("flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center", className)}>
      {Icon && (
        <div className="flex size-10 items-center justify-center rounded-lg border bg-muted text-muted-foreground">
          <Icon className="size-5" aria-hidden="true" />
        </div>
      )}
      <div className="flex max-w-sm flex-col gap-1">
        <h3 className="font-medium">{title}</h3>
        {children && <p className="text-sm text-pretty text-muted-foreground">{children}</p>}
      </div>
      {action}
    </div>
  );
}
