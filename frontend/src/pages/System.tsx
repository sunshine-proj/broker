import { Alert, Button, Chip, Input, Label, Modal, Tabs, TextField } from "@heroui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError } from "../api/client";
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
} from "../api/queries";
import { type Column, DataTable } from "../components/DataTable";
import { Choice, Loaded, Page, Panel } from "../components/Page";
import { providerName } from "../lib/domain";
import { formatAge, formatNumber, formatTime, humanize, NONE } from "../lib/format";

type Tone = "success" | "warning" | "danger" | "default";
const TONES: Record<string, Tone> = {
  healthy: "success",
  success: "success",
  closed: "default",
  degraded: "warning",
  running: "warning",
  open: "warning",
  down: "danger",
  failed: "danger",
};

/** A state in words; the colour repeats it. */
function State({ value }: { value: string | null }) {
  if (value === null) return <span className="text-muted">{NONE}</span>;
  return (
    <Chip color={TONES[value] ?? "default"} size="sm">
      {humanize(value)}
    </Chip>
  );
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
  return (
    <>
      <Button size="sm" variant="tertiary" onPress={() => setOpen(true)}>
        Run now
      </Button>
      <Modal.Backdrop isOpen={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <Modal.Container size="sm">
          <Modal.Dialog>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>Run {job.name} now</Modal.Heading>
            </Modal.Header>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                run.mutate();
              }}
            >
              <Modal.Body className="flex flex-col gap-4">
                <p>
                  It collects every instrument of the job, also outside trading hours, and counts
                  against the provider's quota.
                </p>
                <TextField
                  autoFocus
                  isRequired
                  type="password"
                  value={adminKey}
                  variant="secondary"
                  onChange={setAdminKey}
                >
                  <Label>Administrator key</Label>
                  <Input autoComplete="off" />
                </TextField>
                {run.error && (
                  <Alert status="danger">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>The job was not started</Alert.Title>
                      <Alert.Description>
                        {run.error instanceof ApiError && run.error.code === "invalid_api_key"
                          ? "The administrator key is wrong. It is ADMIN_API_KEY in the server's .env file."
                          : run.error.message}
                      </Alert.Description>
                    </Alert.Content>
                  </Alert>
                )}
              </Modal.Body>
              <Modal.Footer>
                <Button variant="tertiary" onPress={close}>
                  Cancel
                </Button>
                <Button isPending={run.isPending} type="submit">
                  Run now
                </Button>
              </Modal.Footer>
            </form>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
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

export default function System() {
  const providers = useProviders();
  const jobs = useJobs();
  return (
    <Page
      description="Whether data is arriving. Server metrics and alerts are in Grafana."
      title="System"
    >
      <Tabs>
        <Tabs.ListContainer>
          <Tabs.List aria-label="System">
            {["Providers", "Jobs", "Runs", "Data quality"].map((label) => (
              <Tabs.Tab key={label} id={label}>
                {label}
                <Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel className="pt-4" id="Providers">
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
        </Tabs.Panel>
        <Tabs.Panel className="pt-4" id="Jobs">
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
        </Tabs.Panel>
        <Tabs.Panel className="pt-4" id="Runs">
          <Runs />
        </Tabs.Panel>
        <Tabs.Panel className="pt-4" id="Data quality">
          <Quality />
        </Tabs.Panel>
      </Tabs>
    </Page>
  );
}
