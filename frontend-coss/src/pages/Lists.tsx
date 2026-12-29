import {
  type Group,
  useGroups,
  usePerformance,
  useWatchlists,
  type Watchlist,
} from "@shared/api/queries";
import { useSearchParams } from "react-router";
import { HORIZONS, usePeriod } from "@/lib/period";
import { Change } from "../components/Change";
import { MarketTable } from "../components/MarketTable";
import { Choice, Empty, Loaded, Page, Panel, Stat } from "../components/Page";
import { ReturnBars } from "../components/ReturnBars";

function GroupReturns({ group }: { group: Group }) {
  return (
    <Panel
      description="Average of the members' returns, equally weighted. Yields and rates are left out."
      title="Group performance"
    >
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {HORIZONS.map(({ id, label }) => {
          const one = group.performance.find((row) => row.horizon === id);
          return (
            <Stat
              key={id}
              label={label}
              note={one && `${one.members_with_value} of ${one.members} members`}
              value={<Change value={one?.value} />}
            />
          );
        })}
      </dl>
    </Panel>
  );
}

export default function Lists() {
  const watchlists = useWatchlists();
  const groups = useGroups();
  const [search, setSearch] = useSearchParams();
  const all: (Watchlist | Group)[] = [...(watchlists.data ?? []), ...(groups.data ?? [])];
  const chosen = all.find((one) => one.name === search.get("list")) ?? all[0];
  const performance = usePerformance({ list: chosen?.name }, chosen !== undefined);
  const group = groups.data?.find((one) => one.name === chosen?.name);
  // Members in the order the list gives them.
  const { period, setPeriod } = usePeriod();
  const position = new Map(chosen?.members.map((one) => [one.instrument_id, one.position]));
  const rows = (performance.data ?? []).toSorted(
    (a, b) => (position.get(a.instrument_id) ?? 0) - (position.get(b.instrument_id) ?? 0),
  );
  const choose = (list: string) => setSearch({ list, period: period.id }, { replace: true });
  const options = (lists: Watchlist[] | undefined) =>
    (lists ?? []).map((one) => ({ id: one.name, label: one.title }));

  return (
    <Page
      actions={<Choice label="Period" options={HORIZONS} value={period.id} onChange={setPeriod} />}
      description="Watchlists and groups are defined in the seed file."
      providers={rows.map((row) => row.provider)}
      title="Lists"
    >
      <Loaded height={520} query={[watchlists, groups]}>
        {chosen ? (
          <>
            <div className="flex flex-col gap-3">
              {[
                { label: "Watchlists", lists: watchlists.data },
                { label: "Groups", lists: groups.data },
              ].map(
                ({ label, lists }) =>
                  Boolean(lists?.length) && (
                    <div key={label} className="flex items-center gap-3">
                      <span className="w-20 shrink-0 text-sm text-muted-foreground">{label}</span>
                      <div className="overflow-x-auto">
                        <Choice
                          label={label}
                          options={options(lists)}
                          value={chosen.name}
                          onChange={choose}
                        />
                      </div>
                    </div>
                  ),
              )}
            </div>
            {group && <GroupReturns group={group} />}
            <ReturnBars period={period} rows={rows} title="Members" />
            <Panel description={chosen.description} title={chosen.title}>
              <Loaded height={320} query={performance}>
                <MarketTable label={chosen.title} rows={rows} />
              </Loaded>
            </Panel>
          </>
        ) : (
          <Empty title="No list is defined">
            Add a watchlist or group to the seed file; it appears after the next start.
          </Empty>
        )}
      </Loaded>
    </Page>
  );
}
