import { cn } from "cn";

// The top of every page: a title, one plain sentence and, on the right, the page's actions.
// On phones the actions wrap under the text.
type Props = { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; className?: string };

export default function PageHeader({ title, description, actions, className }: Props) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-3", className)}>
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
        {description && <p className="max-w-prose text-pretty text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
