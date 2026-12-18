import { format } from "date-fns";
import { Link } from "react-router-dom";
import { ArrowRight, Tag as TagIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import UndoButton from "@/components/UndoButton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DEPT_LABEL, DEPT_STYLE, fmt } from "@/lib/departments";
import type { Movement } from "@/lib/types";
import { cn } from "@/lib/utils";

function Dept({ d }: { d: string | null }) {
  if (!d) return <span className="text-muted-foreground">—</span>;
  return <span className={cn("rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap", DEPT_STYLE[d])}>{DEPT_LABEL[d] ?? d}</span>;
}

const TYPE_LABEL = { purchase: "Fabric batch in", cut: "Sent for cutting", pieces: "Pieces cut", move: "Moved", sale: "Sold", undo: "Undo" } as const;

export default function MovementTable({ rows, compact = false, loading = false }: { rows: Movement[]; compact?: boolean; loading?: boolean }) {
  if (loading)
    return (
      <p className="text-sm text-muted-foreground py-8 text-center" data-testid="movements-loading">
        Loading…
      </p>
    );
  if (rows.length === 0)
    return (
      <p className="text-sm text-muted-foreground py-8 text-center" data-testid="movements-empty">
        No movements yet.
      </p>
    );
  return (
    <Table data-testid="movement-history-table">
      <TableHeader>
        <TableRow className="bg-slate-50">
          <TableHead>When</TableHead>
          <TableHead>Action</TableHead>
          <TableHead>Batch code / Item</TableHead>
          <TableHead>Route</TableHead>
          <TableHead className="text-right">Qty</TableHead>
          <TableHead className="text-right">Left behind</TableHead>
          {!compact && <TableHead>Notes</TableHead>}
          {!compact && <TableHead className="w-0" />}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((m) => (
          <TableRow key={m.id} className={cn("hover:bg-slate-50 transition-colors duration-100", m.undone && "opacity-50 line-through decoration-slate-400")} data-testid={`movement-row-${m.id}`}>
            <TableCell className="font-mono text-xs whitespace-nowrap">{format(new Date(m.created_at), "dd MMM yyyy, HH:mm")}</TableCell>
            <TableCell className="text-sm whitespace-nowrap">{TYPE_LABEL[m.type]}</TableCell>
            <TableCell className="whitespace-nowrap">
              <div className="font-mono text-xs font-semibold">{m.to_code || m.batch_no || "—"}</div>
              <div className="text-xs text-muted-foreground">
                {m.item_name}
                {m.worker_name ? ` · ${m.worker_name}` : ""}
              </div>
            </TableCell>
            <TableCell>
              <div className="flex items-center gap-1.5">
                <Dept d={m.from_department} />
                <ArrowRight className="size-3 text-muted-foreground" />
                <Dept d={m.to_department} />
              </div>
            </TableCell>
            <TableCell className="text-right font-mono font-semibold whitespace-nowrap">
              {fmt(m.quantity)} {m.unit}
            </TableCell>
            <TableCell className="text-right">
              {m.left_at_from ? (
                <span className="rounded bg-rose-50 text-rose-800 px-2 py-0.5 text-xs font-mono whitespace-nowrap">
                  {fmt(m.left_at_from)} at {DEPT_LABEL[m.from_department ?? ""]}
                </span>
              ) : (
                <span className="text-muted-foreground text-xs">—</span>
              )}
            </TableCell>
            {!compact && <TableCell className="text-xs text-muted-foreground max-w-[260px]">{m.undone ? "Undone · " : ""}{m.notes || (m.undone ? "" : "—")}</TableCell>}
            {!compact && (
              <TableCell className="whitespace-nowrap no-underline">
                <div className="flex items-center gap-1 justify-end">
                  {m.type === "move" && !m.undone && (
                    <Link to={`/print/tags?movement=${m.id}`} className={buttonVariants({ variant: "ghost", size: "xs" })} data-testid={`movement-tag-link-${m.id}`}>
                      <TagIcon className="size-3.5" /> Tag
                    </Link>
                  )}
                  {(m.type === "move" || m.type === "sale" || m.type === "pieces") && !m.undone && <UndoButton m={m} />}
                </div>
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
