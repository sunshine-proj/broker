import { type KeyboardEvent, type ReactNode, useId, useRef } from "react";

/**
 * Tabs with the keyboard behaviour of the ARIA pattern: the arrow keys, Home
 * and End move between tabs and select them. Only the chosen panel is shown.
 */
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
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const move = (event: KeyboardEvent) => {
    const index = tabs.findIndex((tab) => tab.id === value);
    const next = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const target = (next + tabs.length) % tabs.length;
    const tab = tabs[target];
    if (!tab) return;
    onChange(tab.id);
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[target]?.focus();
  };
  return (
    <div>
      <div className="overflow-x-auto">
        <div
          ref={list}
          aria-label={label}
          className="tabs tabs-border flex-nowrap"
          role="tablist"
          onKeyDown={move}
        >
          {tabs.map((tab, index) => (
            <button
              key={tab.id}
              aria-controls={`${id}-panel`}
              aria-selected={tab.id === value}
              className="tab whitespace-nowrap"
              id={`${id}-tab-${index}`}
              role="tab"
              tabIndex={tab.id === value ? 0 : -1}
              type="button"
              onClick={() => onChange(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>
      <div
        aria-labelledby={`${id}-tab-${tabs.findIndex((tab) => tab.id === value)}`}
        className="pt-4"
        id={`${id}-panel`}
        role="tabpanel"
      >
        {children}
      </div>
    </div>
  );
}
