import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { Users } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet } from "@/lib/api";
import { fmt } from "@/lib/departments";
import type { WorkerReportRow } from "@/lib/types";
import { cn } from "@/lib/utils";

const TABS = [
  { role: "fabrication", label: "Fabricators" },
  { role: "cast", label: "Cast units" },
] as const;

export default function WorkerReport() {
  const [role, setRole] = useState<"fabrication" | "cast">("fabrication");
  const q = useQuery({ queryKey: ["worker-report", role], queryFn: () => apiGet<WorkerReportRow[]>(`/reports/workers?role=${role}`) });
  const rows = q.isError ? [] : (q.data ?? []);
  const maxPending = Math.max(0, ...rows.map((r) => r.pending));

  return (
    <section className="rounded-lg border bg-white animate-rise" data-testid="worker-report-card">
      <div className="px-6 py-4 border-b flex flex-wrap items-center gap-3">
        <div className="size-10 rounded-md bg-sky-50 text-sky-700 grid place-items-center">
          <Users className="size-5" />
        </div>
        <div className="flex-1 min-w-[200px]">
          <h2 className="text-lg font-bold">People report</h2>
          <p className="text-sm text-muted-foreground">Pieces given to each person, returned to the next step, and still with them (shortfall).</p>
        </div>
        <div className="flex rounded-md border p-0.5 bg-slate-50">
          {TABS.map((t) => (
            <button
              key={t.role}
              onClick={() => setRole(t.role)}
              data-testid={`worker-report-tab-${t.role}`}
              className={cn("px-3 py-1.5 text-sm rounded transition-colors duration-150", role === t.role ? "bg-white shadow-sm font-semibold" : "text-muted-foreground hover:text-foreground")}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <Table data-testid="worker-report-table">
        <TableHeader>
          <TableRow className="bg-slate-50">
            <TableHead>Person</TableHead>
            <TableHead className="text-right">Given</TableHead>
            <TableHead className="text-right">Returned</TableHead>
            <TableHead className="text-right">Still with them</TableHead>
            <TableHead className="text-right">Return %</TableHead>
            <TableHead>Waiting since</TableHead>
            <TableHead className="text-right">Overdue</TableHead>
            <TableHead>Codes pending</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.worker_id} className={cn(!r.active && "opacity-60")} data-testid={`worker-report-row-${r.code}`}>
              <TableCell className="whitespace-nowrap">
                <span className="font-mono text-xs font-semibold mr-2">{r.code}</span>
                <span className="font-medium">{r.name}</span>
              </TableCell>
              <TableCell className="text-right font-mono" data-testid={`worker-report-given-${r.code}`}>{fmt(r.given)}</TableCell>
              <TableCell className="text-right font-mono" data-testid={`worker-report-returned-${r.code}`}>{fmt(r.returned)}</TableCell>
              <TableCell className="text-right">
                <span
                  className={cn("font-mono font-semibold rounded px-2 py-0.5", r.pending > 0 ? (r.pending === maxPending ? "bg-rose-100 text-rose-800" : "bg-amber-50 text-amber-900") : "text-slate-400")}
                  data-testid={`worker-report-pending-${r.code}`}
                >
                  {fmt(r.pending)}
                </span>
              </TableCell>
              <TableCell className="text-right font-mono">{r.given ? `${r.return_pct}%` : "—"}</TableCell>
              <TableCell className="text-sm whitespace-nowrap">{r.pending_since ? formatDistanceToNowStrict(new Date(r.pending_since), { addSuffix: true }) : "—"}</TableCell>
              <TableCell className="text-right">
                {r.overdue_pieces > 0 ? (
                  <span className="rounded bg-rose-700 text-white font-mono text-xs px-2 py-0.5" title={r.overdue_codes.join(", ")} data-testid={`worker-report-overdue-${r.code}`}>
                    {fmt(r.overdue_pieces)} pcs &gt; {r.overdue_days}d
                  </span>
                ) : (
                  <span className="text-slate-400 text-xs">—</span>
                )}
              </TableCell>
              <TableCell className="text-xs font-mono text-muted-foreground max-w-[280px]">{r.pending_codes.join(", ") || "—"}</TableCell>
            </TableRow>
          ))}
          {q.isSuccess && rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={8} className="text-center text-muted-foreground py-8" data-testid="worker-report-empty">
                No one added yet — add people on the Team page.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </section>
  );
}
