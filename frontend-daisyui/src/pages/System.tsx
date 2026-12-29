import { ApiError } from "@shared/api/client";
import {
  type Execution,
  type Job,
  type Provider,
  type QualityIssue,
  runJob,
  useExecutions,
  useIssues,
  useJobs,
  useProviders,
} from "@shared/api/queries";
import { providerName } from "@shared/lib/domain";
import { formatAge, formatNumber, formatTime, humanize, NONE } from "@shared/lib/format";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type Column, DataTable } from "../components/DataTable";
import { Badge, Choice, Loaded, Notice, Page, Panel } from "../components/Page";
import { Tabs } from "../components/Tabs";

type Tone = "success" | "warning" | "error" | "default";
const TONES: Record<string, Tone> = {
  healthy: "success",
  success: "success",
  closed: "default",
  degraded: "warning",
  running: "warning",
  open: "warning",
  down: "error",
  failed: "error",
};

/** A state in words; the colour repeats it. */
function State({ value }: { value: string | null }) {
  if (value === null) return <span className="text-muted">{NONE}</span>;
  return <Badge tone={TONES[value] ?? "default"}>{humanize(value)}</Badge>;
}

const When = ({ time }: { time: string | null }) => (
  <span title={formatTime(time)}>{time ? formatAge(time) : NONE}</span>
);

/** Long texts such as errors: one line, all of it on demand. */
function Long({ text }: { text: string | null }) {
  if (!text) return <span className="text-muted">{NONE}</span>;
  if (text.length <= 60) return <span>{text}</span>;
  return (
    <details className="max-w-xl whitespace-normal">
      <summary className="max-w-56 cursor-pointer truncate">{text}</summary>
      <p className="mt-1 text-muted wrap-anywhere">{text}</p>
    </details>
  );
}

const providerColumns: Column<Provider>[] = [
  {
    id: "name",
    label: "Provider",
    sort: (row) => providerName(row.name),
    render: (row) => <span className="font-medium">{providerName(row.name)}</span>,
  },
  {
    id: "health",
    label: "Health",
    sort: (row) => row.health,
    render: (row) => (row.enabled ? <State value={row.health} /> : "Disabled"),
  },
  {
    id: "success",
    label: "Last success",
    sort: (row) => row.last_success_at,
    render: (row) => <When time={row.last_success_at} />,
  },
  {
    id: "failures",
    label: "Failures in a row",
    numeric: true,
    sort: (row) => row.consecutive_failures,
    render: (row) => row.consecutive_failures,
  },
  {
    id: "limits",
    label: "Rate limits",
    render: (row) =>
      row.rate_limits.map((one) => `${formatNumber(one.limit, 0)} a ${one.period}`).join(", ") ||
      NONE,
  },
  { id: "error", label: "Last error", render: (row) => <Long text={row.last_error} /> },
  { id: "failed", label: "At", render: (row) => <When time={row.last_error_at} /> },
];

export function schedule(job: Pick<Job, "interval_minutes" | "daily_at" | "market_hours_only">) {
  const when = job.daily_at
    ? `Daily at ${job.daily_at.slice(0, 5)} UTC`
    : job.interval_minutes === 1
      ? "Every minute"
      : `Every ${job.interval_minutes} min`;
  return job.market_hours_only ? `${when}, in market hours` : when;
}

/** Runs a job now. The administrator key is asked for each time and never kept. */
function RunJob({ job }: { job: Job }) {
  const [open, setOpen] = useState(false);
  const [adminKey, setAdminKey] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const queries = useQueryClient();
  const run = useMutation({
    mutationFn: () => runJob(job.name, adminKey),
    onSuccess: () => {
      close();
      queries.invalidateQueries({ queryKey: ["/collectors/status"] });
      queries.invalidateQueries({ queryKey: ["/collectors/executions"] });
    },
  });
  const close = () => {
    setOpen(false);
    setAdminKey("");
    run.reset();
  };
  useEffect(() => {
    const element = dialog.current;
    if (open && !element?.open) {
      element?.showModal?.();
      // The dialog is opened to type the key.
      element?.querySelector("input")?.focus();
    }
    if (!open && element?.open) element.close();
  }, [open]);
  return (
    <>
      <button className="btn btn-sm" type="button" onClick={() => setOpen(true)}>
        Run now
      </button>
      {/* Escape closes the dialog itself; `onClose` brings the state along. */}
      <dialog ref={dialog} aria-labelledby={`run-${job.name}`} className="modal" onClose={close}>
        {open && (
          <div className="modal-box max-w-md border border-separator bg-base-200">
            <button
              aria-label="Close"
              className="btn btn-ghost btn-sm btn-square absolute end-3 top-3"
              type="button"
              onClick={close}
            >
              <X aria-hidden className="size-4" />
            </button>
            <h2 className="text-lg font-semibold" id={`run-${job.name}`}>
              Run {job.name} now
            </h2>
            <form
              className="mt-4 flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                run.mutate();
              }}
            >
              <p>
                It collects every instrument of the job, also outside trading hours, and counts
                against the provider's quota.
              </p>
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium">Administrator key</span>
                <input
                  required
                  autoComplete="off"
                  className="input w-full bg-base-100"
                  type="password"
                  value={adminKey}
                  onChange={(event) => setAdminKey(event.target.value)}
                />
              </label>
              {run.error && (
                <Notice title="The job was not started" tone="error">
                  {run.error instanceof ApiError && run.error.code === "invalid_api_key"
                    ? "The administrator key is wrong. It is ADMIN_API_KEY in the server's .env file."
                    : run.error.message}
                </Notice>
              )}
              <div className="modal-action mt-2">
                <button className="btn btn-ghost" type="button" onClick={close}>
                  Cancel
                </button>
                <button className="btn btn-primary" disabled={run.isPending} type="submit">
                  {run.isPending && <span className="loading loading-spinner loading-sm" />}
                  Run now
                </button>
              </div>
            </form>
          </div>
        )}
        <form className="modal-backdrop" method="dialog">
          <button type="submit">Close</button>
        </form>
      </dialog>
    </>
  );
}

const jobColumns: Column<Job>[] = [
  {
    id: "name",
    label: "Job",
    sort: (row) => row.name,
    render: (row) => <span className="font-medium">{row.name}</span>,
  },
  { id: "schedule", label: "Schedule", render: schedule },
  {
    id: "status",
    label: "Last run",
    sort: (row) => row.last_status,
    render: (row) => (row.enabled ? <State value={row.last_status} /> : "Disabled"),
  },
  {
    id: "finished",
    label: "Finished",
    sort: (row) => row.last_finished_at,
    render: (row) => <When time={row.last_finished_at} />,
  },
  { id: "next", label: "Next run", render: (row) => formatTime(row.next_run_at) },
  { id: "error", label: "Error", render: (row) => <Long text={row.last_error} /> },
  { id: "run", label: "Action", render: (row) => (row.enabled ? <RunJob job={row} /> : null) },
];

const runColumns: Column<Execution>[] = [
  { id: "job", label: "Job", render: (row) => <span className="font-medium">{row.job_name}</span> },
  { id: "status", label: "Outcome", render: (row) => <State value={row.status} /> },
  { id: "started", label: "Started", render: (row) => formatTime(row.started_at) },
  {
    id: "duration",
    label: "Duration",
    numeric: true,
    render: (row) =>
      row.finished_at
        ? `${formatNumber((Date.parse(row.finished_at) - Date.parse(row.started_at)) / 1000, 1)} s`
        : NONE,
  },
  {
    id: "records",
    label: "Values stored",
    numeric: true,
    render: (row) => formatNumber(row.records_written, 0),
  },
  { id: "trigger", label: "Started by", render: (row) => humanize(row.trigger) },
  { id: "error", label: "Error", render: (row) => <Long text={row.error} /> },
];

const issueColumns: Column<QualityIssue>[] = [
  { id: "kind", label: "Problem", sort: (row) => row.kind, render: (row) => humanize(row.kind) },
  {
    id: "symbol",
    label: "Instrument",
    sort: (row) => row.symbol,
    render: (row) => row.symbol ?? NONE,
  },
  {
    id: "status",
    label: "State",
    render: (row) =>
      row.resolution && row.status === "closed" ? (
        humanize(row.resolution)
      ) : (
        <State value={row.status} />
      ),
  },
  {
    id: "seen",
    label: "Last seen",
    sort: (row) => row.last_seen_at,
    render: (row) => <When time={row.last_seen_at} />,
  },
  { id: "message", label: "Details", render: (row) => <Long text={row.message} /> },
];

function Runs() {
  const [status, setStatus] = useState<"all" | "failed">("all");
  const runs = useExecutions({ status: status === "failed" ? "failed" : undefined });
  return (
    <Panel
      actions={
        <Choice
          label="Outcome"
          options={[
            { id: "all", label: "All" },
            { id: "failed", label: "Failed" },
          ]}
          value={status}
          onChange={setStatus}
        />
      }
      description="The newest 100"
      title="Job runs"
    >
      <Loaded height={400} query={runs}>
        <DataTable
          columns={runColumns}
          empty={status === "failed" ? "No run has failed." : "No job has run yet."}
          label="Job runs"
          rowKey={(row) => row.id}
          rows={runs.data ?? []}
        />
      </Loaded>
    </Panel>
  );
}

function Quality() {
  const [status, setStatus] = useState<"open" | "closed">("open");
  const issues = useIssues({ status });
  return (
    <Panel
      actions={
        <Choice
          label="State"
          options={[
            { id: "open", label: "Open" },
            { id: "closed", label: "Closed" },
          ]}
          value={status}
          onChange={setStatus}
        />
      }
      description="Problems the checks saw in the last 7 days. Stored values are never corrected."
      title="Data quality"
    >
      <Loaded height={400} query={issues}>
        <DataTable
          columns={issueColumns}
          empty={
            status === "open" ? "No open problems in the last 7 days." : "None in the last 7 days."
          }
          label="Data-quality issues"
          rowKey={(row) => row.id}
          rows={issues.data ?? []}
        />
      </Loaded>
    </Panel>
  );
}

const TABS = [
  { id: "providers", label: "Providers" },
  { id: "jobs", label: "Jobs" },
  { id: "runs", label: "Runs" },
  { id: "quality", label: "Data quality" },
] as const;

export default function System() {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("providers");
  const providers = useProviders();
  const jobs = useJobs();
  return (
    <Page
      description="Whether data is arriving. Server metrics and alerts are in Grafana."
      title="System"
    >
      <Tabs label="System" tabs={TABS} value={tab} onChange={setTab}>
        {tab === "providers" && (
          <Panel title="Providers">
            <Loaded height={400} query={providers}>
              <DataTable
                columns={providerColumns}
                label="Providers"
                rowKey={(row) => row.name}
                rows={providers.data ?? []}
              />
            </Loaded>
          </Panel>
        )}
        {tab === "jobs" && (
          <Panel title="Collection jobs">
            <Loaded height={400} query={jobs}>
              <DataTable
                columns={jobColumns}
                label="Collection jobs"
                rowKey={(row) => row.name}
                rows={jobs.data ?? []}
              />
            </Loaded>
          </Panel>
        )}
        {tab === "runs" && <Runs />}
        {tab === "quality" && <Quality />}
      </Tabs>
    </Page>
  );
}
