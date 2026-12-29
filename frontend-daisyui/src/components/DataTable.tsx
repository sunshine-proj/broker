import { ChevronDown, ChevronUp } from "lucide-react";
import { type MouseEvent, type ReactNode, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";

export interface Column<T> {
  id: string;
  label: string;
  render: (row: T) => ReactNode;
  /** Makes the column sortable. Absent values sort last, in both directions. */
  sort?: (row: T) => string | number | null;
  numeric?: boolean;
  className?: string;
}

export interface SortDescriptor {
  column: string;
  direction: "ascending" | "descending";
}

interface Props<T> {
  label: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  href?: (row: T) => string;
  initialSort?: SortDescriptor;
  empty?: ReactNode;
}

export function sortRows<T>(rows: T[], columns: Column<T>[], sort?: SortDescriptor): T[] {
  const value = columns.find((column) => column.id === sort?.column)?.sort;
  if (!value) return rows;
  const direction = sort?.direction === "descending" ? -1 : 1;
  return rows.toSorted((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    const order =
      typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
    return order * direction;
  });
}

/** A click on the row opens it, unless it was on something of its own. */
const ownControl = (event: MouseEvent) =>
  event.target instanceof Element && event.target.closest("a, button, input, summary") !== null;

export function DataTable<T>(props: Props<T>) {
  const { label, columns, rows, rowKey, href, initialSort, empty = "Nothing to show." } = props;
  const [sort, setSort] = useState<SortDescriptor | undefined>(initialSort);
  const sorted = useMemo(() => sortRows(rows, columns, sort), [rows, columns, sort]);
  const navigate = useNavigate();
  const align = (column: Column<T>) =>
    `whitespace-nowrap tabular-nums ${column.numeric ? "text-end" : ""} ${column.className ?? ""}`;
  const toggle = (column: string) =>
    setSort(
      sort?.column === column && sort.direction === "ascending"
        ? { column, direction: "descending" }
        : { column, direction: "ascending" },
    );

  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: scrolling it must work from the keyboard
    <div className="overflow-x-auto" tabIndex={0}>
      <table aria-label={label} className="table table-sm">
        <thead>
          <tr className="border-separator bg-base-300/60">
            {columns.map((column) => {
              const direction = sort?.column === column.id ? sort.direction : undefined;
              const Arrow = direction === "descending" ? ChevronDown : ChevronUp;
              return (
                <th
                  key={column.id}
                  aria-sort={direction}
                  className={`font-medium ${align(column)}`}
                  scope="col"
                >
                  {column.sort ? (
                    <button
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-sm outline-offset-2 hover:text-base-content ${column.numeric ? "flex-row-reverse" : ""}`}
                      type="button"
                      onClick={() => toggle(column.id)}
                    >
                      {column.label}
                      <Arrow
                        aria-hidden
                        className={`size-3.5 ${direction ? "" : "invisible"}`}
                        strokeWidth={2.5}
                      />
                    </button>
                  ) : (
                    column.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 && (
            <tr>
              <td className="p-6 text-center text-sm text-muted" colSpan={columns.length}>
                {empty}
              </td>
            </tr>
          )}
          {sorted.map((row) => {
            const to = href?.(row);
            return (
              <tr
                key={rowKey(row)}
                className={`border-separator ${to ? "cursor-pointer hover:bg-base-300/50" : ""}`}
                onClick={to ? (event) => ownControl(event) || navigate(to) : undefined}
              >
                {columns.map((column, index) =>
                  index === 0 ? (
                    <th key={column.id} className={`font-normal ${align(column)}`} scope="row">
                      {to ? (
                        <Link className="outline-offset-2" to={to}>
                          {column.render(row)}
                        </Link>
                      ) : (
                        column.render(row)
                      )}
                    </th>
                  ) : (
                    <td key={column.id} className={align(column)}>
                      {column.render(row)}
                    </td>
                  ),
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
