import { SearchField, Tabs } from "@heroui/react";
import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { type Performance, usePerformance } from "../api/queries";
import { MarketTable } from "../components/MarketTable";
import { Loaded, Page, Panel } from "../components/Page";
import { ASSET_TYPES } from "../lib/domain";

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
        <SearchField aria-label="Filter by symbol or name" value={text} onChange={setText}>
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder="Filter by symbol or name" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
      }
      description="Returns compare the latest daily close with earlier ones. Yields and rates move in percentage points (pp)."
      providers={rows.map((row) => row.provider)}
      title="Markets"
    >
      <Loaded height={480} query={performance}>
        <Tabs selectedKey={type} onSelectionChange={(id) => navigate(`/markets/${id}`)}>
          <Tabs.ListContainer>
            <Tabs.List aria-label="Asset type">
              {tracked.map((asset) => (
                <Tabs.Tab key={asset.id} id={asset.id}>
                  {asset.label}
                  <Tabs.Indicator />
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs.ListContainer>
          {tracked.map((asset) => (
            <Tabs.Panel key={asset.id} className="pt-4" id={asset.id}>
              <Panel>
                <MarketTable label={asset.label} rows={rows} />
              </Panel>
            </Tabs.Panel>
          ))}
        </Tabs>
      </Loaded>
    </Page>
  );
}
