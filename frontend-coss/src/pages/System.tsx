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
import { seriesColor } from "@shared/lib/colors";
import { providerName } from "@shared/lib/domain";
import { formatAge, formatNumber, formatTime, humanize, NONE } from "@shared/lib/format";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { type Bar, BarList } from "../components/charts/BarList";
import { type Series, TimeChart } from "../components/charts/TimeChart";
import { type Column, DataTable } from "../components/DataTable";
import { Choice, Empty, Loaded, Notice, Page, Panel } from "../components/Page";
import { Tabs } from "../components/Tabs";

type Tone = "success" | "warning" | "error" | "secondary";
const TONES: Record<string, Tone> = {
  healthy: "success",
  success: "success",
  closed: "secondary",
  degraded: "warning",
  running: "warning",
  open: "warning",
  down: "error",
  failed: "error",
};

/** A state in words; the colour repeats it. */
function State({ value }: { value: string | null }) {
  if (value === null) return <span className="text-muted-foreground">{NONE}</span>;
  return <Badge variant={TONES[value] ?? "secondary"}>{humanize(value)}</Badge>;
}

const When = ({ time }: { time: string | null }) => (
  <span title={formatTime(time)}>{time ? formatAge(time) : NONE}</span>
);

/** Long texts such as errors: one line, all of it on demand. */
function Long({ text }: { text: string | null }) {
  if (!text) return <span className="text-muted-foreground">{NONE}</span>;
  if (text.length <= 60) return <span>{text}</span>;
  return (
    <details className="max-w-xl whitespace-normal">
      <summary className="max-w-56 cursor-pointer truncate">{text}</summary>
      <p className="mt-1 text-muted-foreground wrap-anywhere">{text}</p>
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
  const queries = useQueryClient();
  const run = useMutation({
    mutationFn: () => runJob(job.name, adminKey),
    onSuccess: () => {
      change(false);
      queries.invalidateQueries({ queryKey: ["/collectors/status"] });
      queries.invalidateQueries({ queryKey: ["/collectors/executions"] });
    },
  });
  const change = (next: boolean) => {
    setOpen(next);
    if (next) return;
    setAdminKey("");
    run.reset();
  };
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger render={<Button size="sm" variant="outline" />}>Run now</DialogTrigger>
      <DialogPopup className="max-w-md">
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            run.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle className="text-lg">Run {job.name} now</DialogTitle>
            <DialogDescription>
              It collects every instrument of the job, also outside trading hours, and counts
              against the provider's quota.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel className="flex flex-col gap-4">
            <Field>
              <FieldLabel>Administrator key</FieldLabel>
              <Input
                required
                autoComplete="off"
                type="password"
                value={adminKey}
                onChange={(event) => setAdminKey(event.target.value)}
              />
            </Field>
            {run.error && (
              <Notice title="The job was not started" tone="error">
                {run.error instanceof ApiError && run.error.code === "invalid_api_key"
                  ? "The administrator key is wrong. It is ADMIN_API_KEY in the server's .env file."
                  : run.error.message}
              </Notice>
            )}
          </DialogPanel>
          <DialogFooter>
            <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
            <Button loading={run.isPending} type="submit">
              Run now
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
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

/** How many of the rows there are of each kind, the most first. */
export function countBars<T>(rows: T[], kind: (row: T) => string): Bar[] {
  return [...Map.groupBy(rows, kind)]
    .map(([id, found]) => ({
      id,
      label: id,
      value: found.length,
      text: formatNumber(found.length, 0),
    }))
    .sort((a, b) => b.value - a.value);
}

const lastRun = (job: Job) =>
  !job.enabled ? "Disabled" : job.last_status ? humanize(job.last_status) : "Never run";

/** Whether data is arriving, before the details. */
function Summary({ jobs }: { jobs: Job[] }) {
  const issues = useIssues({ status: "open" });
  const runs = useExecutions();
  const series = useMemo<Series[]>(
    () => [
      {
        id: "records",
        name: "Values stored by one run",
        color: seriesColor(0),
        kind: "bars",
        points: (runs.data ?? []).map((one) => ({
          time: one.started_at,
          value: one.records_written,
        })),
      },
    ],
    [runs.data],
  );
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <Panel description="Number of jobs, by outcome" title="Last run of each job">
        <BarList bars={countBars(jobs, lastRun)} label="Jobs by the outcome of their last run" />
      </Panel>
      <Panel description="Seen in the last 7 days, by kind" title="Open problems">
        <Loaded query={issues}>
          {issues.data?.length ? (
            <BarList
              bars={countBars(issues.data, (one) => humanize(one.kind))}
              label="Open data-quality problems by kind"
            />
          ) : (
            <Empty title="None" />
          )}
        </Loaded>
      </Panel>
      <Panel className="md:col-span-2" description="The newest 100 job runs" title="Values stored">
        <Loaded query={runs}>
          {runs.data?.length ? (
            <TimeChart
              intraday
              format={(value) => formatNumber(value, 0)}
              height={180}
              label="Values stored by each job run"
              series={series}
            />
          ) : (
            <Empty title="No job has run yet" />
          )}
        </Loaded>
      </Panel>
    </div>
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
      <Loaded height={260} query={jobs}>
        <Summary jobs={jobs.data ?? []} />
      </Loaded>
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
