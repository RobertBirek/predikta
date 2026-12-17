import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import SortableTableHead, { useTableSort } from "@/components/admin/SortableTableHead";
import TablePagination from "@/components/admin/TablePagination";
import { EmptyState } from "@/features/shared/ui/states/EmptyState";

type DataTableColumn<T> = {
  id: string;
  header: string;
  sortable?: boolean;
  className?: string;
  accessor?: (row: T) => string | number | null;
  cell: (row: T) => ReactNode;
};

type BulkAction<T> = {
  id: string;
  label: string;
  onClick: (rows: T[]) => void;
};

type DataTableProps<T extends { id: string }> = {
  rows: T[];
  columns: DataTableColumn<T>[];
  searchPlaceholder?: string;
  searchableText?: (row: T) => string;
  filters?: ReactNode;
  bulkActions?: BulkAction<T>[];
  pageSizeOptions?: number[];
  /** Stan ładowania — renderuje skeleton wierszy zamiast danych. */
  loading?: boolean;
  /** Tytuł pustego stanu (gdy brak wierszy). Domyślnie "Brak danych". */
  emptyTitle?: string;
  /** Opis pustego stanu. */
  emptyDescription?: string;
  /** Spójna kolumna akcji wiersza (wyrównana do prawej). */
  rowActions?: (row: T) => ReactNode;
  /** Zmiana wartości czyści zaznaczenie (np. po wykonaniu akcji zbiorczej). */
  selectionResetToken?: unknown;
};

export function DataTable<T extends { id: string }>({
  rows,
  columns,
  searchPlaceholder = "Szukaj...",
  searchableText,
  filters,
  bulkActions,
  pageSizeOptions,
  loading = false,
  emptyTitle = "Brak danych",
  emptyDescription = "Brak wyników dla wybranych filtrów.",
  rowActions,
  selectionResetToken,
}: DataTableProps<T>) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const { sortField, sortDir, handleSort } = useTableSort(null, null);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [selectionResetToken]);

  const filteredRows = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    const bySearch = normalizedSearch
      ? rows.filter((row) => (searchableText?.(row) ?? "").toLowerCase().includes(normalizedSearch))
      : rows;

    if (!sortField || !sortDir) return bySearch;

    const column = columns.find((col) => col.id === sortField);
    if (!column?.accessor) return bySearch;

    return [...bySearch].sort((a, b) => {
      const first = column.accessor?.(a);
      const second = column.accessor?.(b);
      if (first === second) return 0;
      if (first == null) return sortDir === "asc" ? -1 : 1;
      if (second == null) return sortDir === "asc" ? 1 : -1;
      return first < second ? (sortDir === "asc" ? -1 : 1) : sortDir === "asc" ? 1 : -1;
    });
  }, [columns, rows, search, searchableText, sortDir, sortField]);

  const paginatedRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, page, pageSize]);

  const selectedRows = filteredRows.filter((row) => selectedIds.has(row.id));
  const selectable = !!bulkActions && bulkActions.length > 0;

  return (
    <div className="min-w-0 max-w-full space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-1 items-center gap-2">
          <Input
            aria-label={searchPlaceholder}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={searchPlaceholder}
            className="max-w-sm"
          />
          {filters}
        </div>
        {bulkActions && bulkActions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {bulkActions.map((action) => (
              <Button
                key={action.id}
                variant="outline"
                size="sm"
                onClick={() => action.onClick(selectedRows)}
                disabled={selectedRows.length === 0}
              >
                {action.label} ({selectedRows.length})
              </Button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="max-w-full overflow-x-auto rounded-md border">
          <Table className="min-w-max">
            <TableHeader>
              <TableRow>
                {selectable && <TableHead className="w-10" />}
                {columns.map((column) => (
                  <TableHead key={column.id} className={column.className}>
                    {column.header}
                  </TableHead>
                ))}
                {rowActions && <TableHead className="w-px" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {Array.from({ length: 5 }).map((_, rowIndex) => (
                <TableRow key={rowIndex}>
                  {selectable && (
                    <TableCell>
                      <Skeleton className="h-4 w-4" />
                    </TableCell>
                  )}
                  {columns.map((column) => (
                    <TableCell key={column.id} className={column.className}>
                      <Skeleton className="h-4 w-full max-w-[12rem]" />
                    </TableCell>
                  ))}
                  {rowActions && (
                    <TableCell>
                      <Skeleton className="ml-auto h-8 w-8" />
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : filteredRows.length === 0 ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <div className="max-w-full overflow-x-auto rounded-md border">
          <Table className="min-w-max">
            <TableHeader>
              <TableRow>
                {selectable && (
                  <TableHead className="w-10">
                    <Checkbox
                      aria-label="Zaznacz wszystkie wiersze na stronie"
                      checked={paginatedRows.length > 0 && paginatedRows.every((row) => selectedIds.has(row.id))}
                      onCheckedChange={(checked) => {
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          paginatedRows.forEach((row) => {
                            if (checked) next.add(row.id);
                            else next.delete(row.id);
                          });
                          return next;
                        });
                      }}
                    />
                  </TableHead>
                )}
                {columns.map((column) =>
                  column.sortable ? (
                    <SortableTableHead
                      key={column.id}
                      label={column.header}
                      field={column.id}
                      currentField={sortField}
                      currentDir={sortDir}
                      onSort={handleSort}
                      className={column.className}
                    />
                  ) : (
                    <TableHead key={column.id} className={column.className}>
                      {column.header}
                    </TableHead>
                  ),
                )}
                {rowActions && <TableHead className="w-px text-right">Akcje</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedRows.map((row, index) => (
                <TableRow key={row.id}>
                  {selectable && (
                    <TableCell>
                      <Checkbox
                        aria-label={`Zaznacz wiersz ${(page - 1) * pageSize + index + 1}`}
                        checked={selectedIds.has(row.id)}
                        onCheckedChange={(checked) => {
                          setSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (checked) next.add(row.id);
                            else next.delete(row.id);
                            return next;
                          });
                        }}
                      />
                    </TableCell>
                  )}
                  {columns.map((column) => (
                    <TableCell key={`${row.id}-${column.id}`} className={column.className}>
                      {column.cell(row)}
                    </TableCell>
                  ))}
                  {rowActions && <TableCell className="text-right">{rowActions(row)}</TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <TablePagination
        page={page}
        pageSize={pageSize}
        totalItems={filteredRows.length}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        pageSizeOptions={pageSizeOptions}
      />
    </div>
  );
}
