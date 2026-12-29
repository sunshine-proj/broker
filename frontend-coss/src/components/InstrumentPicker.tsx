import type { Instrument } from "@shared/api/queries";
import { assetLabel } from "@shared/lib/domain";
import { Search } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
} from "@/components/ui/combobox";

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

/** Finds an instrument by symbol or name. It picks and empties itself; it holds no choice. */
export function InstrumentPicker({
  label,
  instruments,
  onPick,
  isDisabled,
  keepFocus,
  className = "",
}: Props) {
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const matches = useMemo(() => rankInstruments(instruments, text), [instruments, text]);
  return (
    <div className={className}>
      <Combobox<Instrument>
        autoHighlight
        disabled={isDisabled}
        filteredItems={matches}
        inputValue={text}
        items={instruments}
        itemToStringLabel={(one) => one.symbol}
        value={null}
        onInputValueChange={(value, { reason }) => {
          // The other reasons write the picked item's name into the field.
          if (reason === "input-change" || reason === "input-clear") setText(value);
        }}
        onValueChange={(one) => {
          if (!one) return;
          setText("");
          if (!keepFocus) field.current?.blur();
          onPick(one.id);
        }}
      >
        <ComboboxInput
          ref={field}
          aria-label={label}
          className="w-full"
          placeholder={label}
          showTrigger={false}
          size="sm"
          startAddon={<Search />}
        />
        <ComboboxPopup aria-label={label} className="min-w-80">
          <ComboboxEmpty>No instrument matches.</ComboboxEmpty>
          <ComboboxList>
            {(one: Instrument) => (
              <ComboboxItem key={one.id} value={one}>
                <span className="flex items-baseline gap-2">
                  <span className="shrink-0 font-medium">{one.symbol}</span>
                  <span className="truncate text-xs text-muted-foreground">{one.name}</span>
                  <span className="ms-auto shrink-0 text-xs text-muted-foreground">
                    {assetLabel(one.asset_type)}
                  </span>
                </span>
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxPopup>
      </Combobox>
    </div>
  );
}
