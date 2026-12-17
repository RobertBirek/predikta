import { useState } from "react";
import { TableHead } from "@/components/ui/table";
import { ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

export type SortDir = "asc" | "desc" | null;

interface SortableTableHeadProps {
  label: string;
  field: string;
  currentField: string | null;
  currentDir: SortDir;
  onSort: (field: string) => void;
  className?: string;
}

export default function SortableTableHead({
  label,
  field,
  currentField,
  currentDir,
  onSort,
  className,
}: SortableTableHeadProps) {
  const active = currentField === field;

  return (
    <TableHead
      className={cn("select-none hover:text-foreground transition-colors", className)}
      aria-sort={active && currentDir ? (currentDir === "asc" ? "ascending" : "descending") : undefined}
    >
      <button
        type="button"
        onClick={() => onSort(field)}
        className="inline-flex min-h-9 items-center gap-1 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
      >
        {label}
        {active && currentDir === "asc" && <ArrowUp className="h-3 w-3" />}
        {active && currentDir === "desc" && <ArrowDown className="h-3 w-3" />}
        {!active && <ArrowUpDown className="h-3 w-3 opacity-30" />}
      </button>
    </TableHead>
  );
}

export function useTableSort(defaultField: string | null = null, defaultDir: SortDir = null) {
  const [sortField, setSortField] = useState<string | null>(defaultField);
  const [sortDir, setSortDir] = useState<SortDir>(defaultDir);

  const handleSort = (field: string) => {
    if (sortField === field) {
      if (sortDir === "asc") setSortDir("desc");
      else if (sortDir === "desc") {
        setSortField(null);
        setSortDir(null);
      } else setSortDir("asc");
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  return { sortField, sortDir, handleSort };
}
