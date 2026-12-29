import type { ReactNode } from "react";
import { TabsList, TabsPanel, Tabs as TabsRoot, TabsTab } from "@/components/ui/tabs";

/** Views of one page, of which the chosen one is shown. */
export function Tabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  children,
}: {
  label: string;
  tabs: readonly { id: T; label: string }[];
  /** May name no tab, as a page address can. */
  value: string;
  onChange: (value: T) => void;
  /** The chosen tab's panel. */
  children: ReactNode;
}) {
  return (
    <TabsRoot className="gap-4" value={value} onValueChange={(id) => onChange(id as T)}>
      <div className="overflow-x-auto border-b">
        <TabsList activateOnFocus aria-label={label} variant="underline">
          {tabs.map((tab) => (
            <TabsTab key={tab.id} value={tab.id}>
              {tab.label}
            </TabsTab>
          ))}
        </TabsList>
      </div>
      <TabsPanel className="flex min-w-0 flex-col gap-4" value={value}>
        {children}
      </TabsPanel>
    </TabsRoot>
  );
}
