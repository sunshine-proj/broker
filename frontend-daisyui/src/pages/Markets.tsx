import { type Performance, usePerformance } from "@shared/api/queries";
import { ASSET_TYPES } from "@shared/lib/domain";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { MarketTable } from "../components/MarketTable";
import { Loaded, Page, Panel } from "../components/Page";
import { Tabs } from "../components/Tabs";

export function matches(row: Performance, text: string): boolean {
  const wanted = text.trim().toLowerCase();
  return `${row.symbol} ${row.name}`.toLowerCase().includes(wanted);
}

export default function Markets() {
  const { type = "stock" } = useParams();
  const navigate = useNavigate();
  const performance = usePerformance();
  const [text, setText] = useState("");
  const tracked = useMemo(
    () =>
      ASSET_TYPES.filter((asset) => performance.data?.some((row) => row.asset_type === asset.id)),
    [performance.data],
  );
  const rows = useMemo(
    () => (performance.data ?? []).filter((row) => row.asset_type === type && matches(row, text)),
    [performance.data, type, text],
  );

  return (
    <Page
      actions={
        <label className="input input-sm w-64 bg-base-200">
          <Search aria-hidden className="size-4 text-muted" />
          <input
            aria-label="Filter by symbol or name"
            placeholder="Filter by symbol or name"
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
      }
      description="Returns compare the latest daily close with earlier ones. Yields and rates move in percentage points (pp)."
      providers={rows.map((row) => row.provider)}
      title="Markets"
    >
      <Loaded height={480} query={performance}>
        <Tabs
          label="Asset type"
          tabs={tracked}
          value={type}
          onChange={(id) => navigate(`/markets/${id}`)}
        >
          <Panel>
            <MarketTable
              label={tracked.find((asset) => asset.id === type)?.label ?? type}
              rows={rows}
            />
          </Panel>
        </Tabs>
      </Loaded>
    </Page>
  );
}
