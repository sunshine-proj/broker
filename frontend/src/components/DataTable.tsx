import { type SortDescriptor, Table } from "@heroui/react";
import { type ReactNode, useMemo, useState } from "react";

export interface Column<T> {
  id: string;
  label: string;
  render: (row: T) => ReactNode;
  /** Makes the column sortable. Absent values sort last, in both directions. */
  sort?: (row: T) => string | number | null;
  numeric?: boolean;
  className?: string;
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

export function DataTable<T>(props: Props<T>) {
  const { label, columns, rows, rowKey, href, initialSort, empty = "Nothing to show." } = props;
  const [sort, setSort] = useState<SortDescriptor | undefined>(initialSort);
  const sorted = useMemo(() => sortRows(rows, columns, sort), [rows, columns, sort]);
  const align = (column: Column<T>) =>
    `${column.numeric ? "numeric text-end" : ""} ${column.className ?? ""}`;

  return (
    <Table variant="secondary">
      <Table.ScrollContainer>
        <Table.Content aria-label={label} sortDescriptor={sort} onSortChange={setSort}>
          <Table.Header>
            {columns.map((column, index) => (
              <Table.Column
                key={column.id}
                allowsSorting={Boolean(column.sort)}
                className={align(column)}
                id={column.id}
                isRowHeader={index === 0}
              >
                {({ sortDirection }) =>
                  column.sort ? (
                    <Table.SortableColumnHeader sortDirection={sortDirection}>
                      {column.label}
                    </Table.SortableColumnHeader>
                  ) : (
                    column.label
                  )
                }
              </Table.Column>
            ))}
          </Table.Header>
          <Table.Body
            renderEmptyState={() => <p className="p-6 text-center text-sm text-muted">{empty}</p>}
          >
            {sorted.map((row) => (
              <Table.Row key={rowKey(row)} href={href?.(row)} id={rowKey(row)}>
                {columns.map((column) => (
                  <Table.Cell key={column.id} className={align(column)}>
                    {column.render(row)}
                  </Table.Cell>
                ))}
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Content>
      </Table.ScrollContainer>
    </Table>
  );
}
