import { ComboBox, Input, ListBox } from "@heroui/react";
import { useState } from "react";
import type { Instrument } from "../api/queries";
import { assetLabel } from "../lib/domain";

/** Instruments matching the text, best first: by symbol start, name start, then anywhere. */
export function rankInstruments(instruments: Instrument[], text: string): Instrument[] {
  const wanted = text.trim().toLowerCase();
  if (!wanted) return instruments;
  const rank = ({ symbol, name }: Instrument) => {
    if (symbol.toLowerCase().startsWith(wanted)) return 0;
    if (name.toLowerCase().startsWith(wanted)) return 1;
    return `${symbol} ${name}`.toLowerCase().includes(wanted) ? 2 : 3;
  };
  return instruments
    .map((one) => ({ one, rank: rank(one) }))
    .filter((match) => match.rank < 3)
    .sort((a, b) => a.rank - b.rank)
    .map((match) => match.one);
}

interface Props {
  label: string;
  instruments: Instrument[];
  onPick: (id: string) => void;
  isDisabled?: boolean;
  /** Return to the field after a pick, to pick another. */
  keepFocus?: boolean;
  className?: string;
}

export function InstrumentPicker(props: Props) {
  const [picks, setPicks] = useState(0);
  // A new field after every pick: empty and closed.
  return (
    <Field
      key={picks}
      {...props}
      autoFocus={Boolean(props.keepFocus) && picks > 0}
      onPick={(id) => {
        setPicks(picks + 1);
        props.onPick(id);
      }}
    />
  );
}

function Field({
  label,
  instruments,
  onPick,
  isDisabled,
  autoFocus,
  className,
}: Props & { autoFocus: boolean }) {
  const [text, setText] = useState("");
  return (
    <ComboBox
      allowsEmptyCollection
      aria-label={label}
      autoFocus={autoFocus}
      className={className}
      defaultFilter={() => true}
      inputValue={text}
      isDisabled={isDisabled}
      menuTrigger="input"
      onInputChange={setText}
      onSelectionChange={(id) => id !== null && onPick(String(id))}
    >
      <ComboBox.InputGroup>
        <Input placeholder={label} />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      <ComboBox.Popover>
        <ListBox
          renderEmptyState={() => <p className="p-3 text-sm text-muted">No instrument matches.</p>}
        >
          {rankInstruments(instruments, text).map((one) => (
            <ListBox.Item key={one.id} id={one.id} textValue={one.symbol}>
              <div className="flex min-w-0 flex-1 items-baseline gap-2">
                <span className="font-medium">{one.symbol}</span>
                <span className="truncate text-xs text-muted">{one.name}</span>
                <span className="ms-auto shrink-0 text-xs text-muted">
                  {assetLabel(one.asset_type)}
                </span>
              </div>
            </ListBox.Item>
          ))}
        </ListBox>
      </ComboBox.Popover>
    </ComboBox>
  );
}
