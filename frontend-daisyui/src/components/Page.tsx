import { NOTICES } from "@shared/lib/domain";
import { CircleAlert } from "lucide-react";
import { type ReactNode, useId } from "react";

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
            <li key={id} className={notice.prominent ? "font-medium text-base-content" : ""}>
              {notice.text}{" "}
              <a className="link" href={notice.url} rel="noreferrer" target="_blank">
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
    <section className={`card min-w-0 border border-separator bg-base-200 ${className}`}>
      <div className="card-body min-w-0 gap-4 p-4 sm:p-5">
        {title && (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="card-title text-base font-semibold">{title}</h2>
              {description && <p className="text-sm text-muted">{description}</p>}
            </div>
            {actions}
          </div>
        )}
        <div className="min-w-0">{children}</div>
      </div>
    </section>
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
        <div className="skeleton w-full rounded-box bg-base-300" style={{ height }} />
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
    <div
      className={`alert alert-soft items-start ${tone === "error" ? "alert-error" : "alert-warning"}`}
      role="alert"
    >
      <CircleAlert aria-hidden className="mt-0.5 size-5" />
      <div>
        <p className="font-medium">{title}</p>
        <p className="text-sm">{children}</p>
      </div>
    </div>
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
    <div className="flex min-h-40 flex-col items-center justify-center gap-1 px-4 py-8 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="max-w-md text-sm text-muted">{children}</div>}
    </div>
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
  const name = useId();
  return (
    <div aria-label={label} className="tabs tabs-box tabs-sm w-fit bg-base-100" role="radiogroup">
      {options.map((option) => (
        <input
          key={option.id}
          aria-label={option.label}
          checked={option.id === value}
          className="tab checked:bg-base-300! checked:text-base-content"
          name={name}
          type="radio"
          value={option.id}
          onChange={() => onChange(option.id)}
        />
      ))}
    </div>
  );
}

/** One choice out of many, or out of options with long names. */
export function Pick({ label, options, value, onChange }: Parameters<typeof Choice<string>>[0]) {
  return (
    <select
      aria-label={label}
      className="select select-sm w-full max-w-sm bg-base-100"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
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

/** A state or a kind, in words. The colour only repeats them. */
export function Badge({
  tone = "default",
  children,
}: {
  tone?: "success" | "warning" | "error" | "default";
  children: ReactNode;
}) {
  const color = {
    success: "badge-success",
    warning: "badge-warning",
    error: "badge-error",
    default: "",
  }[tone];
  return <span className={`badge badge-sm badge-soft whitespace-nowrap ${color}`}>{children}</span>;
}
