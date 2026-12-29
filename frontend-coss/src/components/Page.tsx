import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { NOTICES } from "@shared/lib/domain";
import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty as EmptyBox,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

export function Page({
  title,
  description,
  actions,
  providers = [],
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** Providers whose data is on the page: their attribution is shown below it. */
  providers?: Iterable<string>;
  children: ReactNode;
}) {
  return (
    <>
      <title>{`${title} · Market Data`}</title>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description && <div className="mt-1 text-sm text-muted-foreground">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
      </header>
      <div className="flex flex-col gap-4">{children}</div>
      <Attribution providers={providers} />
    </>
  );
}

/** What each provider's licence requires to be shown with its data (PRD FR-008). */
export function Attribution({ providers }: { providers: Iterable<string> }) {
  const shown = [...new Set(providers)].filter((id) => NOTICES[id]).sort();
  if (shown.length === 0) return null;
  return (
    <footer className="mt-8 border-t border-border pt-4 text-sm text-muted-foreground">
      <h2 className="sr-only">Data sources</h2>
      <ul className="flex max-w-4xl flex-col gap-1.5">
        {shown.map((id) => {
          const notice = NOTICES[id];
          if (!notice) return null;
          return (
            <li key={id} className={notice.prominent ? "font-medium text-foreground" : ""}>
              {notice.text}{" "}
              <a
                className="underline underline-offset-4"
                href={notice.url}
                rel="noreferrer"
                target="_blank"
              >
                {notice.link}
              </a>
            </li>
          );
        })}
      </ul>
    </footer>
  );
}

export function Panel({
  title,
  description,
  actions,
  className = "",
  children,
}: {
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card className={`min-w-0 ${className}`} render={<section />}>
      {title && (
        <CardHeader className="p-5 pb-4! max-sm:grid-cols-1!">
          <h2>
            <CardTitle className="text-base" render={<span />}>
              {title}
            </CardTitle>
          </h2>
          {description && <CardDescription render={<p />}>{description}</CardDescription>}
          {actions && (
            <CardAction className="max-sm:col-start-1 max-sm:row-span-1 max-sm:row-start-auto max-sm:min-w-0 max-sm:max-w-full max-sm:justify-self-start">
              {actions}
            </CardAction>
          )}
        </CardHeader>
      )}
      <CardPanel className="min-w-0 p-5">{children}</CardPanel>
    </Card>
  );
}

interface Loadable {
  isPending: boolean;
  error: Error | null;
}

/** One place for a query's three states: loading, failed, there. */
export function Loaded({
  query,
  height = 200,
  children,
}: {
  query: Loadable | Loadable[];
  height?: number;
  children: ReactNode;
}) {
  const queries = [query].flat();
  const error = queries.find((one) => one.error)?.error;
  if (error) return <Failure error={error} />;
  if (queries.some((one) => one.isPending)) {
    return (
      <div aria-busy="true">
        <span className="sr-only">Loading</span>
        <Skeleton className="w-full rounded-xl" style={{ height }} />
      </div>
    );
  }
  return children;
}

export function Notice({
  tone,
  title,
  children,
}: {
  tone: "error" | "warning";
  title: string;
  children: ReactNode;
}) {
  return (
    <Alert variant={tone}>
      <CircleAlert aria-hidden />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <p>{children}</p>
      </AlertDescription>
    </Alert>
  );
}

export function Failure({ error }: { error: Error }) {
  return (
    <Notice title="This data could not be loaded" tone="error">
      {error.message} It is asked for again automatically.
    </Notice>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <EmptyBox className="min-h-40 py-8 md:py-8">
      <EmptyHeader>
        <EmptyTitle className="text-base font-medium">{title}</EmptyTitle>
        {children && <EmptyDescription>{children}</EmptyDescription>}
      </EmptyHeader>
    </EmptyBox>
  );
}

/** One choice out of a few, such as a time range: a group of radio buttons. */
export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <SegmentedControl
      aria-label={label}
      className="max-w-full justify-start overflow-x-auto"
      render={<RadioGroup value={value} onValueChange={(id) => onChange(id as T)} />}
      size="sm"
    >
      {options.map((option) => (
        <SegmentedControlItem key={option.id} render={<Radio.Root value={option.id} />}>
          {option.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}

/** One choice out of many, or out of options with long names. */
export function Pick({ label, options, value, onChange }: Parameters<typeof Choice<string>>[0]) {
  return (
    <Select
      items={options.map((option) => ({ value: option.id, label: option.label }))}
      value={value}
      onValueChange={(id) => id !== null && onChange(id)}
    >
      <SelectTrigger aria-label={label} className="w-full max-w-sm" size="sm">
        <SelectValue />
      </SelectTrigger>
      <SelectPopup>
        {options.map((option) => (
          <SelectItem key={option.id} value={option.id}>
            {option.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

export function Stat({
  label,
  value,
  note,
  children,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold">{value}</dd>
      {note && <dd className="text-sm text-muted-foreground">{note}</dd>}
      {children}
    </div>
  );
}
