import {
  Alert,
  Card,
  ListBox,
  Select,
  Skeleton,
  ToggleButton,
  ToggleButtonGroup,
} from "@heroui/react";
import type { ReactNode } from "react";
import { NOTICES } from "../lib/domain";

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
          {description && <div className="mt-1 text-sm text-muted">{description}</div>}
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
    <footer className="mt-8 border-t border-separator pt-4 text-sm text-muted">
      <h2 className="sr-only">Data sources</h2>
      <ul className="flex max-w-4xl flex-col gap-1.5">
        {shown.map((id) => {
          const notice = NOTICES[id];
          if (!notice) return null;
          return (
            <li key={id} className={notice.prominent ? "font-medium text-foreground" : ""}>
              {notice.text}{" "}
              <a
                className="underline underline-offset-2"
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
    <Card className={`min-w-0 ${className}`}>
      {title && (
        <Card.Header className="flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <Card.Title className="text-base">{title}</Card.Title>
            {description && <Card.Description>{description}</Card.Description>}
          </div>
          {actions}
        </Card.Header>
      )}
      <Card.Content className="min-w-0">{children}</Card.Content>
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
        <Skeleton className="w-full rounded-lg" style={{ height }} />
      </div>
    );
  }
  return children;
}

export function Failure({ error }: { error: Error }) {
  return (
    <Alert status="danger">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>This data could not be loaded</Alert.Title>
        <Alert.Description>{error.message} It is asked for again automatically.</Alert.Description>
      </Alert.Content>
    </Alert>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-40 flex-col items-center justify-center gap-1 px-4 py-8 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="max-w-md text-sm text-muted">{children}</div>}
    </div>
  );
}

/** One choice out of a few, such as a time range. */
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
    <ToggleButtonGroup
      disallowEmptySelection
      aria-label={label}
      selectedKeys={[value]}
      selectionMode="single"
      size="sm"
      onSelectionChange={(keys) => {
        const [key] = keys;
        if (key !== undefined) onChange(key as T);
      }}
    >
      {options.map((option) => (
        <ToggleButton key={option.id} id={option.id}>
          {option.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

/** One choice out of many, or out of options with long names. */
export function Pick({ label, options, value, onChange }: Parameters<typeof Choice<string>>[0]) {
  return (
    <Select
      aria-label={label}
      className="w-full max-w-sm"
      selectedKey={value}
      variant="secondary"
      onSelectionChange={(key) => key !== null && onChange(String(key))}
    >
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {options.map((option) => (
            <ListBox.Item key={option.id} id={option.id} textValue={option.label}>
              {option.label}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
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
      <dt className="truncate text-sm text-muted">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold">{value}</dd>
      {note && <dd className="text-sm text-muted">{note}</dd>}
      {children}
    </div>
  );
}
