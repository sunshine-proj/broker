import type { Instrument } from "@shared/api/queries";
import { assetLabel } from "@shared/lib/domain";
import { Search } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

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

/**
 * A combo box: daisyUI has none, so this follows the ARIA pattern by hand.
 * Typing or the down arrow opens the list; the arrows move, Enter picks,
 * Escape closes.
 */
export function InstrumentPicker({
  label,
  instruments,
  onPick,
  isDisabled,
  keepFocus,
  className = "",
}: Props) {
  const id = useId();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const matches = open ? rankInstruments(instruments, text) : [];
  const option = (index: number) => `${id}-option-${index}`;

  useEffect(() => {
    if (open) document.getElementById(option(active))?.scrollIntoView?.({ block: "nearest" });
  });

  const pick = (one: Instrument | undefined, field: HTMLInputElement | null) => {
    if (!one) return;
    setText("");
    setOpen(false);
    setActive(0);
    if (!keepFocus) field?.blur();
    onPick(one.id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const last = matches.length - 1;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!open) setOpen(true);
        else setActive(active >= last ? 0 : active + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        if (open) setActive(active <= 0 ? last : active - 1);
        break;
      case "Enter":
        if (open) {
          event.preventDefault();
          pick(matches[active], event.currentTarget);
        }
        break;
      case "Escape":
        if (open) setOpen(false);
        else setText("");
        break;
    }
  };

  return (
    <div className={`relative ${className}`}>
      <label className={`input input-sm w-full bg-base-200 ${isDisabled ? "input-disabled" : ""}`}>
        <Search aria-hidden className="size-4 text-muted" />
        <input
          ref={field}
          aria-activedescendant={open && matches.length > 0 ? option(active) : undefined}
          aria-autocomplete="list"
          aria-controls={`${id}-list`}
          aria-expanded={open}
          aria-label={label}
          autoComplete="off"
          disabled={isDisabled}
          placeholder={label}
          role="combobox"
          type="text"
          value={text}
          onBlur={() => setOpen(false)}
          onChange={(event) => {
            setText(event.target.value);
            setActive(0);
            setOpen(event.target.value !== "");
          }}
          onKeyDown={onKeyDown}
        />
      </label>
      {open && (
        <div
          aria-label={label}
          className="absolute z-40 mt-1 max-h-80 w-full min-w-72 overflow-y-auto rounded-box border border-separator bg-base-200 p-1 shadow-lg"
          id={`${id}-list`}
          role="listbox"
        >
          {matches.length === 0 && <p className="p-2 text-sm text-muted">No instrument matches.</p>}
          {matches.map((one, index) => (
            // The keyboard stays in the field, which moves through the options (aria-activedescendant).
            // biome-ignore lint/a11y/useKeyWithClickEvents: the field handles the keys
            <div
              key={one.id}
              aria-selected={index === active}
              className={`flex min-w-0 cursor-pointer items-baseline gap-2 rounded-field px-2 py-1.5 text-sm ${index === active ? "bg-base-300" : ""}`}
              id={option(index)}
              role="option"
              tabIndex={-1}
              // Keeps the focus in the field, so the list stays open until the pick.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(one, field.current)}
              onMouseMove={() => index !== active && setActive(index)}
            >
              <span className="font-medium">{one.symbol}</span>
              <span className="truncate text-xs text-muted">{one.name}</span>
              <span className="ms-auto shrink-0 text-xs text-muted">
                {assetLabel(one.asset_type)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
