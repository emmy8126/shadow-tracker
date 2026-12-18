import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Clock } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import PdfButtons from "@/components/PdfButtons";
import { apiGet } from "@/lib/api";
import { money } from "@/lib/departments";
import type { OverdueRow } from "@/lib/types";
import { cn } from "@/lib/utils";

const DAYS = [15, 30, 60, 90];
const slug = (s: string) => s.toLowerCase().replace(/\s+/g, "-");

/** Customers whose unpaid amount includes bills (or opening balance) older than N days. */
export default function OverdueCustomers() {
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ["customers-overdue", days], queryFn: () => apiGet<OverdueRow[]>(`/customers/overdue?days=${days}`) });
  const rows = q.data ?? [];
  const total = rows.reduce((s, r) => s + r.overdue_amount, 0);

  return (
    <section className="rounded-xl border bg-card overflow-x-auto" data-testid="overdue-section">
      <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3">
        <div className="flex items-center gap-3">
          <div className="size-9 rounded-lg bg-rose-50 text-rose-700 grid place-items-center">
            <Clock className="size-4" />
          </div>
          <div>
            <h2 className="font-semibold">Overdue customers</h2>
            <p className="text-xs text-muted-foreground">
              Still owing from bills older than {days} days · <span className="font-mono font-semibold text-rose-700" data-testid="overdue-total">{money(total)}</span>
            </p>
          </div>
        </div>
        <div className="inline-flex rounded-md border p-0.5" role="radiogroup">
          {DAYS.map((d) => (
            <button
              key={d}
              role="radio"
              aria-checked={days === d}
              onClick={() => setDays(d)}
              className={cn("px-3 py-1 text-sm rounded transition-colors duration-150", days === d ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
              data-testid={`overdue-days-${d}`}
            >
              {d}+ days
            </button>
          ))}
        </div>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Customer</TableHead>
            <TableHead>Oldest unpaid</TableHead>
            <TableHead className="text-right">Overdue</TableHead>
            <TableHead className="text-right">Total balance</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="text-center text-muted-foreground py-6" data-testid="overdue-empty">
                {q.isLoading ? "Checking…" : `No one owes money older than ${days} days.`}
              </TableCell>
            </TableRow>
          )}
          {rows.map((r) => (
            <TableRow key={r.customer_id} data-testid={`overdue-row-${slug(r.name)}`}>
              <TableCell>
                <Link to={`/customers/${r.customer_id}/statement`} className="font-medium hover:underline" data-testid={`overdue-name-${slug(r.name)}`}>{r.name}</Link>
                {r.phone && <div className="text-xs text-muted-foreground font-mono">{r.phone}</div>}
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap">
                {format(new Date(r.oldest_unpaid), "d MMM yyyy")} <span className="text-xs text-rose-700 font-medium">· {r.days} days</span>
              </TableCell>
              <TableCell className="text-right font-mono font-semibold text-rose-700" data-testid={`overdue-amount-${slug(r.name)}`}>{money(r.overdue_amount)}</TableCell>
              <TableCell className="text-right font-mono">{money(r.balance)}</TableCell>
              <TableCell className="text-right whitespace-nowrap">
                <PdfButtons path={`/customers/${r.customer_id}/statement.pdf`} name={`Statement-${r.name}.pdf`} testid={`overdue-${slug(r.name)}`} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
