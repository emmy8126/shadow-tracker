import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ArrowLeft } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import PdfButtons from "@/components/PdfButtons";
import { apiGet } from "@/lib/api";
import { money } from "@/lib/departments";
import type { Statement } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function StatementPage() {
  const { id = "" } = useParams();
  const st = useQuery({ queryKey: ["statement", id], queryFn: () => apiGet<Statement>(`/customers/${id}/statement`) });
  const c = st.data?.customer;

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link to="/customers" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" data-testid="statement-back-link">
            <ArrowLeft className="size-4" /> Customers
          </Link>
          <h1 className="text-3xl font-bold tracking-tight mt-1" data-testid="statement-title">{c ? `${c.name} · statement` : "Statement"}</h1>
          {c?.phone && <p className="text-sm text-muted-foreground font-mono">{c.phone}</p>}
        </div>
        <div className="flex items-center gap-3">
          <div className="rounded-xl border bg-card px-5 py-3 text-right">
            <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-muted-foreground">Closing balance</p>
            <p className="font-mono text-2xl font-semibold" data-testid="statement-closing">{money(c?.closing_balance ?? 0)}</p>
          </div>
          {c && (
            <>
              <Link to={`/bills/new?customer=${c.id}`} className={buttonVariants({ variant: "outline" })} data-testid="statement-new-bill-link">New bill</Link>
              <PdfButtons path={`/customers/${c.id}/statement.pdf`} name={`Statement-${c.name}.pdf`} testid="statement" size="default" />
            </>
          )}
        </div>
      </div>

      <section className="rounded-xl border bg-card overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Ref</TableHead>
              <TableHead>Details</TableHead>
              <TableHead className="text-right">Bill (+)</TableHead>
              <TableHead className="text-right">Received (−)</TableHead>
              <TableHead className="text-right">Balance</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow className="bg-muted/40">
              <TableCell colSpan={5} className="font-medium">Opening balance</TableCell>
              <TableCell className="text-right font-mono" data-testid="statement-opening">{money(c?.opening_balance ?? 0)}</TableCell>
            </TableRow>
            {(st.data?.entries ?? []).map((e, i) => (
              <TableRow key={i} data-testid={`statement-row-${i}`}>
                <TableCell className="font-mono text-xs whitespace-nowrap">{format(new Date(e.date), "d MMM yyyy, HH:mm")}</TableCell>
                <TableCell className="font-mono text-xs">{e.ref}</TableCell>
                <TableCell className="text-sm">{e.description}</TableCell>
                <TableCell className="text-right font-mono">{e.debit ? money(e.debit) : ""}</TableCell>
                <TableCell className="text-right font-mono text-emerald-700">{e.credit ? money(e.credit) : ""}</TableCell>
                <TableCell className={cn("text-right font-mono font-medium", e.balance > 0 && "text-rose-700")} data-testid={`statement-balance-${i}`}>{money(e.balance)}</TableCell>
              </TableRow>
            ))}
            {st.data && st.data.entries.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground py-8" data-testid="statement-empty">No bills or payments yet.</TableCell>
              </TableRow>
            )}
          </TableBody>
          {c && (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={3} className="font-semibold">Closing balance</TableCell>
                <TableCell className="text-right font-mono">{money(c.billed)}</TableCell>
                <TableCell className="text-right font-mono">{money(c.received)}</TableCell>
                <TableCell className="text-right font-mono font-semibold">{money(c.closing_balance)}</TableCell>
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </section>
    </div>
  );
}
